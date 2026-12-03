const $=v=>document.querySelector(v);
const model=JSON.parse($('#admin-data').textContent);
const mod=model.module;
let rows=model.items;
let page=0;
let editing=null;
let deleting=null;
let artBusy=false;
const normalize=v=>String(v||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
async function api(path,method='GET',body){
 const r=await fetch(path,{method,credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok) throw new Error(data.error||(r.status===413?'Image trop volumineuse. Choisissez une image plus petite.':'La demande a échoué. Rechargez la page, puis réessayez.'));
 return data;
}
function draw(){
 const term=normalize($('#filter').value);
 const filtered=rows.filter(r=>normalize([r.name,r.title,r.category,r.detail].join(' ')).includes(term));
 filtered.sort((a,b)=>$('#sort').value==='name'?(a.title||a.name).localeCompare(b.title||b.name,'fr'):$('#sort').value==='id'?a.id-b.id:new Date(b.updated_at)-new Date(a.updated_at)||b.id-a.id);
 const pages=Math.max(1,Math.ceil(filtered.length/10));
 page=Math.min(pages-1,Math.max(0,page));
 const body=$('#rows');
 body.replaceChildren();
 for(const r of filtered.slice(page*10,page*10+10)){
  const tr=body.insertRow();
  for(const v of [r.id,r.title||r.name,mod.key==='posts'?(r.published?'Publié':'Brouillon'):r.detail]) tr.insertCell().textContent=v;
  const cell=tr.insertCell();
  if(mod.key==='posts'){
   const link=document.createElement('a');
   link.href=r.published?'article/'+encodeURIComponent(r.slug):'redaction/apercu/'+encodeURIComponent(r.id);
   link.textContent=r.published?'Lire':'Aperçu';
   link.setAttribute('aria-label',link.textContent+' : '+r.title);
   link.className='inline-action';
   cell.append(link);
  }
  for(const [key,label] of [['edit','Modifier'],['delete','Supprimer']]){
   const b=document.createElement('button');
   b.type='button';
   b.textContent=label;
   b.className='inline-action';
   b.dataset[key]=r.id;
   cell.append(b);
  }
 }
 if(!filtered.length){const td=body.insertRow().insertCell();td.colSpan=4;td.textContent=term?'Aucune entrée pour cette recherche. Effacez le filtre pour tout afficher.':'Aucune entrée. Ajoutez le premier carnet ou dessin.';}
 $('#position').textContent='Page '+(page+1)+' sur '+pages+' · '+filtered.length+' entrée'+(filtered.length===1?'':'s');
 $('#prev').disabled=page===0;
 $('#next').disabled=page>=pages-1;
}
function edit(r){
 editing=r||null;
 $('#record-form').reset();
 $('#form-status').textContent='';
 $('#art-status').textContent='';
 $('#edit-title').textContent=r?'Modifier : '+(r.title||r.name):(mod.key==='posts'?'Créer un article':'Ajouter une planche');
 for(const f of mod.fields){
  const n=$('#f-'+f.name);
  const v=r?.[f.name]??f.default??'';
  if(f.type==='boolean') n.checked=!!v;
  else n.value=v;
 }
 $('#edit-dialog').showModal();
}
async function refresh(message){
 try{
  rows=(await api('api/admin/'+mod.key))[mod.key];
  draw();
  $('#list-status').textContent=message;
 }catch{draw();$('#list-status').textContent=message+' Rechargez la page pour actualiser le registre.';}
}
$('#create').addEventListener('click',()=>edit(null));
$('#filter').addEventListener('input',()=>{page=0;draw();});
$('#sort').addEventListener('change',()=>{page=0;draw();});
$('#prev').addEventListener('click',()=>{page--;draw();});
$('#next').addEventListener('click',()=>{page++;draw();});
$('#rows').addEventListener('click',e=>{
 const b=e.target.closest('button');
 if(!b) return;
 const r=rows.find(v=>v.id===Number(b.dataset.edit||b.dataset.delete));
 if(!r) return;
 if(b.dataset.edit) edit(r);
 else{
  deleting=r;
  $('#delete-name').textContent=r.title||r.name;
  $('#delete-status').textContent='';
  $('#delete-dialog').showModal();
 }
});
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{if(!artBusy) document.getElementById(b.dataset.close).close();}));
$('#edit-dialog').addEventListener('cancel',e=>{if(artBusy||$('#save').disabled) e.preventDefault();});
$('#record-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if(artBusy||$('#save').disabled) return;
 const data={};
 for(const f of mod.fields){
  const n=$('#f-'+f.name);
  data[f.name]=f.type==='boolean'?n.checked:n.value;
 }
 if(editing?.revision) data.revision=editing.revision;
 $('#save').disabled=true;
 try{
  const r=await api('api/admin/'+mod.key+(editing?'/'+editing.id:''),editing?'PUT':'POST',data);
  const row=r.post||r.planche;
  rows=[row,...rows.filter(v=>v.id!==row.id)];
  $('#edit-dialog').close();
  await refresh('Entrée enregistrée.');
 }catch(err){$('#form-status').textContent=err.message;}
 finally{$('#save').disabled=false;}
});
$('#delete-confirm').addEventListener('click',async()=>{
 if(!deleting) return;
 $('#delete-confirm').disabled=true;
 try{
  await api('api/admin/'+mod.key+'/'+deleting.id,'DELETE',{});
  rows=rows.filter(r=>r.id!==deleting.id);
  $('#delete-dialog').close();
  await refresh('Entrée supprimée.');
 }catch(err){$('#delete-status').textContent=err.message;}
 finally{$('#delete-confirm').disabled=false;}
});
async function artwork(task){
 if(artBusy) return;
 artBusy=true;
 $('#save').disabled=true;
 $('#generate').disabled=true;
 $('#art-file').disabled=true;
 $('#art-status').textContent='Préparation du dessin…';
 try{
  const r=await task();
  if(!r.imageUrl) throw new Error('Aucune image reçue. Réessayez.');
  $('#f-image_url').value=r.imageUrl;
  $('#art-status').textContent='Dessin prêt. Enregistrez pour l’utiliser.';
 }catch(err){$('#art-status').textContent=err.message;}
 finally{artBusy=false;$('#save').disabled=false;$('#generate').disabled=false;$('#art-file').disabled=false;}
}
$('#art-file').addEventListener('change',e=>{
 const file=e.target.files[0];
 if(!file) return;
 artwork(async()=>{
  if(file.size>3*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('Choisissez une image JPEG, PNG ou WebP de moins de 3 Mo.');
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Le fichier ne peut pas être lu.'));reader.readAsDataURL(file);});
  return await api('api/admin/upload','POST',{data});
 });
});
$('#generate').addEventListener('click',()=>artwork(()=>api('api/admin/generate-image','POST',{prompt:$('#art-prompt').value})));
draw();
const requested=rows.find(r=>r.id===Number(new URLSearchParams(location.search).get('edit')));
if(requested) edit(requested);