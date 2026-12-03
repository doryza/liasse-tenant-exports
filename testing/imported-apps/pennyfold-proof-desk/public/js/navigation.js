const mastButton = document.querySelector('.menu-toggle');
const deskNav = document.getElementById('desk-nav');
if (mastButton && deskNav) {
  document.documentElement.classList.add('js-nav');
  mastButton.addEventListener('click',()=>{
    const open = deskNav.classList.toggle('opened');
    mastButton.setAttribute('aria-expanded',String(open));
  });
  document.addEventListener('keydown',event=>{
    if (event.key!=='Escape' || !deskNav.classList.contains('opened')) return;
    deskNav.classList.remove('opened');
    mastButton.setAttribute('aria-expanded','false');
    mastButton.focus();
  });
}
const heroArt = document.querySelector('.hero-art img');
if (heroArt) {
  const repair = ()=>{
    const fallback = new URL('public/art/envelope-proof.svg',document.baseURI).href;
    if (heroArt.src!==fallback) heroArt.src=fallback;
  };
  heroArt.addEventListener('error',repair,{once:true});
  if (heroArt.complete && !heroArt.naturalWidth) repair();
}