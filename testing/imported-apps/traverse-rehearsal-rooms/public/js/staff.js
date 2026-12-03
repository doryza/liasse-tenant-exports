(()=>{
  const {Board,strip,summary,date,t}=window.Callboard;
  const get=id=>document.getElementById(id);
  const panel=get('move-station');
  const root=get('move-board');
  let record=null;
  let selection=null;
  let trigger=null;
  let saving=false;
  function clearPreview() {
    selection=null;
    get('move-preview').replaceChildren();
    get('move-date').textContent='';
    get('confirm-move').disabled=true;
  }
  const board=new Board(root,s=>{
    selection=s;
    const preview=get('move-preview');
    const confirm=get('confirm-move');
    strip(preview,record.reference,s);
    get('move-date').textContent=date(s.day)+' · '+t.zone;
    confirm.disabled=false;
    get('move-status').textContent='';
    preview.tabIndex=-1;
    preview.setAttribute('aria-describedby','move-date');
    preview.focus({preventScroll:true});
    const outsideViewport=element=>{
      const {top,bottom,left,right}=element.getBoundingClientRect();
      return top<0||bottom>window.innerHeight||left<0||right>window.innerWidth;
    };
    if (outsideViewport(preview)||outsideViewport(confirm)) preview.scrollIntoView({block:'start',inline:'nearest'});
  },clearPreview);
  board.active=false;
  function close() {
    board.active=false;
    board.seq++;
    board.latest='';
    panel.hidden=true;
    trigger?.setAttribute('aria-expanded','false');
    trigger?.focus();
    record=null;
    clearPreview();
  }
  document.querySelectorAll('.move-btn').forEach(btn=>btn.addEventListener('click',async()=>{
    if (saving) return;
    if (btn===trigger&&!panel.hidden) {close();return;}
    trigger?.setAttribute('aria-expanded','false');
    trigger=btn;
    record=JSON.parse(btn.dataset.record);
    board.current=record.slot_id;
    board.selected=null;
    board.latest='';
    board.active=true;
    clearPreview();
    get('move-from').textContent=summary(record)+' · '+record.reference;
    get('move-status').textContent='';
    get('reload-register').hidden=true;
    root.textContent=t.loading;
    btn.closest('article').after(panel);
    panel.hidden=false;
    btn.setAttribute('aria-expanded','true');
    await board.load(record.day);
  }));
  get('cancel-move').addEventListener('click',close);
  get('reload-register').addEventListener('click',()=>location.reload());
  get('confirm-move').addEventListener('click',async()=>{
    if (!selection||!record||saving) return;
    saving=true;
    board.busy=true;
    board.paint();
    get('confirm-move').disabled=true;
    get('confirm-move').textContent=t.moving;
    get('cancel-move').disabled=true;
    try {
      const response=await fetch('api/admin/bookings/'+record.id+'/move',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({slot_id:selection.id,revision:record.revision}),signal:AbortSignal.timeout(20000)});
      const data=await response.json();
      if (response.ok) {
        const next=new URL('staff',document.baseURI);
        next.search=location.search;
        next.searchParams.set('moved',data.booking.id);
        location.assign(next);
        return;
      }
      get('move-status').textContent=data.error||t.offline;
      if (response.status===409) {
        clearPreview();
        board.mark(null);
        await board.load(board.day);
        if (data.code==='stale') {board.active=false;get('reload-register').hidden=false;}
      }
    } catch {get('move-status').textContent=t.offline;get('reload-register').hidden=false;}
    finally {
      saving=false;
      board.busy=false;
      board.paint();
      get('confirm-move').textContent=t.confirmMove;
      get('confirm-move').disabled=!selection;
      get('cancel-move').disabled=false;
    }
  });
})();