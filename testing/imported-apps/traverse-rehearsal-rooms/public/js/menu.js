(()=>{
  const toggle=document.getElementById('menu-switch');
  const nav=document.getElementById('mast-nav');
  function open(value) {
    nav.classList.toggle('reveal',value);
    toggle.setAttribute('aria-expanded',String(value));
  }
  toggle.addEventListener('click',()=>open(toggle.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('reveal')) { open(false); toggle.focus(); }});
  document.addEventListener('click',e=>{if(!nav.contains(e.target)&&!toggle.contains(e.target)) open(false);});
})();