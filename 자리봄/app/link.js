// PC와 휴대폰에서 공유한다. 중계 허가 코드와 여정 암호화 키는 별도다.
const relay = (() => {
  const utf = new TextEncoder();
  const hex = bytes => Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
  const random = (size=16) => hex(crypto.getRandomValues(new Uint8Array(size)));
  async function channel(permit,secret) {
    if (!/^(?:[a-f0-9]{32}|[a-f0-9]{64})$/.test(permit) || !/^[a-f0-9]{64}$/.test(secret)) throw Error('연결 QR이 올바르지 않습니다.');
    const hash = await crypto.subtle.digest('SHA-256',utf.encode(permit));
    const topic = 'jbr-'+hex(new Uint8Array(hash).slice(0,16));
    const key = await crypto.subtle.importKey('raw',Uint8Array.from(secret.match(/../g),n=>parseInt(n,16)),'AES-GCM',false,['encrypt','decrypt']);
    const params = (iv,type) => ({name:'AES-GCM',iv,additionalData:utf.encode(topic+type)});
    async function seal(type,data) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = await crypto.subtle.encrypt(params(iv,type),key,utf.encode(JSON.stringify({...data,at:Date.now()})));
      const message = type+'.'+btoa(String.fromCharCode(...iv,...new Uint8Array(bytes)));
      if (message.length>3600) throw Error('요청 길이를 줄여 주세요.');
      return message;
    }
    async function open(type,message) {
      if (typeof message!=='string' || message.length>3600 || !message.startsWith(type+'.')) return;
      try {
        const b=Uint8Array.from(atob(message.slice(3)),c=>c.charCodeAt(0));
        const bytes=await crypto.subtle.decrypt(params(b.slice(0,12),type),key,b.slice(12));
        const data=JSON.parse(new TextDecoder().decode(bytes));
        if (Number.isSafeInteger(data.at) && Math.abs(Date.now()-data.at)<60000 && /^[a-f0-9]{32}$/.test(data.id)) return data;
      } catch { /* 다른 기기 또는 이전 QR로 보낸 메시지는 무시한다. */ }
    }
    return {topic,seal,open};
  }
  function listen(topic,onMessage,onStatus) {
    let socket, retry, watchdog, stopped=false, delay=1200;
    function connect() {
      if (stopped) return;
      socket=new WebSocket('wss://ntfy.sh/'+topic+'/ws');
      const watch=ms=>{clearTimeout(watchdog);watchdog=setTimeout(()=>socket.close(),ms);};
      watch(12000);
      socket.onmessage=event=>{
        watch(85000);
        let data;
        try { data=JSON.parse(event.data); } catch { return; }
        if (data.event==='open') { delay=1200; onStatus(true); }
        if (data.event==='message' && data.topic===topic) onMessage(data.message);
      };
      socket.onclose=()=>{
        clearTimeout(watchdog);
        if (stopped) return;
        onStatus(false);
        retry=setTimeout(connect,delay);
        delay=Math.min(30000,delay*2);
      };
    }
    connect();
    return ()=>{ stopped=true; clearTimeout(retry);clearTimeout(watchdog);socket.close(); };
  }
  return {random,channel,listen};
})();
