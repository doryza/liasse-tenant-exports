document.querySelectorAll('.setting-form').forEach(form=>form.addEventListener('submit',async e=>{
  e.preventDefault();
  const status=form.querySelector('[role=status]');
  const button=form.querySelector('button');
  button.disabled=true;
  try {
    const res=await fetch('api/admin/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:form.dataset.key,value:form.elements.value.value})});
    const result=await res.json();
    status.textContent=res.ok?'Field saved.':result.error||'Field not saved. Try again.';
  } catch {status.textContent='Field not saved. Check your connection and try again.';}
  finally {button.disabled=false;}
}));