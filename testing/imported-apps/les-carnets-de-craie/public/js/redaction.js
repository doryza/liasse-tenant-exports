const rq=s=>document.querySelector(s);
function note(el,text,bad=false){
 if(!el) return;
 el.textContent=text;
 el.toggleAttribute('data-error',bad);
}
async function sdk(){
 if(!window.TenantSDK) throw new Error('La connexion à la rédaction est indisponible. Rechargez la page.');
 await TenantSDK.ready;
 return TenantSDK;
}
async function change(url,method,data){
 const client=await sdk();
 const r=await client.fetch(url,{method,cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await r.json().catch(()=>({}));
 if(!r.ok) throw new Error(r.status===401?'Votre accès a expiré. Reconnectez-vous depuis l’entrée de la rédaction.':result.error||'La demande n’a pas abouti. Réessayez.');
 return result;
}
async function enter(){
 const gate=rq('[data-gate]');
 if(!gate) return;
 try{
  const client=await sdk();
  if(!client.auth.isLoggedIn()) return;
  note(rq('#gate-status'),'Vérification de votre accès…');
  const target=gate.dataset.gate;
  const r=await client.fetch(target+location.search,{cache:'no-store',headers:{'X-Redaction-Page':'1'}});
  if(!r.ok){
   const data=await r.json().catch(()=>({}));
   note(rq('#gate-status'),r.status===403?'Ce compte n’a pas accès à la rédaction.':r.status===401?'Votre accès a expiré. Déconnectez-vous, puis reconnectez-vous.':'Ce carnet n’est plus disponible.',true);
   if(data.account){rq('#account-line').hidden=false;rq('#account-id').textContent=data.account;}
   return;
  }
  const doc=new DOMParser().parseFromString(await r.text(),'text/html');
  const main=doc.getElementById('reading');
  if(!main||main.querySelector('[data-gate]')) throw new Error('Votre accès n’a pas pu être vérifié. Rechargez la page.');
  rq('#reading').replaceWith(document.importNode(main,true));
  rq('#proofbar').replaceChildren(...Array.from(doc.getElementById('proofbar').childNodes,n=>document.importNode(n,true)));
  document.title=doc.title;
  history.replaceState(null,'',new URL(target+location.search,document.baseURI));
 }catch(e){note(rq('#gate-status'),e.message,true);}
}
function drawCrop(form,write=false){
 const n=form.elements;
 const size=Math.min(40,Math.max(5,Number(n.crop_size.value)||16));
 const x=Math.min(100-size,Math.max(0,Number(n.crop_x.value)||0));
 const y=Math.min(100-size*1.5,Math.max(0,Number(n.crop_y.value)||0));
 Object.assign(rq('#crop-box').style,{width:size+'%',left:x+'%',top:y+'%'});
 if(write){n.crop_size.value=size;n.crop_x.value=Math.floor(x*10)/10;n.crop_y.value=Math.floor(y*10)/10;}
}
function wireDraft(){
 const form=rq('#draft-form');
 if(!form) return;
 const n=form.elements;
 const pick=n.plate_id;
 const refresh=(copy=false)=>{
  const a=JSON.parse(pick.selectedOptions[0]?.dataset.art||'{}');
  if(copy){
   n.image_url.value='';
   for(const k of ['caption','detail','alt_text','crop_x','crop_y','crop_size']) if(a[k]!=null) n[k].value=a[k];
  }
  const source=n.image_url.value.trim()||a.image_url||'';
  rq('#art-fields').hidden=!source;
  let img=rq('#crop-view img');
  if(source&&/^https:\/\//i.test(source)){
   if(!img){img=document.createElement('img');rq('#crop-view').prepend(img);}
   img.removeAttribute('data-setting-key');
   img.setAttribute('data-content-source',n.image_url.value?'posts:image_url':'planches:image_url');
   img.setAttribute('data-content-id',n.image_url.value?form.dataset.id:pick.value);
   img.onerror=()=>note(form.querySelector('.status'),'Impossible de charger ce dessin. Vérifiez son adresse.',true);
   if(img.getAttribute('src')!==source) img.src=source;
   img.alt=n.alt_text.value;
  }else if(img) img.remove();
  drawCrop(form);
 };
 pick.addEventListener('change',()=>refresh(true));
 n.image_url.addEventListener('change',()=>refresh());
 for(const key of ['crop_x','crop_y','crop_size']) n[key].addEventListener('input',()=>drawCrop(form));
 rq('#crop-view').addEventListener('click',e=>{
  const b=e.currentTarget.getBoundingClientRect();
  const size=Number(n.crop_size.value);
  n.crop_x.value=((e.clientX-b.left)/b.width*100-size/2).toFixed(1);
  n.crop_y.value=((e.clientY-b.top)/b.height*100-size*.75).toFixed(1);
  drawCrop(form,true);
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(form.dataset.busy) return;
  form.dataset.busy='1';
  const preview=e.submitter?.value==='preview';
  const buttons=form.querySelectorAll('[type=submit]');
  buttons.forEach(b=>b.disabled=true);
  const msg=form.querySelector('.status');
  note(msg,'Enregistrement en cours…');
  try{
   drawCrop(form,true);
   const body=Object.fromEntries(new FormData(form));
   body.revision=Number(form.dataset.revision);
   const id=form.dataset.id;
   const p=await change('api/redaction/brouillons'+(id?'/'+id:''),id?'PUT':'POST',body);
   form.dataset.id=p.id;
   form.dataset.revision=p.revision;
   form.action=new URL('api/redaction/brouillons/'+p.id,document.baseURI);
   if(preview){location.assign(new URL('redaction/apercu/'+p.id,document.baseURI));return;}
   history.replaceState(null,'',new URL('redaction/brouillon/'+p.id,document.baseURI));
   const heading=rq('.editor h1');
   heading.textContent='Modifier le brouillon';
   heading.setAttribute('data-lk','t:edit_draft');
   document.title='Modifier le brouillon — '+rq('.wordmark').textContent;
   note(msg,'Brouillon enregistré');
  }catch(err){note(msg,err.message||'Impossible d’enregistrer le brouillon. Réessayez.',true);}
  finally{delete form.dataset.busy;buttons.forEach(b=>b.disabled=false);}
 });
 refresh();
}
function wireRegister(){
 for(const group of document.querySelectorAll('[data-group]')){
  const rows=Array.from(group.querySelectorAll('[data-ledger-row]'));
  if(rows.length<=10) continue;
  let page=0;
  const render=()=>{
   const pages=Math.ceil(rows.length/10);
   rows.forEach((r,i)=>r.hidden=Math.floor(i/10)!==page);
   group.querySelector('[data-page-count]').textContent=(page+1)+' / '+pages;
   group.querySelectorAll('[data-page-step]').forEach(b=>b.disabled=page+Number(b.dataset.pageStep)<0||page+Number(b.dataset.pageStep)>=pages);
  };
  group.querySelectorAll('[data-page-step]').forEach(b=>b.addEventListener('click',()=>{page+=Number(b.dataset.pageStep);render();}));
  render();
 }
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');
 if(!b) return;
 const dialog=rq('#withdraw-dialog');
 if(b.hasAttribute('data-signout')){
  try{const client=await sdk();await client.auth.logout();location.replace(new URL('.',document.baseURI));}catch{alert('Impossible de fermer la session. Réessayez.');}
 }else if(b.hasAttribute('data-withdraw')){
  dialog.dataset.id=b.dataset.withdraw;
  dialog.dataset.revision=b.dataset.revision;
  note(dialog.querySelector('.status'),'');
  dialog.showModal();
 }else if(b.hasAttribute('data-dismiss')) dialog.close();
 else if(b.hasAttribute('data-confirm')||b.hasAttribute('data-publish')){
  const pub=b.hasAttribute('data-publish');
  const id=pub?b.dataset.publish:dialog.dataset.id;
  b.disabled=true;
  const msg=(pub?rq('#proofbar'):dialog).querySelector('.status');
  try{
   await change('api/redaction/'+(pub?'publier/':'retirer/')+id,'POST',{revision:pub?b.dataset.revision:dialog.dataset.revision});
   location.assign(new URL('redaction?'+(pub?'publie='+id:'retrait=1'),document.baseURI));
  }catch(err){note(msg,err.message,true);b.disabled=false;}
 }
});
window.addEventListener('load',async()=>{await enter();wireDraft();wireRegister();});