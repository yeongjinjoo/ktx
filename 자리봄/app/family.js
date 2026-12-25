const $=id=>document.getElementById(id);
const native=window.chrome?.webview;
const remoteURL='https://jaribom-remote.example/';
// 공개 저장소에는 운영 주소를 넣지 않아 꺼 두었다. 중계 서버를 배포한 뒤 remoteURL을 바꾸고 켠다.
// false로 바꾸면 휴대폰 여정 변경 버튼과 중계 연결을 모두 끈다. 빈자리 알림에는 영향이 없다.
const remoteEnabled=false;
const desks=new Map(), pending=new Map();
const broker=routeBroker(msg=>native?.postMessage(msg),(id,data)=>desks.get(id)?.send({data}));
const storageKey='jaribom.family.v1';
let people=[], slots=[], managing=false, editing, icon, pairing;
const persist=()=>localStorage.setItem(storageKey,JSON.stringify(people));
const colors=['#3169ef','#02a68e','#fa8154','#9461d7','#e45582'];
const faces=['웃는 얼굴','안경 쓴 얼굴','윙크하는 얼굴','별을 단 얼굴','눈웃음 얼굴'];
function avatar(i) {
  const eyes=['<ellipse cx="34" cy="43" rx="4" ry="6"/><ellipse cx="66" cy="43" rx="4" ry="6"/>',
    '<circle cx="32" cy="43" r="12"/><circle cx="68" cy="43" r="12"/><path d="M45 42h10"/>',
    '<path d="M28 45q6-10 12 0"/><ellipse cx="66" cy="43" rx="4" ry="6"/>',
    '<path d="M34 34l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/><circle cx="66" cy="43" r="4"/>',
    '<path d="M24 45q9-13 18 0m16 0q9-13 18 0"/>'];
  return '<svg class="face" aria-hidden="true" viewBox="0 0 100 100" style="background:'+colors[i]+'">'+
    '<path d="M-5 95Q35 57 108 83V110H0" fill="#fff" opacity=".12"/>'+
    '<g stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none">'+eyes[i]+
    '<path d="M35 62Q50 78 65 62" stroke-width="5"/></g></svg>';
}

function draw() {
  $('title').textContent=managing?'프로필 관리':'누가 이용하시나요?';
  $('manage').textContent=managing?'완료':'프로필 관리';
  $('intro').textContent=managing?'수정할 프로필을 선택하세요. 최대 5명까지 등록할 수 있어요.':'프로필을 선택하면 내 여정과 알림 설정을 볼 수 있어요.';
  $('profiles').replaceChildren();
  for (const p of people) {
    const button=document.createElement('button');
    button.className='person';
    button.dataset.id=p.id;
    button.innerHTML=avatar(p.icon)+'<b></b><small></small>';
    button.querySelector('b').textContent=p.name;
    button.onclick=()=>managing?edit(p):select(p);
    $('profiles').append(button);
  }
  if (people.length<5) {
    const add=document.createElement('button');
    add.className='person';
    add.innerHTML='<span class="face plus" aria-hidden="true">+</span><b>프로필 추가</b>';
    add.onclick=()=>edit(null);
    $('profiles').append(add);
  }
  refresh();
}
function refresh() {
  let running=0;
  for (const p of people) {
    const desk=desks.get(p.id);
    const label=$('profiles').querySelector('[data-id="'+p.id+'"] small');
    if (!label) continue;
    if (desk?.mode==='running') running++;
    label.className=desk?.mode==='running'?'watching':'';
    label.textContent=managing?'수정':desk?.mode==='running'?'조회 중':desk?.mode==='found'?'빈자리 발견':
      desk?.mode==='error'?'조회 중지':p.secret?'휴대폰 연결 설정됨':'여정 설정';
  }
  $('running').textContent=running?running+'명 조회 중 · 프로필을 전환해도 조회가 계속됩니다.':'';
}
// 조회 중에는 PC가 자동으로 절전에 들어가지 않게 한다.
let awake=false;
function keepAwake() {
  const running=[...desks.values()].some(desk=>desk.mode==='running');
  if (running===awake) return;
  awake=running;
  native?.postMessage('awake:'+(awake?'on':'off'));
}
function select(p) {
  $('home').hidden=true;
  for (const [id,desk] of desks) desk.frame.hidden=id!==p.id;
}
function home() {
  for (const desk of desks.values()) desk.frame.hidden=true;
  managing=false;
  $('home').hidden=false;
  draw();
}
function edit(p) {
  editing=p;
  $('name').value=p?.name || '';
  $('warning').textContent='';
  $('editorTitle').textContent=p?'프로필 수정':'프로필 추가';
  $('remove').hidden=!p || people.length===1;
  $('icons').replaceChildren();
  colors.forEach((color,i)=>{
    const b=document.createElement('button');
    b.type='button';
    b.setAttribute('aria-label',faces[i]);
    b.innerHTML=avatar(i);
    b.onclick=()=>{
      icon=i;
      for (const item of $('icons').children) item.setAttribute('aria-pressed',String(item===b));
    };
    $('icons').append(b);
  });
  $('icons').children[p?.icon ?? colors.findIndex((_,i)=>!people.some(person=>person.icon===i))].click();
  $('editor').showModal();
  $('name').focus();
}
$('manage').onclick=()=>{managing=!managing;draw();};
$('dismiss').onclick=()=>$('editor').close();
$('edit').onsubmit=e=>{
  e.preventDefault();
  const name=$('name').value.trim();
  if (!name || people.some(p=>p!==editing && p.name===name)) {
    $('warning').textContent='중복되지 않는 이름을 입력하세요.'; return;
  }
  if (editing) {
    Object.assign(editing,{name,icon});
    const button=desks.get(editing.id).frame.contentDocument.getElementById('switchProfile');
    if (button) button.textContent=name+' · 전환';
  } else {
    if (people.length>=5) return;
    const slot=[0,1,2,3,4].find(i=>!people.some(p=>p.slot===i));
    const p={id:relay.random(),slot,name,icon,topic:'ktx-'+relay.random(),push:false,preference:'any'};
    people.push(p);
    mount(p);
  }
  persist();
  $('editor').close();
  draw();
};
$('remove').onclick=()=>{
  if (!editing || people.length<=1 || !confirm(editing.name+' 프로필의 여정과 알림 기록을 삭제하고 원격 연결을 끊을까요?')) return;
  const desk=desks.get(editing.id);
  desk.disconnect?.();
  broker.cancel(editing.id);
  desk.frame.remove();
  desks.delete(editing.id);
  keepAwake();
  people=people.filter(p=>p!==editing);
  persist();
  $('editor').close();
  draw();
};

function mount(p) {
  const frame=document.createElement('iframe');
  frame.hidden=true;
  frame.title='자리봄 여정 설정';
  const desk={p,frame,revision:relay.random(),mode:'idle',connected:false};
  desks.set(p.id,desk);
  frame.src='index.html';
  $('desks').append(frame);
}
function bindDesk(child) {
  const desk=[...desks.values()].find(d=>d.frame.contentWindow===child);
  if (!desk) throw Error('알 수 없는 프로필입니다.');
  const p=desk.p;
  const host={
    addEventListener(type,cb) { if (type==='message') desk.send=cb; },
    postMessage(msg) {
      if (!desks.has(p.id)) return;
      if (msg==='stop') broker.cancel(p.id);
      else if (msg.startsWith('check:')) {
        if (!native) { desk.send({data:{error:'자리봄.exe에서 시작하세요.'}});return; }
        broker.submit(p.id,JSON.parse(msg.slice(6)));
      } else if (msg==='topic') desk.send({data:{topic:p.topic}});
      else if (msg.startsWith('push:')) {
        if (!native) { desk.send({data:{pushed:false}});return; }
        const requestId=relay.random();
        pending.set(requestId,{id:p.id,message:msg.slice(5)});
        delete desk.unsent;
        native.postMessage('deliver:'+JSON.stringify({destination:p.topic,message:msg.slice(5),requestId}));
      } else if (msg.startsWith('notice:')) native?.postMessage('notice:['+p.name+'] '+msg.slice(7));
      else if (msg==='book' || msg==='show') native?.postMessage(msg);
    }
  };
  return {profile:p,host,home,pair:remoteEnabled && (()=>pair(desk)),
    save(values) {
      if (values.query && JSON.stringify(values.query)!==JSON.stringify(p.query)) desk.revision=relay.random();
      Object.assign(p,values);
      persist();
    },
    status(mode,q,title,note) {
      if (desk.mode!==mode) desk.revision=relay.random();
      Object.assign(desk,{mode,title,note});
      keepAwake();
      refresh();
    },
    ready(callback) {
      desk.command=callback;
      if (remoteEnabled && p.secret) connect(desk);
    }
  };
}

// 업데이트는 안내만 한다. 다운로드와 설치는 사용자가 직접 진행한다.
const newer=(latest,current)=>{
  const [a,b]=[latest,current].map(v=>v.split('.').map(Number));
  const i=a.findIndex((n,k)=>n!==b[k]);
  return i>=0 && a[i]>b[i];
};
async function checkUpdate(current) {
  try {
    const response=await fetch(remoteURL+'api/version',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (response.status!==200) return;
    const {version}=await response.json();
    if (!/^\d+\.\d+\.\d+$/.test(version) || !newer(version,current)) return;
    $('update').firstElementChild.textContent='새 버전 '+version+'이 나왔습니다. (현재 '+current+')';
    $('update').querySelector('button').onclick=()=>native.postMessage('update');
    $('update').hidden=false;
  } catch { /* 확인하지 못해도 조회와 알림은 그대로 사용할 수 있다. */ }
}

function init(topic,permits,existing) {
  slots=permits;
  const saved=localStorage.getItem(storageKey);
  try { people=JSON.parse(saved || 'null'); }
  catch {
    // 읽을 수 없는 저장값은 보관해 두고 새 프로필로 시작한다.
    localStorage.setItem(storageKey+'.broken',saved);
    people=null;
  }
  // 새 설치에서는 사용자가 직접 켜기 전까지 ntfy로 보내지 않는다.
  const push=localStorage.getItem('push');
  people ||=
    [{id:relay.random(),slot:0,icon:0,name:'나',topic,push:existing && !saved ? push!=='off' : push==='on',
      preference:localStorage.getItem('preference') || 'any'}];
  persist();
  draw();
  people.forEach(mount);
}
function resend() {
  for (const desk of desks.values()) {
    if (!desk.unsent || desk.mode==='running' || !desk.p.push) { delete desk.unsent; continue; }
    const requestId=relay.random(), message=desk.unsent;
    delete desk.unsent;
    pending.set(requestId,{id:desk.p.id,message});
    native.postMessage('deliver:'+JSON.stringify({destination:desk.p.topic,message,requestId}));
  }
}
if (native) {
  window.addEventListener('online',()=>setTimeout(resend,5000));
  native.addEventListener('message',({data})=>{
    if (data.ownerTopic) {
      init(data.ownerTopic,data.slots,data.existing);
      if (data.version) checkUpdate(data.version);
    }
    else if (typeof data.pushed==='boolean') {
      const request=pending.get(data.requestId);
      pending.delete(data.requestId);
      const desk=desks.get(request?.id);
      desk?.send({data});
      // 인터넷이 끊겨 못 보낸 중지 알림은 연결이 돌아오면 보낸다. 빈자리 알림은 그사이 바뀔 수 있어 제외한다.
      if (desk && !data.pushed && request.message.startsWith('[자리봄] 조회 ')) desk.unsent=request.message;
    } else broker.receive(data);
  });
  native.postMessage('profiles');
} else init('ktx-'+relay.random(),[]);

// 새 허가 코드는 사이트가 발급한다. 수동으로 등록한 기존 PC의 코드도 계속 쓴다.
const permitOf=p=>p.permit || slots[p.slot];
async function register() {
  const response=await fetch(remoteURL+'api/register',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if (response.status===429) throw Error('연결 등록을 너무 많이 시도했습니다. 한 시간 뒤 다시 시도하세요.');
  if (!response.ok) throw Error('연결 등록이 되어 있지 않은 PC입니다. 등록된 PC에서 이용하세요.');
  const {permit}=await response.json();
  if (!/^[a-f0-9]{64}$/.test(permit)) throw Error();
  return permit;
}

function pair(desk) {
  pairing=desk;
  const p=desk.p;
  $('pairTitle').textContent=p.name+' · 휴대폰 여정 변경';
  const panel=$('panel');
  $('connection').textContent='';
  if (!p.secret) {
    panel.innerHTML='<p>이 프로필의 여정을 휴대폰에서 변경하고 조회를 시작하거나 중지할 수 있습니다. PC와 자리봄이 켜져 있어야 합니다.</p>'+
      '<p>변경 요청은 암호화되어 Sites와 ntfy.sh를 거칩니다. 빈자리 알림은 별도로 이 프로필의 ‘휴대폰 알림 설정’에서 구독하세요.</p><button class="primary">개인 QR 만들기</button>';
    panel.querySelector('button').onclick=async e=>{
      const button=e.currentTarget;
      button.disabled=true;
      $('connection').textContent='이 PC의 원격 연결을 등록하는 중…';
      // QR을 새로 만들 때마다 허가 코드도 바꾼다. 발급할 수 없으면 수동 등록된 코드를 쓴다.
      let permit;
      try { permit=await register(); }
      catch(error) {
        if (!permitOf(p)) {
          button.disabled=false;
          if (pairing===desk) $('connection').textContent=error.message.startsWith('연결 등록') ? error.message :
            '원격 연결을 등록하지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요.';
          return;
        }
      }
      if (desks.get(p.id)!==desk || p.secret) return;
      if (permit) p.permit=permit;
      p.secret=relay.random(32);
      persist();
      connect(desk);
      if (pairing===desk) pair(desk);
    };
  } else {
    panel.innerHTML='<p>휴대폰 카메라로 스캔한 뒤 열린 페이지를 즐겨찾기에 추가하세요. 이 QR로 해당 프로필의 여정을 보고 변경할 수 있으니 공유하지 마세요.</p>'+
      '<canvas role="img" aria-label="여정 변경용 개인 QR 코드"></canvas><p>빈자리 알림은 ‘휴대폰 알림 설정’의 별도 QR로 ntfy에서 구독하세요.</p><button class="danger">기존 QR 연결 해제</button>';
    const code=new QRCode(0,0);
    code.addData(remoteURL+'#'+permitOf(p)+'.'+p.secret);
    code.make();
    const canvas=panel.querySelector('canvas'), n=code.getModuleCount();
    canvas.height=canvas.width=(n+8)*5;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='black';
    for (let y=0;y<n;y++) for(let x=0;x<n;x++) if(code.isDark(y,x)) ctx.fillRect((x+4)*5,(y+4)*5,5,5);
    panel.querySelector('button').onclick=()=>{
      if(!confirm('이 프로필의 기존 휴대폰 원격 연결을 모두 끊을까요?')) return;
      delete p.secret;
      delete p.permit;
      desk.disconnect?.();
      desk.connected=false;
      persist();
      pair(desk);
    };
    linkStatus(desk);
  }
  if (!$('pair').open) $('pair').showModal();
}
$('closePair').onclick=()=>$('pair').close();
$('pair').onclose=()=>{pairing=null;$('panel').replaceChildren();};
function linkStatus(desk) {
  if (pairing===desk && desk.p.secret) $('connection').textContent=desk.connected?'PC 수신 준비 완료':'중계 서비스 연결 중…';
}
async function connect(desk) {
  const p=desk.p, secret=p.secret;
  const valid=()=>desks.get(p.id)===desk && secret===p.secret;
  if (!permitOf(p)) return;
  const link=await relay.channel(permitOf(p),secret);
  if (!valid()) return;
  const seen=new Map();
  desk.disconnect=relay.listen(link.topic,async message=>{
    const data=await link.open('q1',message);
    if (!data || !valid() || seen.has(data.id)) return;
    for(const [id,at] of seen) if (at<Date.now()-60000) seen.delete(id);
    seen.set(data.id,data.at);
    let error='';
    try {
      if (data.action!=='read' && data.revision!==desk.revision) throw Error('여정이 바뀌었습니다. 최신 상태를 다시 불러오세요.');
      desk.command(data.action,data.journey);
      if (data.action!=='read') desk.revision=relay.random();
    } catch(e) { error=e.message; }
    const {pick,radius,...journey}=p.query;
    const response=await link.seal('r1',{id:data.id,error,journey,revision:desk.revision,mode:desk.mode,
      status:desk.title,push:p.push,detail:desk.mode==='error'?desk.note:''});
    if(valid()) native.postMessage('reply:'+JSON.stringify({destination:link.topic,message:response}));
  },online=>{desk.connected=online;linkStatus(desk);});
}
