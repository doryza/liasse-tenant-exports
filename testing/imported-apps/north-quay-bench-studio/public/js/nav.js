(() => {
  const button = document.querySelector('.menu-toggle');
  const nav = document.getElementById('navigation');
  if (!button || !nav) return;
  function show(on) {
    nav.classList.toggle('visible',on);
    button.setAttribute('aria-expanded',String(on));
  }
  button.addEventListener('click',() => show(button.getAttribute('aria-expanded')!=='true'));
  document.addEventListener('keydown',e => {
    if (e.key==='Escape' && nav.classList.contains('visible')) {
      show(false);
      button.focus();
    }
  });
})();