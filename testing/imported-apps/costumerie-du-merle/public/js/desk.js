(()=>{
  for(const b of document.querySelectorAll('.expand')) b.onclick=()=>{const row=document.getElementById(b.getAttribute('aria-controls'));row.hidden=!row.hidden;b.setAttribute('aria-expanded',String(!row.hidden));};
  const view=document.getElementById('desk-loan');
  if(!view) return;
  const t=JSON.parse(document.getElementById('words').textContent),id=view.dataset.id;
  const msg=document.getElementById('desk-msg');
  const base='api/admin/reservations'+(id?'/'+id:'');
  let pending=false;
  async function send(url,method,body,remove=false){
    if(pending) return;
    pending=true;
    msg.hidden=true;
    for(const b of view.querySelectorAll('button')) b.disabled=true;
    try {
      const r=await fetch(url,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const data=await r.json();
      if(!r.ok){let message=data.error||t.failed;for(const x of data.conflicts||[]){const field=view.querySelector('input[data-costume="'+x.costume_id+'"][data-size="'+x.size+'"]');message+='\n'+(field?.closest('fieldset')?.querySelector('legend')?.textContent||t.costume)+' · '+x.size+' — '+t.wanted+' : '+x.qty+', '+t.freeCount+' : '+x.available;}throw new Error(message);}
      location.assign(remove?'regie-reservations':'regie-pret/'+data.reservation.id);
    }catch(e){msg.hidden=false;msg.textContent=e instanceof TypeError?t.network:e.message;msg.focus();}finally{pending=false;for(const b of view.querySelectorAll('button')) b.disabled=false;}
  }
  const edit=document.getElementById('staff-edit');
  let lastDraft='',requestKey='';
  if(edit) edit.onsubmit=e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(edit));
    data.lines=[...edit.querySelectorAll('[data-costume]')].filter(n=>Number(n.value)>0).map(n=>({costume_id:Number(n.dataset.costume),size:n.dataset.size,qty:Number(n.value)}));
    if(!id){
      const draft=JSON.stringify(data);
      if(draft!==lastDraft){requestKey=crypto.randomUUID();lastDraft=draft;}
      data.request_key=requestKey;
    }
    send(base,id?'PUT':'POST',data);
  };
  for(const b of view.querySelectorAll('[data-action]')) b.onclick=()=>{
    const action=b.dataset.action;
    if(window.confirm(t[{pickup:'collectAsk',cancel:'cancelAsk',delete:'deleteAsk'}[action]])) send(action==='delete'?base:base+'/'+action,action==='delete'?'DELETE':'POST',{},action==='delete');
  };
  const returns=document.getElementById('staff-return');
  if(returns){let lastReceipt='',receiptKey='';returns.onsubmit=e=>{
    e.preventDefault();
    const lines=[...returns.querySelectorAll('fieldset')].map(f=>({costume_id:Number(f.dataset.costume),size:f.dataset.size,sound:Number(f.elements.sound.value),damaged:Number(f.elements.damaged.value)}));
    const receipt=JSON.stringify(lines);
    if(receipt!==lastReceipt){receiptKey=crypto.randomUUID();lastReceipt=receipt;}
    send(base+'/return','POST',{lines,receipt_key:receiptKey,revision:Number(view.dataset.revision)});
  };}
})();