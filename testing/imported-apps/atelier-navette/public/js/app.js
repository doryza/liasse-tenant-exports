async function startPlatform(){
  if(!window.TenantSDK) return;
  try{
    await TenantSDK.ready;
    TenantSDK.ui.showInstallBanner();
    if(!TenantSDK.config?.notifications?.enabled) return;
    document.querySelectorAll('[data-push-btn]').forEach(b=>{b.hidden=false;});
    if(document.body.dataset.page!=='accueil') return;
    let interacted=false;
    let elapsed=false;
    let opened=false;
    function propose(){
      if(opened||!elapsed||!interacted||document.hidden) return;
      opened=true;
      try{TenantSDK.ui.showPushPrompt({title:'Les nouvelles de l’atelier',description:'Activez les notifications si vous le souhaitez. Les références de réservation restent uniquement à l’écran.'});}catch{}
    }
    function interest(){interacted=true;propose();}
    window.addEventListener('scroll',interest,{once:true,passive:true});
    document.addEventListener('click',interest,{once:true});
    setTimeout(()=>{elapsed=true;propose();},8000);
  }catch{}
}
if(document.readyState==='complete') startPlatform();
else window.addEventListener('load',startPlatform,{once:true});
const calendar=document.querySelector('[data-calendar]');
if(calendar){
  const words=JSON.parse(calendar.dataset.words);
  const signature=calendar.dataset.schedule;
  let busy=false;
  async function refresh(){
    if(busy||document.hidden||!navigator.onLine) return;
    busy=true;
    try{
      const response=await fetch('api/disponibilites',{cache:'no-store',headers:{Accept:'application/json'}});
      if(!response.ok) return;
      const {sessions}=await response.json();
      if(JSON.stringify(sessions.map(s=>[s.id,s.day,s.title,s.start_time,s.end_time]))!==signature){location.reload();return;}
      for(const s of sessions){
        const key=s.free===0?'full':s.free===1?'one':'two';
        document.querySelectorAll('[data-weave="'+s.id+'"]').forEach(el=>{el.dataset.free=s.free;});
        document.querySelectorAll('[data-availability="'+s.id+'"]').forEach(el=>{el.textContent=words[key];el.dataset.lk='t:'+key;});
        const label=document.querySelector('[data-action="'+s.id+'"]');
        if(label){
          label.textContent=s.free?words.book:words.join;
          label.dataset.lk='t:'+(s.free?'book':'join');
          label.closest('a').setAttribute('aria-label',label.textContent+' : '+s.title);
        }
      }
    }catch{}finally{busy=false;}
  }
  setInterval(refresh,10000);
  window.addEventListener('focus',refresh);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',refresh);
}
const copyButton=document.querySelector('[data-copy]');
if(copyButton) copyButton.addEventListener('click',async()=>{
  const output=document.getElementById('reference');
  const feedback=document.getElementById('copy-result');
  try{await navigator.clipboard.writeText(output.textContent.trim());feedback.textContent=copyButton.dataset.success;}catch{
    const range=document.createRange();
    range.selectNodeContents(output);
    const selection=window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    feedback.textContent=copyButton.dataset.fallback;
  }
});
const booking=document.querySelector('.booking-form');
if(booking){
  const button=booking.querySelector('button[type="submit"]');
  booking.addEventListener('submit',()=>{button.disabled=true;});
  window.addEventListener('pageshow',()=>{button.disabled=false;});
}