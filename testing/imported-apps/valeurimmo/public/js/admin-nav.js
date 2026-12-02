(()=>{
  const button = document.querySelector('.side-toggle');
  button.addEventListener('click',()=>{
    const open = document.body.classList.toggle('side-open');
    button.setAttribute('aria-expanded',String(open));
  });
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && document.body.classList.contains('side-open')) {
      document.body.classList.remove('side-open');
      button.setAttribute('aria-expanded','false');
      button.focus();
    }
  });
})();