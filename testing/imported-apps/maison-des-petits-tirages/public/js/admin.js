(function() {
  const $ = s=>document.querySelector(s);
  const sidebar = $('.side-menu');
  if (sidebar && matchMedia('(max-width:870px)').matches) sidebar.open=false;
  async function api(url,method,body) {
    const opts={method,credentials:'same-origin',headers:{'Content-Type':'application/json'}};
    if (body!==undefined) opts.body=JSON.stringify(body);
    let res;
    try { res=await fetch(url,opts); } catch { throw new Error('Connexion interrompue. Réessayez.'); }
    const data=await res.json().catch(()=>null);
    if (!res.ok || !data || typeof data!=='object') throw new Error(data?.error || 'La demande n’a pas abouti. Rechargez la page.');
    return data;
  }
  for (const form of document.querySelectorAll('.setting-form')) form.addEventListener('submit',async e=>{
    e.preventDefault();
    const status=form.querySelector('[role=status]');
    const button=form.querySelector('button');
    button.disabled=true;
    status.textContent='Enregistrement…';
    try {
      const result=await api('api/admin/settings','PUT',{key:form.dataset.key,value:form.elements.value.value.trim()});
      if(result.success!==true) throw new Error('Enregistrement non confirmé. Rechargez la page.');
      status.textContent='Réglage enregistré.';
    }
    catch(err){status.textContent=err.message;}
    finally{button.disabled=false;}
  });
  const data=$('#module-data');
  if (!data) return;
  const {mod,items}=JSON.parse(data.textContent);
  const endpoint='api/admin/'+mod.key;
  const form=$('#item-form');
  const dlg=$('#item-dialog');
  let current=null;
  let deleting=null;
  let page=1;
  let processing=false;
  const fold=s=>String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[—–]/g,'-').toLowerCase();
  function cell(row,text) {const td=document.createElement('td');td.textContent=text;row.append(td);return td;}
  function paint() {
    const term=fold($('#filter').value.trim());
    const state=$('#zine-state')?.value;
    const filtered=items.filter(i=>{
      if(state && state!==(i.archived?'archive':i.stock===0?'sold':'stock')) return false;
      return fold([i.title,i.reference,i.category].join(' ')).includes(term);
    });
    const order=$('#sort').value;
    filtered.sort((a,b)=>order==='title'?a.title.localeCompare(b.title,'fr'):order==='recent'?new Date(b.updated_at)-new Date(a.updated_at):mod.key==='zines'?a.reference.localeCompare(b.reference):a.id-b.id);
    const pages=Math.max(1,Math.ceil(filtered.length/10));
    page=Math.max(1,Math.min(page,pages));
    const tbody=$('#rows');
    tbody.replaceChildren();
    for (const item of filtered.slice((page-1)*10,page*10)) {
      const row=document.createElement('tr');
      cell(row,(item.reference?item.reference.toUpperCase().replace('-','—')+' · ':'')+item.title);
      cell(row,mod.key==='zines'?(item.stock===0?'Épuisé':item.stock+' ex.')+' · '+(item.archived?'Archivée':'Active'):(item.category || 'Sans rubrique')+' · '+(item.published?'Finalisée':'Brouillon'));
      const actions=cell(row,'');
      for (const [key,label] of [['edit','Modifier'],['delete','Supprimer']]) {
        const b=document.createElement('button');
        b.type='button';b.dataset[key]=item.id;b.textContent=label;
        b.setAttribute('aria-label',label+' : '+item.title);
        actions.append(b);
      }
      tbody.append(row);
    }
    $('#no-items').hidden=filtered.length!==0;
    $('#page-number').textContent=page+' / '+pages;
    $('#previous').disabled=page===1;
    $('#following').disabled=page===pages;
  }
  function preview() {
    const url=form.elements.image_url.value;
    const img=$('#preview');
    img.hidden=!/^https:\/\//.test(url);
    if (!img.hidden) img.src=url;else img.removeAttribute('src');
  }
  function open(item) {
    current=item || null;
    form.reset();
    for (const field of mod.fields) {
      const el=form.elements.namedItem(field.name);
      const value=item?item[field.name]:field.default;
      if(field.type==='boolean')el.checked=Boolean(value);else el.value=value ?? '';
      if(field.immutable)el.readOnly=Boolean(item);
    }
    $('#dialog-heading').textContent=(item?'Modifier':'Ajouter')+(mod.key==='zines'?' un zine':' une note');
    $('#modal-status').textContent='';
    $('.image-tools').open=false;
    preview();
    dlg.showModal();
    (item?form.elements.title:form.querySelector('input')).focus();
  }
  function lock(yes) {
    processing=yes;
    dlg.querySelectorAll('button,input[type=file]').forEach(el=>{el.disabled=yes;});
  }
  dlg.addEventListener('cancel',e=>{if(processing)e.preventDefault();});
  $('#new-item').addEventListener('click',()=>open(null));
  $('#filter').addEventListener('input',()=>{page=1;paint();});
  $('#sort').addEventListener('change',()=>{page=1;paint();});
  $('#zine-state')?.addEventListener('change',()=>{page=1;paint();});
  $('#previous').addEventListener('click',()=>{page--;paint();});
  $('#following').addEventListener('click',()=>{page++;paint();});
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    if(b.hasAttribute('data-close')) b.closest('dialog').close();
    if(b.dataset.edit)open(items.find(i=>String(i.id)===b.dataset.edit));
    if(b.dataset.delete){
      deleting=items.find(i=>String(i.id)===b.dataset.delete);
      $('#delete-copy').textContent='« '+deleting.title+' » sera supprimé du registre.';
      $('#delete-error').textContent='';
      $('#delete-dialog').showModal();
    }
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(processing)return;
    const body={};
    for(const field of mod.fields){const el=form.elements.namedItem(field.name);body[field.name]=field.type==='boolean'?el.checked:el.value;}
    if(current && mod.key==='zines')body.revision=current.revision;
    if(mod.key==='zines' && body.archived && !current?.archived && !confirm('Retirer cette fiche du catalogue et de la recherche publique ? Sa couverture et son adresse seront conservées.'))return;
    lock(true);
    try{
      const data=await api(endpoint+(current?'/'+current.id:''),current?'PUT':'POST',body);
      const item=data[mod.singular];
      if(current)items.splice(items.findIndex(i=>i.id===current.id),1,item);else items.push(item);
      dlg.close();
      $('#admin-status').textContent='Modifications enregistrées.';
      paint();
    }catch(err){$('#modal-status').textContent=err.message;}
    finally{lock(false);}
  });
  $('#confirm-delete').addEventListener('click',async e=>{
    const button=e.currentTarget;
    button.disabled=true;
    try{
      const target=deleting;
      const result=await api(endpoint+'/'+target.id,'DELETE',{});
      if(result.success!==true) throw new Error('Suppression non confirmée. Rechargez la page.');
      items.splice(items.findIndex(i=>i.id===target.id),1);
      $('#delete-dialog').close();
      $('#admin-status').textContent='Fiche supprimée.';
      paint();
    }catch(err){$('#delete-error').textContent=err.message;}
    finally{button.disabled=false;}
  });
  form.elements.image_url.addEventListener('change',preview);
  async function imageRequest(url,body) {
    lock(true);
    $('#modal-status').textContent='Préparation de l’image…';
    try{const data=await api(url,'POST',body);form.elements.image_url.value=data.imageUrl;preview();$('#modal-status').textContent='Image prête. Enregistrez la fiche pour la conserver.';}
    catch(err){$('#modal-status').textContent=err.message;}
    finally{lock(false);}
  }
  $('#upload').addEventListener('change',function() {
    const file=this.files[0];
    if(!file)return;
    if(file.size>1300000 || !['image/png','image/jpeg','image/webp'].includes(file.type)){ $('#modal-status').textContent='Choisissez un fichier JPEG, PNG ou WebP de moins de 1,3 Mo.';return; }
    const reader=new FileReader();
    reader.onload=()=>imageRequest('api/admin/upload',{image:reader.result});
    reader.onerror=()=>{$('#modal-status').textContent='Le fichier ne peut pas être lu. Choisissez un autre original.';};
    reader.readAsDataURL(file);
  });
  $('#generate').addEventListener('click',()=>{
    const prompt=$('#image-prompt').value.trim();
    if(prompt.length<5){$('#modal-status').textContent='Décrivez le motif en au moins cinq caractères.';$('#image-prompt').focus();return;}
    imageRequest('api/admin/generate-image',{prompt});
  });
  paint();
})();