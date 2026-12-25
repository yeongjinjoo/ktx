// 한 조회 창을 공유한다. PC의 조회 번호와 각 프로필의 조회 번호는 서로 독립적이다.
function routeBroker(post, deliver) {
  const watching = new Set(), waiting = new Map(), active = new Map();
  let sequence = 0, timeout, timer;
  const key = job => [job.date,job.from,job.to].join('/');

  function schedule() {
    if (active.size) return;
    clearTimeout(timeout);
    clearTimeout(timer);
    // 다음 조회까지 기다리는 동안에도 조회 창과 중지 기능을 유지한다.
    if (!waiting.size) return;
    timer = setTimeout(run,250);
  }

  function run() {
    const groups = new Map();
    for (const [profile,jobs] of waiting) {
      for (const job of jobs) {
        const k = key(job);
        if (!groups.has(k) && groups.size === 3) continue;
        if (!groups.has(k)) groups.set(k,{job:{...job,id:++sequence},members:new Map()});
        const group = groups.get(k);
        group.job.hour = Math.min(job.hour,group.job.hour);
        if (job.end > group.job.end) group.job.end = job.end;
        group.members.set(profile,job.id);
      }
      const rest = jobs.filter(job=>!groups.has(key(job)));
      if (rest.length) waiting.set(profile,rest);
      else waiting.delete(profile);
    }
    if (!groups.size) return;
    for (const group of groups.values()) active.set(group.job.id,group);
    timeout = setTimeout(()=>receive({error:'조회 시간이 초과됐습니다.',retry:true}),90000);
    post('check:'+JSON.stringify([...groups.values()].map(group=>group.job)));
  }

  function submit(profile,jobs) {
    watching.add(profile);
    const rest = [];
    for (const job of jobs) {
      const current = [...active.values()].find(g=>key(g.job)===key(job) && !g.started &&
        g.job.hour<=job.hour && g.job.end>=job.end);
      if (current) current.members.set(profile,job.id);
      else rest.push(job);
    }
    if (rest.length) waiting.set(profile,rest);
    schedule();
  }

  function cancel(profile) {
    if (!watching.delete(profile)) return;
    waiting.delete(profile);
    for (const [id,group] of active) {
      group.members.delete(profile);
      if (!group.members.size) active.delete(id);
    }
    schedule();
    if (!watching.size) post('stop');
  }

  function receive(data) {
    if (data.error) {
      const affected = [...watching];
      watching.clear();
      waiting.clear();
      active.clear();
      for (const id of affected) deliver(id,{error:data.error,...(data.retry===true && {retry:true})});
      schedule();
      post('stop');
      return;
    }
    const group = active.get(data.routeId);
    if (!group || !data.page) return;
    group.started = true;
    if (data.page.finished || data.page.error) active.delete(data.routeId);
    for (const [profile,routeId] of group.members) deliver(profile,{routeId,page:data.page});
    schedule();
  }
  return {submit,cancel,receive};
}
