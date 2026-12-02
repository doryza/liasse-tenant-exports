(()=>{
  const button = document.getElementById('navtoggle');
  const panel = document.getElementById('site-nav');
  function show(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded',String(open));
  }
  button.addEventListener('click',()=>show(panel.hidden));
  document.addEventListener('click',e=>{if (!e.target.closest('.brandnav')) show(false);});
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && !panel.hidden) {
      show(false);
      button.focus();
    }
  });
  document.querySelectorAll('svg use').forEach(el=>{
    const path = el.getAttribute('href');
    if (path && path.includes('#')) el.setAttribute('href',location.href.split('#')[0]+'#'+path.split('#').pop());
  });
  document.addEventListener('DOMContentLoaded',()=>{
    document.querySelectorAll('svg use[href^="#"]').forEach(el=>el.setAttribute('href',location.href.split('#')[0]+el.getAttribute('href')));
  });
})();