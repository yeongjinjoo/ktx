const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const file=name=>path.join(__dirname,'../remote',name);
const load=async()=>(await import('data:text/javascript;base64,'+
  Buffer.from('const assets={};\n//'+Math.random()+'\n'+fs.readFileSync(file('worker.mjs'),'utf8')).toString('base64'))).default;
const site='https://remote.test', pc='https://jaribom.test';
const env={PERMIT_KEY:'k'.repeat(40)};
const message='q1.'+'A'.repeat(60);
const register=(ip='1.1.1.1',origin=pc)=>new Request(site+'/api/register',{method:'POST',headers:{Origin:origin,'CF-Connecting-IP':ip}});
function send(permit,ip='1.1.1.1',origin=site){
  const body=JSON.stringify({permit,message});
  return new Request(site+'/api/relay',{method:'POST',body,headers:{Origin:origin,'Content-Type':'application/json',
    'Content-Length':String(body.length),'CF-Connecting-IP':ip}});
}
async function mocked(reply,run){
  const real=globalThis.fetch, calls=[];
  globalThis.fetch=async url=>{calls.push(url);return reply();};
  try { await run(calls); } finally { globalThis.fetch=real; }
}
const ok=()=>new Response('',{status:200});

test('새 PC가 발급받은 코드로 중계하고, 위조하거나 다른 키로 만든 코드는 거부한다',()=>mocked(ok,async calls=>{
  const worker=await load();
  const response=await worker.fetch(register(),env);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),pc);
  const {permit}=await response.json();
  assert.match(permit,/^[a-f0-9]{64}$/);
  assert.equal((await worker.fetch(send(permit),env)).status,204);
  assert.deepEqual(calls,['https://ntfy.sh/jbr-'+createHash('sha256').update(permit).digest('hex').slice(0,32)]);
  const forged=permit.slice(0,-1)+(permit.endsWith('0')?'1':'0');
  assert.equal((await worker.fetch(send(forged),env)).status,403);
  assert.equal((await worker.fetch(send(permit),{PERMIT_KEY:'z'.repeat(40)})).status,403);
  assert.equal((await worker.fetch(send(permit),{})).status,403);
  assert.equal((await worker.fetch(send(permit,'1.1.1.1','https://evil.test'),env)).status,403);
  assert.equal(calls.length,1);
}));
test('수동으로 등록한 기존 코드는 계속 쓰고, 키가 없으면 새로 발급하지 않는다',()=>mocked(ok,async()=>{
  const worker=await load();
  const old='a'.repeat(32), SLOTS=createHash('sha256').update(old).digest('hex');
  assert.equal((await worker.fetch(send(old),{SLOTS})).status,204);
  assert.equal((await worker.fetch(send('b'.repeat(32)),{SLOTS})).status,403);
  assert.equal((await worker.fetch(register(),{SLOTS})).status,503);
  assert.equal((await worker.fetch(register(),{PERMIT_KEY:'짧은키'})).status,503);
  assert.equal((await worker.fetch(register('1.1.1.1','https://evil.test'),env)).status,403);
}));
test('등록과 중계 횟수를 제한하고 ntfy 연결 실패는 502로 알린다',()=>mocked(()=>{throw Error('net');},async()=>{
  const worker=await load();
  const permits=[];
  for (let i=0;i<10;i++) permits.push((await (await worker.fetch(register(),env)).json()).permit);
  assert.equal((await worker.fetch(register(),env)).status,429);
  assert.equal((await worker.fetch(register('2.2.2.2'),env)).status,200);
  for (let i=0;i<12;i++) assert.equal((await worker.fetch(send(permits[0]),env)).status,502);
  assert.equal((await worker.fetch(send(permits[0]),env)).status,429);
  let last;
  for (let i=0;i<30;i++) last=await worker.fetch(send(permits[1+i%9]),env);
  assert.equal(last.status,429);
}));
test('새 버전은 버전과 내려받을 주소가 모두 있을 때만 안내한다',async()=>{
  const worker=await load();
  const get=(p,e)=>worker.fetch(new Request(site+p),e);
  const full={LATEST_VERSION:'1.2.0',DOWNLOAD_URL:'https://example.com/setup.exe'};
  assert.equal((await get('/api/version',{LATEST_VERSION:'1.2.0'})).status,204);
  assert.deepEqual(await (await get('/api/version',full)).json(),{version:'1.2.0'});
  assert.equal((await get('/download',full)).headers.get('Location'),full.DOWNLOAD_URL);
  assert.equal((await get('/download',{DOWNLOAD_URL:'http://example.com'})).status,404);
});
test('빌드 결과에 휴대폰 화면과 중계 코드가 들어간다',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'jaribom-'));
  execFileSync(process.execPath,[file('build.mjs'),dir]);
  const built=fs.readFileSync(path.join(dir,'index.js'),'utf8');
  fs.rmSync(dir,{recursive:true});
  for (const name of ['/phone.js','/phone.css','/link.js','/stops.js','/api/relay']) assert.ok(built.includes(name),name);
});
