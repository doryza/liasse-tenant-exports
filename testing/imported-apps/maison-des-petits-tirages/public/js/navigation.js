document.addEventListener('click',function(event) {
  const button = document.getElementById('menu');
  const nav = document.getElementById('nav');
  if (!button || !nav) return;
  if (button.contains(event.target)) button.setAttribute('aria-expanded',String(nav.classList.toggle('open')));
  else if (!nav.contains(event.target) || event.target.closest('a')) {
    nav.classList.remove('open');
    button.setAttribute('aria-expanded','false');
  }
});
document.addEventListener('keydown',function(e) {
  const nav = document.querySelector('#nav.open');
  if (e.key==='Escape' && nav) {
    nav.classList.remove('open');
    const b = document.getElementById('menu');
    b.setAttribute('aria-expanded','false');
    b.focus();
  }
});
function repairImage(el) {
  if (!(el instanceof HTMLImageElement) || !el.dataset.fallback) return;
  const url = el.dataset.fallback;
  delete el.dataset.fallback;
  el.src = url;
}
document.addEventListener('error',e=>repairImage(e.target),true);
document.querySelectorAll('img[data-fallback]').forEach(el=>{if(el.complete && !el.naturalWidth) repairImage(el);});
window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});