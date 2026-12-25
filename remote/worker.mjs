const PC_ORIGIN='https://jaribom.test';
const limits = new Map();
const hex=buffer=>Array.from(new Uint8Array(buffer),b=>b.toString(16).padStart(2,'0')).join('');
const utf=new TextEncoder();
// 서버 인스턴스별 임시 제한이다. 인스턴스가 여러 개면 합산되지 않는다.
function limited(key,max,span) {
  const now=Date.now();
  if (limits.size>5000) for (const [k,v] of limits) if (v.until<=now) limits.delete(k);
  const recent=(limits.get(key)?.times || []).filter(t=>now-t<span);
  if (recent.length>=max) return true;
  recent.push(now);
  limits.set(key,{times:recent,until:now+span});
  return false;
}
// 허가 코드 = 무작위 번호 32자 + 서버 서명 32자. 발급 목록을 저장하지 않는다.
async function sign(id,secret) {
  const key=await crypto.subtle.importKey('raw',utf.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',key,utf.encode('jaribom-permit:'+id))).slice(0,32);
}
const usable=secret=>typeof secret==='string' && secret.length>=32;
async function permitted(permit,hash,env) {
  if (permit.length===32) return Boolean(env.SLOTS?.split(',').includes(hash));
  if (!usable(env.PERMIT_KEY)) return false;
  const expected=await sign(permit.slice(0,32),env.PERMIT_KEY);
  let diff=0;
  for (let i=0;i<32;i++) diff|=expected.charCodeAt(i)^permit.charCodeAt(32+i);
  return diff===0;
}
export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    if (request.method==='GET' && Object.hasOwn(assets,url.pathname)) {
      const [type,body]=assets[url.pathname];
      return new Response(body,{headers:{
        'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; connect-src 'self' wss://ntfy.sh; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      }});
    }
    const pc={'Cache-Control':'no-store','Access-Control-Allow-Origin':PC_ORIGIN};
    const end=(status,headers={'Cache-Control':'no-store'})=>new Response(null,{status,headers});
    const ip=request.headers.get('CF-Connecting-IP') || 'unknown';
    if (url.pathname==='/api/version' && request.method==='GET') {
      return /^\d+\.\d+\.\d+$/.test(env.LATEST_VERSION || '') && /^https:\/\//.test(env.DOWNLOAD_URL || '')
        ? Response.json({version:env.LATEST_VERSION},{headers:pc}) : end(204,pc);
    }
    if (url.pathname==='/download' && request.method==='GET') {
      return /^https:\/\//.test(env.DOWNLOAD_URL || '')
        ? end(302,{'Cache-Control':'no-store',Location:env.DOWNLOAD_URL}) : end(404);
    }
    if (url.pathname==='/api/register' && request.method==='POST') {
      if (request.headers.get('Origin')!==PC_ORIGIN) return end(403);
      if (!usable(env.PERMIT_KEY)) return end(503,pc);
      if (limited('register:'+ip,10,3600000)) return end(429,pc);
      const id=hex(crypto.getRandomValues(new Uint8Array(16)));
      return Response.json({permit:id+await sign(id,env.PERMIT_KEY)},{headers:pc});
    }
    if (url.pathname!=='/api/relay' || request.method!=='POST') return end(404);
    if (request.headers.get('Origin')!==url.origin || request.headers.get('Content-Type')!=='application/json') return end(403);
    if (Number(request.headers.get('Content-Length') || 9999)>4096) return end(413);
    let input;
    try { input=await request.json(); } catch {return end(400);}
    const {permit,message}=input || {};
    if (typeof permit!=='string' || !/^(?:[a-f0-9]{32}|[a-f0-9]{64})$/.test(permit) || typeof message!=='string' ||
        !/^q1\.[A-Za-z0-9+/=]{40,3600}$/.test(message)) return end(400);
    const hash=hex(await crypto.subtle.digest('SHA-256',utf.encode(permit)));
    if (!await permitted(permit,hash,env)) return end(403);
    if (limited('permit:'+hash,12,60000) || limited('relay:'+ip,40,60000)) return end(429);
    try {
      const response=await fetch('https://ntfy.sh/jbr-'+hash.slice(0,32),{
        method:'POST',redirect:'manual',headers:{'X-Cache':'no','X-Firebase':'no'},body:message
      });
      return end(response.ok?204:502);
    } catch { return end(502); }
  }
};
