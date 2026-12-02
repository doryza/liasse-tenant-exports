(()=>{
 const root=document.querySelector('#module');
 const {api,reload}=window.DeskAdmin;
 const base='api/admin/'+root.dataset.module;
 const failure=root.dataset.failure;
 const rows=[...root.querySelectorAll('tr[data-record]')];
 const search=document.querySelector('#filter');
 const sort=document.querySelector('#sort');
 const statusFilter=document.querySelector('#filter-status');
 const pager=document.querySelector('#pager');
 const editor=document.querySelector('#editor');
 const form=document.querySelector('#edit-form');
 const title=document.querySelector('#editor-title');
 const save=document.querySelector('#save-item');
 const error=document.querySelector('#editor-error');
 const removal=document.querySelector('#delete-dialog');
 const read=r=>JSON.parse(r.dataset.record);
 const key=el=>el.closest('tr[data-record]');
 const readyStorage='desk-ready:'+location.pathname;
 let page=1;
 let current=null;
 let pending=null;
 let mediaBusy=false;
 function takeReadyState(){
  if(root.dataset.module!=='requests') return null;
  try{
   const stored=sessionStorage.getItem(readyStorage);
   if(stored===null) return null;
   sessionStorage.removeItem(readyStorage);
   return JSON.parse(stored);
  }catch{return null;}
 }
 function render(){
  if(!pager) return;
  const q=search.value.trim().toLocaleLowerCase();
  const filtered=rows.filter(r=>r.dataset.search.toLocaleLowerCase().includes(q)&&(!statusFilter||!statusFilter.value||read(r).status===statusFilter.value));
  filtered.sort((a,b)=>{
   if(sort.value==='az') return a.dataset.sortName.localeCompare(b.dataset.sortName,document.documentElement.lang);
   const ra=read(a),rb=read(b);
   const order=Date.parse(rb.created_at)-Date.parse(ra.created_at)||Number(rb.id)-Number(ra.id);
   return sort.value==='old'?-order:order;
  });
  const count=Math.max(1,Math.ceil(filtered.length/10));
  page=Math.max(1,Math.min(page,count));
  rows.forEach(r=>{r.hidden=true;});
  const body=root.querySelector('tbody');
  filtered.slice((page-1)*10,page*10).forEach(r=>{r.hidden=false;body.appendChild(r);});
  document.querySelector('#no-match').hidden=filtered.length!==0;
  root.querySelector('.table-wrap').hidden=!filtered.length;
  pager.hidden=filtered.length<=10;
  document.querySelector('#page-no').textContent=String(page);
  document.querySelector('#page-total').textContent=String(count);
  document.querySelector('#prev').disabled=page===1;
  document.querySelector('#next').disabled=page===count;
 }
 function edit(row){
  current=row;
  form.reset();
  error.textContent='';
  title.textContent=row?title.dataset.edit:title.dataset.new;
  save.textContent=row?save.dataset.edit:save.dataset.new;
  for(const el of form.querySelectorAll('[name]')){
   el.disabled=Boolean(row&&el.name==='kind');
   if(el.name==='kind'){
    const occupied=new Set(rows.map(r=>read(r).kind));
    for(const option of el.options) option.disabled=!row&&occupied.has(option.value);
   }
   if(!row) continue;
   if(el.type==='checkbox') el.checked=Boolean(row[el.name]);
   else el.value=row[el.name]??'';
  }
  const tools=form.querySelector('.image-tools');
  if(tools){tools.open=false;tools.querySelector('[data-image-status]').textContent='';}
  editor.showModal();
 }
 root.addEventListener('click',async e=>{
  const btn=e.target.closest('button');
  if(!btn) return;
  if(btn.hasAttribute('data-edit')) edit(read(key(btn)));
  if(btn.hasAttribute('data-delete')){
   pending=read(key(btn));
   document.querySelector('#delete-name').textContent=key(btn).dataset.sortName;
   document.querySelector('#delete-error').textContent='';
   removal.showModal();
  }
  if(btn.hasAttribute('data-ready')){
   const row=key(btn);
   const id=String(read(row).id);
   const message=row.querySelector('[data-row-error]');
   btn.disabled=true;
   message.hidden=true;
   try{
    const result=await api(base+'/'+id,'PUT',{status:'ready'},failure);
    const updated=result&&result.request;
    if(!updated||String(updated.id)!==id||updated.status!=='ready') throw new Error();
    try{
     sessionStorage.setItem(readyStorage,JSON.stringify({search:search.value,status:statusFilter?statusFilter.value:'',sort:sort.value,page,rowId:id}));
    }catch{}
    reload(root.dataset.changed);
   }catch(err){message.textContent=root.dataset.readyFailure+(err.message?' '+err.message:'');message.hidden=false;btn.disabled=false;}
  }
 });
 const add=document.querySelector('#add-item');
 if(add) add.addEventListener('click',()=>edit(null));
 document.querySelector('#close-editor').addEventListener('click',()=>{if(!mediaBusy) editor.close();});
 editor.addEventListener('cancel',e=>{if(mediaBusy||save.disabled) e.preventDefault();});
 document.querySelector('#cancel-delete').addEventListener('click',()=>removal.close());
 document.querySelector('#confirm-delete').addEventListener('click',async e=>{
  const btn=e.currentTarget;
  if(!pending) return;
  btn.disabled=true;
  try{await api(base+'/'+pending.id,'DELETE',undefined,failure);reload(root.dataset.removed);}
  catch(err){document.querySelector('#delete-error').textContent=err.message;btn.disabled=false;}
 });
 form.addEventListener('submit',async e=>{
  e.preventDefault();
  if(mediaBusy||save.disabled) return;
  const data=Object.fromEntries(new FormData(form));
  form.querySelectorAll('input[type=checkbox][name]').forEach(c=>{data[c.name]=c.checked;});
  save.disabled=true;
  document.querySelector('#close-editor').disabled=true;
  error.textContent='';
  try{
   const result=await api(current?base+'/'+current.id:base,current?'PUT':'POST',data,failure);
   reload(result.duplicate?root.dataset.again:current?root.dataset.changed:root.dataset.added);
  }catch(err){error.textContent=err.message;save.disabled=false;document.querySelector('#close-editor').disabled=false;}
 });
 const readyState=takeReadyState();
 if(readyState){
  if(typeof readyState.search==='string') search.value=readyState.search;
  if(statusFilter&&[...statusFilter.options].some(o=>o.value===readyState.status)) statusFilter.value=readyState.status;
  if([...sort.options].some(o=>o.value===readyState.sort)) sort.value=readyState.sort;
  if(Number.isSafeInteger(readyState.page)&&readyState.page>0) page=readyState.page;
 }
 if(pager){
  search.addEventListener('input',()=>{page=1;render();});
  if(statusFilter) statusFilter.addEventListener('change',()=>{page=1;render();});
  sort.addEventListener('change',()=>{page=1;render();});
  document.querySelector('#prev').addEventListener('click',()=>{page--;render();});
  document.querySelector('#next').addEventListener('click',()=>{page++;render();});
  document.querySelector('#clear-filter').addEventListener('click',()=>{search.value='';if(statusFilter) statusFilter.value='';page=1;render();search.focus();});
  render();
 }
 if(readyState&&typeof readyState.rowId==='string'){
  const row=rows.find(r=>!r.hidden&&String(read(r).id)===readyState.rowId);
  const cell=row&&row.querySelector('.state-cell');
  (cell||statusFilter||search).focus();
 }
 const manage=document.querySelector('#manage-delete');
 if(manage) manage.addEventListener('change',()=>{root.querySelectorAll('[data-delete]').forEach(b=>{b.hidden=!manage.checked;});});
 const tools=form.querySelector('.image-tools');
 if(!tools) return;
 const upload=tools.querySelector('[data-upload]');
 const generate=tools.querySelector('[data-generate]');
 const scene=tools.querySelector('[data-prompt]');
 const note=tools.querySelector('[data-image-status]');
 async function image(make){
  if(mediaBusy) return;
  if(make&&!scene.value.trim()){scene.setCustomValidity(scene.placeholder);scene.reportValidity();scene.setCustomValidity('');return;}
  const file=upload.files[0];
  if(!make&&(!file||file.size>2097152||!['image/png','image/jpeg','image/webp'].includes(file.type))){note.textContent=tools.dataset.bad;return;}
  mediaBusy=true;
  [save,generate,upload,document.querySelector('#close-editor')].forEach(b=>{b.disabled=true;});
  note.textContent=tools.dataset.working;
  try{
   let data;
   if(make) data={prompt:scene.value.trim()};
   else data={data:await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error(tools.dataset.bad));reader.readAsDataURL(file);})};
   const result=await api(make?'api/admin/generate-image':'api/admin/upload','POST',data,tools.dataset.failed);
   form.elements.image_url.value=result.imageUrl;
   note.textContent=tools.dataset.done;
  }catch(err){note.textContent=err.message;}
  finally{mediaBusy=false;[save,generate,upload,document.querySelector('#close-editor')].forEach(b=>{b.disabled=false;});}
 }
 generate.addEventListener('click',()=>image(true));
 upload.addEventListener('change',()=>image(false));
})();