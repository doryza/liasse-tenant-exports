document.querySelectorAll('.setting-row').forEach(form=>{
  const input=form.elements.value;
  const media=form.querySelector('[data-media]');
  const button=form.querySelector('button[type=submit]');
  if(media) window.AdminMedia(media,input,on=>{button.disabled=on;});
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const msg=form.querySelector(':scope > small[role="status"]');
    button.disabled=true;
    msg.textContent='Enregistrement…';
    try{
      const res=await fetch('api/admin/settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:form.dataset.key,value:input.value.trim()})});
      const data=(await res.json())||{};
      msg.textContent=res.ok&&data.success===true?'Modification enregistrée.':data.error||'Enregistrement refusé.';
    }catch{msg.textContent='Le comptoir ne répond pas. Réessayez.';}finally{button.disabled=false;}
  });
});