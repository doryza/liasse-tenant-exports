const toggle = document.getElementById('admin-toggle');
const links = document.getElementById('admin-links');
if (toggle && links) {
  document.documentElement.classList.add('admin-js');
  toggle.setAttribute('aria-expanded','false');
  toggle.addEventListener('click',()=>{
    const open=links.classList.toggle('open');
    toggle.setAttribute('aria-expanded',String(open));
  });
}