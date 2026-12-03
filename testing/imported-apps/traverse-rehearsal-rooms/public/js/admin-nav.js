(()=>{
  const button=document.querySelector('.admin-toggle');
  const side=document.getElementById('desk-side');
  function show(on) {side.classList.toggle('shown',on);button.setAttribute('aria-expanded',String(on));}
  button.addEventListener('click',()=>show(!side.classList.contains('shown')));
  document.addEventListener('keydown',e=>{if(e.key==='Escape') show(false);});
})();