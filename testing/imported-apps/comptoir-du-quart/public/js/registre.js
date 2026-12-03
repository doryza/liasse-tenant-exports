(()=>{
  const opened=new URLSearchParams(location.search).get('bon');
  const saved=opened&&document.getElementById('order-'+opened);
  if(saved){saved.open=true;document.getElementById('register-status').textContent='Registre actualisé.';}
  for(const box of document.querySelectorAll('.order-body')){
    const ask=box.querySelector('[data-ask]');
    if(!ask) continue;
    const verify=box.querySelector('.verify');
    const keep=box.querySelector('[data-keep]');
    const cancel=box.querySelector('[data-cancel]');
    ask.onclick=()=>{ask.hidden=true;verify.hidden=false;keep.focus();};
    keep.onclick=()=>{verify.hidden=true;ask.hidden=false;ask.focus();};
    cancel.onclick=async()=>{
      cancel.disabled=keep.disabled=true;
      const msg=box.querySelector('[role=alert]');
      msg.textContent='';
      try{
        const res=await fetch('api/admin/orders/'+cancel.dataset.cancel+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',credentials:'same-origin'});
        const data=await res.json();
        if(!res.ok) throw new Error(data.error||'Annulation refusée.');
        const url=new URL(location.href);
        url.searchParams.set('bon',cancel.dataset.cancel);
        location.replace(url.href);
      }catch(e){msg.textContent=e.message==='Failed to fetch'?'Le registre ne répond pas. Réessayez : les pièces ne seront remises en stock qu’une fois.':(e.message.includes('JSON')?'Impossible de lire la réponse. Actualisez le registre.':e.message);cancel.disabled=keep.disabled=false;}
    };
  }
})();