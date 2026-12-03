(() => {
  const bouton = document.getElementById('menu-admin');
  const volet = document.getElementById('volet');
  if (!bouton || !volet) return;
  function basculer(ouvert) {
    bouton.setAttribute('aria-expanded',String(ouvert));
    volet.classList.toggle('ouvert',ouvert);
  }
  bouton.addEventListener('click',()=>basculer(bouton.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('keydown',e=>{
    if (e.key==='Escape' && volet.classList.contains('ouvert')) {
      basculer(false);
      bouton.focus();
    }
  });
})();