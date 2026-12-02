(()=>{
 const toggle=document.querySelector('.side-toggle');
 toggle.addEventListener('click',()=>{
  const open=document.querySelector('.admin-side').classList.toggle('open');
  toggle.setAttribute('aria-expanded',String(open));
 });
 const flash=document.querySelector('#admin-flash');
 const storage='desk-flash:'+location.href;
 try{
  const message=sessionStorage.getItem(storage);
  if(message){flash.textContent=message;flash.hidden=false;sessionStorage.removeItem(storage);}
 }catch{}
 async function api(url,method,data,fallback){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),url.endsWith('generate-image')?120000:50000);
  try{
   const response=await fetch(url,{method,credentials:'same-origin',signal:controller.signal,headers:{'Content-Type':'application/json','Accept':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
   const json=await response.json().catch(()=>null);
   if(!response.ok||!json) throw new Error(json&&json.error?json.error:fallback);
   return json;
  }catch(e){throw new Error(e.name==='AbortError'||e instanceof TypeError?fallback:e.message);}
  finally{clearTimeout(timer);}
 }
 function reload(message){
  try{sessionStorage.setItem(storage,message);}catch{}
  location.reload();
 }
 window.DeskAdmin={api,reload};
 const form=document.querySelector('#settings-form');
 if(form){
  const key=form.elements.key;
  const value=form.elements.value;
  const error=document.querySelector('#settings-error');
  key.addEventListener('change',()=>{value.value=key.selectedOptions[0].dataset.value;error.textContent='';});
  form.addEventListener('submit',async e=>{
   e.preventDefault();
   const btn=form.querySelector('[type=submit]');
   btn.disabled=true;
   error.textContent='';
   try{await api('api/admin/settings','PUT',{key:key.value,value:value.value},form.dataset.fail);reload(form.dataset.success);}
   catch(err){error.textContent=err.message;btn.disabled=false;}
  });
 }
})();