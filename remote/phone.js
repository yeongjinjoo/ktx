const $=id=>document.getElementById(id);
const storageKey='jaribom.connection.v1';
const code=location.hash.slice(1) || localStorage.getItem(storageKey);
const times=['earliest','latest','arriveFrom','arriveBy'];
const today=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
let online=false,revision,link,busy,disconnect,dirty=false;
const [permit,secret]=(code || '').split('.');
function status(text,error=false){
  $('result').textContent=text;
  $('result').className=error?'error':'';
  if (text) $('result').scrollIntoView({block:'nearest'});
}
function fill(data){
  const q=data.journey;
  revision=data.revision;
  dirty=false;
  $('journey').hidden=false;
  $('date').min=today();
  for (const field of ['from','to']){
    const input=$(field);
    input.replaceChildren();
    for (const name of new Set([q.from,q.to,...stops])) input.add(new Option(name,name));
    input.value=q[field];
  }
  $('date').value=q.date;
  $('preference').value=q.preference;
  $('expand').checked=q.expand;
  for (const id of times) $(id).value=[Math.floor(q[id]/60),q[id]%60].map(n=>String(n).padStart(2,'0')).join(':');
  const running=data.mode==='running';
  $('mode').textContent=data.status;
  $('summary').textContent=q.from+' → '+q.to+' · '+q.date.slice(5).replace('-','/')+' · 알림 '+(data.push?'켜짐':'꺼짐');
  $('apply').textContent=running?'변경 후 다시 조회':'변경 저장';
  $('stop').hidden=!running;
  $('start').hidden=running;
  $('hint').textContent=running?'저장하면 조회 중인 여정이 새 조건으로 바뀝니다.':'저장만 하면 조회가 시작되지 않습니다.';
  $('state').textContent='PC 응답 확인 · '+new Date().toLocaleTimeString('ko-KR');
}
function finish(){
  clearTimeout(busy?.timer);
  busy=null;
  $('fields').disabled=$('refresh').disabled=!online;
}
async function send(action,journey){
  if (!online || busy) return;
  const id=relay.random();
  $('fields').disabled=$('refresh').disabled=true;
  $('state').textContent='PC 응답을 기다리는 중…';
  status('');
  busy={id,action,timer:setTimeout(()=>{
    finish();
    $('state').textContent='PC 응답 없음';
    status('변경 여부를 확인하지 못했어요. PC의 자리봄과 연결 QR을 확인하고 새로고침하세요.',true);
  },16000)};
  try{
    const message=await link.seal('q1',{action,id,revision,journey});
    const response=await fetch('/api/relay',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({permit,message}),credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(11000)});
    if (!response.ok) throw Error();
  } catch {
    if (busy?.id!==id) return;
    finish();
    $('state').textContent='전송 확인 실패';
    status('연결 상태와 PC의 개인 QR을 확인한 뒤 다시 시도하세요.',true);
  }
}
async function connect(){
  link=await relay.channel(permit,secret);
  localStorage.setItem(storageKey,code);
  history.replaceState(null,'',location.pathname);
  $('welcome').hidden=true;
  $('controls').hidden=$('forget').hidden=false;
  $('state').textContent='PC에 연결하는 중…';
  $('refresh').disabled=true;
  disconnect=relay.listen(link.topic,async message=>{
    if (!busy) return;
    const data=await link.open('r1',message);
    if (!data || data.id!==busy?.id) return;
    const action=busy.action;
    finish();
    if (data.error) {
      $('state').textContent='변경되지 않았습니다.';
      status(data.error,true);
      return;
    }
    fill(data);
    status(data.detail || (action==='read'?'':action==='stop'?'PC에서 조회를 중지했습니다.':'PC에 새 여정을 적용했습니다.'),Boolean(data.detail));
  },connected=>{
    online=connected;
    if (!connected) {
      $('state').textContent='연결이 끊어져 다시 연결하고 있습니다.';
      if (busy) status('변경 여부는 새로고침으로 확인하세요.',true);
      finish();
    } else {
      $('fields').disabled=$('refresh').disabled=false;
      if (!dirty) send('read');
      else $('state').textContent='다시 연결됐습니다. 작성 중인 내용은 유지됩니다.';
    }
  });
}
$('journey').oninput=()=>{dirty=true;};
$('swap').onclick=()=>{[$('from').value,$('to').value]=[$('to').value,$('from').value];dirty=true;};
$('refresh').onclick=()=>{if (!dirty || confirm('입력 중인 내용을 지우고 PC의 여정을 불러올까요?')) send('read');};
$('stop').onclick=()=>send('stop');
$('journey').onsubmit=e=>{
  e.preventDefault();
  const q={from:$('from').value,to:$('to').value,date:$('date').value,expand:$('expand').checked,preference:$('preference').value};
  if (q.from===q.to) return status('출발역과 도착역을 다르게 선택하세요.',true);
  for (const id of times) {
    const [hour,minute]=$(id).value.split(':').map(Number);
    q[id]=hour*60+minute;
  }
  send(e.submitter?.id==='start'?'start':'apply',q);
};
$('forget').onclick=()=>{
  if (!confirm('이 브라우저의 연결 정보를 지울까요? 기존 QR은 PC에서 해제할 수 있어요.')) return;
  disconnect?.();
  localStorage.removeItem(storageKey);
  location.replace('/');
};
window.addEventListener('hashchange',()=>location.reload());
if (code) connect().catch(()=>{$('state').textContent='개인 QR을 다시 스캔해 주세요.';});
