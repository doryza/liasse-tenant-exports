(()=>{
 const form=document.querySelector('#loan-form');
 const storageKey='qa-desk:'+new URL('.',document.baseURI).pathname;
 function forget(){try{sessionStorage.removeItem(storageKey);}catch{}}
 document.querySelectorAll('[data-new-request]').forEach(a=>a.addEventListener('click',forget));
 const outcome=document.querySelector('#outcome');
 if(outcome){forget();outcome.focus({preventScroll:true});}
 if(!form) return;
 const textFields=['borrower_alias','reference'];
 const names=['equipment_id',...textFields];
 const errors={};
 const button=form.querySelector('[type=submit]');
 let saving=false;
 let navigating=false;
 function fields(){return Object.fromEntries(new FormData(form));}
 function store(){
  if(navigating) return;
  try{sessionStorage.setItem(storageKey,JSON.stringify({values:fields(),errors}));}catch{}
 }
 function preview(){
  const selected=form.querySelector('input[type=radio]:checked');
  document.querySelector('#slip-ref').textContent=form.elements.reference.value.trim()||'—';
  document.querySelector('#slip-item').textContent=selected?selected.closest('.tile').querySelector('.tile-name').textContent:'';
  form.querySelectorAll('.tile').forEach(el=>el.classList.toggle('selected',el.querySelector('input').checked));
 }
 function display(){
  const active=Object.values(errors);
  form.querySelectorAll('[data-error]').forEach(p=>{p.hidden=!active.includes(p.dataset.error);});
  for(const name of names) form.querySelectorAll('[name="'+name+'"]').forEach(input=>input.setAttribute('aria-invalid',String(Boolean(errors[name]))));
  document.querySelector('#equipment-field').classList.toggle('invalid',Boolean(errors.equipment_id));
 }
 function focusError(){
  const name=names.find(n=>errors[n]);
  if(name) form.querySelector('[name="'+name+'"]').focus();
 }
 function load(){
  if(form.dataset.serverDraft==='1'){
   form.querySelectorAll('[data-error]:not([hidden])').forEach(p=>{
    const input=form.querySelector('[aria-describedby~="'+p.id+'"]');
    errors[input&&input.name?input.name:'equipment_id']=p.dataset.error;
   });
   store();
  }else{
   try{
    const draft=JSON.parse(sessionStorage.getItem(storageKey)||'null');
    if(draft&&draft.values){
     for(const n of textFields) if(typeof draft.values[n]==='string') form.elements[n].value=draft.values[n];
     form.querySelectorAll('[name=equipment_id]').forEach(r=>{r.checked=r.value===String(draft.values.equipment_id);});
     for(const n of [...names,'form']) if(draft.errors&&typeof draft.errors[n]==='string') errors[n]=draft.errors[n];
    }
   }catch{}
  }
  preview();
  display();
 }
 function validate(){
  const a=fields();
  if(!a.equipment_id) errors.equipment_id='item_missing';
  for(const [n,short,max] of [['borrower_alias','alias',60],['reference','ref',40]]){
   const value=String(a[n]||'').trim();
   if(!value) errors[n]=short+'_missing';
   else if(value.length>max||/[\u0000-\u001f\u007f]/.test(value)) errors[n]=short+'_invalid';
  }
 }
 function change(e){
  if(!names.includes(e.target.name)) return;
  delete errors[e.target.name];
  delete errors.form;
  if(errors.reference==='conflict') delete errors.reference;
  preview();
  display();
  store();
 }
 function busy(on){
  saving=on;
  button.disabled=on;
  form.querySelector('[data-idle]').hidden=on;
  form.querySelector('[data-busy]').hidden=!on;
  form.setAttribute('aria-busy',String(on));
 }
 load();
 form.querySelectorAll('img[data-fallback]').forEach(img=>{
  function fallback(){if(img.getAttribute('src')!==img.dataset.fallback) img.src=img.dataset.fallback;}
  img.addEventListener('error',fallback,{once:true});
  if(img.complete&&!img.naturalWidth) fallback();
 });
 form.addEventListener('input',change);
 form.addEventListener('change',change);
 document.querySelectorAll('.languages a').forEach(a=>a.addEventListener('click',store));
 window.addEventListener('pagehide',store);
 window.addEventListener('pageshow',e=>{if(e.persisted){navigating=false;busy(false);preview();}});
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(saving) return;
  for(const k of Object.keys(errors)) delete errors[k];
  validate();
  display();
  store();
  if(Object.keys(errors).length){focusError();return;}
  busy(true);
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),18000);
  const body=fields();
  const inputs=[...form.querySelectorAll('input')];
  inputs.forEach(el=>{el.readOnly=true;if(el.type==='radio') el.disabled=true;});
  try{
   const response=await fetch('api/requests?lang='+document.documentElement.lang,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:controller.signal});
   const data=await response.json();
   if(response.ok&&typeof data.next==='string'&&/^ticket\/[a-f0-9]{64}(\?again=1)?$/.test(data.next)){
    navigating=true;
    forget();
    location.assign(new URL(data.next,document.baseURI).href);
   }else if(data.fields&&Object.keys(data.fields).length){
    for(const n of names) if(typeof data.fields[n]==='string') errors[n]=data.fields[n];
   }else errors.form='save_error';
  }catch{errors.form='save_error';}
  finally{
   clearTimeout(timer);
   inputs.forEach(el=>{el.readOnly=false;el.disabled=false;});
   if(!navigating){busy(false);display();store();focusError();}
  }
 });
})();