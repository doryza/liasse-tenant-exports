(()=>{
  const {Board,strip,summary,date,t}=window.Callboard;
  const get=id=>document.getElementById(id);
  const status=get('station-status');
  const form=get('booking-form');
  const chooseAlternative=get('choose-alternative');
  let chosen=null;
  let alternate=null;
  let confirmed=null;
  let nonce='';
  let saving=false;
  let alternativeRequest=0;
  function updateAlternative() {
    const pending=saving||alternativeRequest!==0;
    chooseAlternative.disabled=!alternate||pending;
    chooseAlternative.textContent=pending?t.loading:t.choose;
  }
  function panel(which) {
    for (const id of ['station-idle','alternative','booking-form','confirmation']) get(id).hidden=id!==which;
  }
  function reset() {
    chosen=null;
    alternate=null;
    confirmed=null;
    nonce='';
    status.textContent='';
    panel('station-idle');
  }
  function select(s) {
    if (saving) return;
    chosen=s;
    nonce=crypto.randomUUID();
    alternate=null;
    confirmed=null;
    status.textContent='';
    panel('booking-form');
    strip(get('selection-strip'),t.selected,s);
    get('selection-date').textContent=date(s.day)+' · '+t.zone;
    get('alias').focus({preventScroll:true});
    if (window.matchMedia('(max-width:760px)').matches) get('station').scrollIntoView({block:'start'});
  }
  const board=new Board(get('board'),select,()=>{
    if (!saving&&!confirmed&&alternativeRequest!==board.seq) reset();
  });
  function lock(value) {
    saving=value;
    board.busy=value;
    board.paint();
    get('commit').disabled=value;
    get('alias').readOnly=value;
    get('commit').textContent=value?t.working:t.commit;
    updateAlternative();
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if (!chosen||saving||!form.reportValidity()) return;
    lock(true);
    status.textContent='';
    try {
      const opts={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot_id:chosen.id,group_alias:get('alias').value,request_key:nonce}),signal:AbortSignal.timeout(20000)};
      let response;
      if (window.TenantSDK) {await TenantSDK.ready;response=await TenantSDK.fetch('api/bookings',opts);}
      else response=await fetch('api/bookings',opts);
      const data=await response.json();
      if (!response.ok) {
        status.textContent=data.error||t.offline;
        if (response.status===409) {
          chosen=null;
          board.mark(null);
          alternate=data.alternative||null;
          if (alternate) {
            get('alternative-label').textContent=summary(alternate);
            updateAlternative();
            panel('alternative');
          } else {panel('station-idle');status.textContent+=' '+(data.code==='taken'?t.none:t.selectAgain);}
          status.focus({preventScroll:true});
          await board.load(board.day);
        }
        return;
      }
      confirmed=data.booking;
      chosen=null;
      board.mark(null);
      panel('confirmation');
      get('confirmed-name').textContent=t.confirmed+' '+confirmed.group_alias;
      strip(get('confirmed-strip'),confirmed.reference,confirmed);
      get('confirmed-date').textContent=date(confirmed.day)+' · '+t.zone;
      get('confirmed-name').setAttribute('tabindex','-1');
      get('confirmed-name').focus({preventScroll:true});
      await board.load(confirmed.day);
    } catch {status.textContent=t.offline;}
    finally {lock(false);}
  });
  chooseAlternative.addEventListener('click',async()=>{
    const option=alternate;
    if (!option||saving||alternativeRequest) return;
    const request=board.load(option.day,option.day!==board.day);
    const ticket=board.seq;
    alternativeRequest=ticket;
    updateAlternative();
    try {
      const ok=await request;
      if (ticket!==board.seq||alternate!==option) return;
      if (!ok) {
        status.textContent=t.hoursFailed;
        return;
      }
      const button=board.root.querySelector('[data-slot="'+Number(option.id)+'"]');
      if (button&&!button.disabled) button.click();
      else {reset();status.textContent=t.unavailable;}
    } finally {
      alternativeRequest=0;
      updateAlternative();
    }
  });
  get('copy-ref').addEventListener('click',async()=>{
    if (!confirmed) return;
    try {await navigator.clipboard.writeText(confirmed.reference);status.textContent=t.copied;}
    catch {
      const text=get('confirmed-strip').querySelector('b');
      const selection=window.getSelection();
      const span=document.createRange();
      span.selectNodeContents(text);
      selection.removeAllRanges();
      selection.addRange(span);
      status.textContent=t.copyFail;
    }
  });
  get('book-again').addEventListener('click',()=>{
    reset();
    board.mark(null);
    const day=board.root.querySelector('.date-rail button[data-day][aria-pressed="true"]');
    if (!day) return;
    day.focus({preventScroll:true});
    const {top,bottom,left,right}=day.getBoundingClientRect();
    if (top<0||bottom>window.innerHeight||left<0||right>window.innerWidth) day.scrollIntoView({block:'nearest',inline:'nearest'});
  });
})();