(()=>{
 const button=document.querySelector('.menu-toggle');
 const panel=document.querySelector('#desk-menu');
 function set(open){
  panel.hidden=!open;
  button.setAttribute('aria-expanded',String(open));
 }
 button.addEventListener('click',()=>set(panel.hidden));
 document.addEventListener('click',e=>{if(!panel.contains(e.target)&&!button.contains(e.target)) set(false);});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){set(false);button.focus();}});
})();