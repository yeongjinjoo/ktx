const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../자리봄/app',name+'.js'),'utf8');
function setup(){
  const timers=new Map(),sent=[],received=[],stops=[];
  const broker=vm.runInNewContext(source('broker')+'\nrouteBroker',{
    setTimeout(fn,ms){timers.set(ms,fn);return ms;},clearTimeout(ms){timers.delete(ms);}
  })(msg=>{if(msg==='stop')stops.push(msg);else sent.push(JSON.parse(msg.slice(6)));},(profile,data)=>received.push({profile,...data}));
  return {broker,sent,received,stops,tick(ms=250){const fn=timers.get(ms);timers.delete(ms);fn();}};
}
const job={id:1,from:'서울',to:'포항',date:'2026-12-23',hour:15,end:'17:00'};
const done=routeId=>({routeId,page:{finished:true,results:[]}});
test('재조회 대기 중에 창을 유지하고 직접 닫으면 대기 중인 프로필만 중지한다',()=>{
  const {broker,sent,received,stops,tick}=setup();
  broker.submit('one',[job]);
  broker.submit('two',[job]);
  tick();
  broker.receive(done(sent[0][0].id));
  broker.cancel('one');
  assert.equal(stops.length,0);
  broker.receive({error:'창 닫힘'});
  assert.deepEqual(received.filter(r=>r.error),[{profile:'two',error:'창 닫힘'}]);
  assert.equal(stops.length,1);
});
test('같은 날짜와 구간의 조회 범위를 합치고 결과를 각자 원래 번호로 전달한다',()=>{
  const {broker,sent,received,tick}=setup();
  broker.submit('one',[job]);
  broker.submit('two',[{...job,id:4,hour:13,end:'20:00'}]);
  broker.submit('three',[{...job,date:'2026-12-24'}]);
  tick();
  assert.equal(sent[0].length,2);
  assert.equal(sent[0][0].hour,13);
  assert.equal(sent[0][0].end,'20:00');
  broker.receive(done(sent[0][0].id));
  assert.deepEqual(received.map(d=>[d.profile,d.routeId]),[['one',1],['two',4]]);
});
test('세 구간씩 처리하고 수정 전의 응답, 취소한 사용자와 대기 작업을 무시한다',()=>{
  const {broker,sent,received,tick}=setup();
  broker.submit('one',[job,{...job,id:2,to:'부산'},{...job,id:3,to:'동대구'}]);
  broker.submit('two',[{...job,to:'대전'}]);
  broker.submit('three',[{...job,to:'수원'}]);
  tick();
  assert.equal(sent[0].length,3);
  broker.cancel('two');
  broker.cancel('one');
  tick();
  assert.equal(sent[1].length,1);
  assert.equal(sent[1][0].to,'수원');
  broker.receive(done(sent[0][0].id));
  assert.equal(received.length,0);
  tick(90000);
  assert.equal(received.length,1);
  assert.equal(received[0].profile,'three');
  assert.ok(received[0].error);
});
test('개인 QR 재발급, 메시지 위변조, 잘못된 방향과 시간 만료를 구분한다',async()=>{
  const relay=vm.runInNewContext(source('link')+'\nrelay',{crypto,TextEncoder,TextDecoder,btoa,atob});
  const permit=relay.random(),secret=relay.random(32);
  const pc=await relay.channel(permit,secret);
  const phone=await relay.channel(permit,secret);
  const next=await relay.channel(permit,relay.random(32));
  const data={id:relay.random(),to:'포항'};
  const msg=await phone.seal('q1',data);
  assert.equal((await pc.open('q1',msg)).to,'포항');
  assert.equal(await next.open('q1',msg),undefined);
  assert.equal(await pc.open('r1',msg.replace('q1.','r1.')),undefined);
  assert.equal(await pc.open('q1',msg.slice(0,30)+(msg[30]==='A'?'B':'A')+msg.slice(31)),undefined);
  const future=vm.runInNewContext(source('link')+'\nrelay',{crypto,TextEncoder,TextDecoder,btoa,atob,Date:{now:()=>Date.now()+90000}});
  assert.equal(await (await future.channel(permit,secret)).open('q1',msg),undefined);
});
