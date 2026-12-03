async function request(url,method='GET',body){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),url.endsWith('generate-image')?150000:25000);
  try{
    const response=await fetch(url,{method,credentials:'same-origin',cache:'no-store',signal:controller.signal,headers:{Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    let result;
    try{result=await response.json();}catch{throw new Error('Réponse illisible. Rouvrez votre accès au personnel puis réessayez.');}
    if(!response.ok) throw new Error(result.error||'La demande a échoué. Actualisez la liste.');
    return result;
  }catch(e){
    if(e.name==='AbortError') throw new Error('Le délai est dépassé. Actualisez la page pour vérifier le résultat avant de réessayer.');
    if(e instanceof TypeError) throw new Error('Connexion interrompue. Vérifiez votre connexion puis actualisez la page.');
    throw e;
  }finally{clearTimeout(timer);}
}
function fileData(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(new Error('Le fichier ne peut pas être lu.'));r.readAsDataURL(file);});}
for(const tools of document.querySelectorAll('.media-tools')){
  const target=document.getElementById(tools.dataset.target);
  const file=tools.querySelector('.upload-file');
  const generate=tools.querySelector('.generate');
  const output=tools.querySelector('output');
  async function media(task){
    const form=tools.closest('form');
    const submit=form.querySelector('[type="submit"]');
    const closeButtons=form.querySelectorAll('[data-close]');
    const dialog=form.closest('dialog');
    const block=e=>e.preventDefault();
    dialog?.addEventListener('cancel',block);
    closeButtons.forEach(b=>{b.disabled=true;});
    file.disabled=generate.disabled=submit.disabled=true;
    output.textContent='Préparation de l’image…';
    try{const result=await task();target.value=result.imageUrl;output.textContent='Image prête. Enregistrez pour l’appliquer.';}catch(e){output.textContent=e.message;}finally{
      file.disabled=generate.disabled=submit.disabled=false;
      closeButtons.forEach(b=>{b.disabled=false;});
      dialog?.removeEventListener('cancel',block);
    }
  }
  file.addEventListener('change',async()=>{
    const selected=file.files[0];
    if(!selected) return;
    if(selected.size>2500000||!['image/png','image/jpeg','image/webp'].includes(selected.type)){output.textContent='Choisissez un JPEG, PNG ou WebP de moins de 2,5 Mo.';file.value='';return;}
    await media(async()=>await request('api/admin/upload','POST',{data:await fileData(selected)}));
    file.value='';
  });
  generate.addEventListener('click',async()=>{
    const prompt=tools.querySelector('.image-prompt').value.trim();
    if(prompt.length<4){output.textContent='Décrivez d’abord votre illustration en quelques mots.';return;}
    await media(()=>request('api/admin/generate-image','POST',{prompt}));
  });
}
for(const form of document.querySelectorAll('.setting-form')) form.addEventListener('submit',async e=>{
  e.preventDefault();
  const b=form.querySelector('button[type="submit"]');
  if(b.disabled) return;
  const out=form.querySelector('div>output');
  b.disabled=true;
  try{await request('api/admin/settings','PUT',{key:form.dataset.key,value:form.elements.value.value});out.textContent='Réglage enregistré.';}catch(err){out.textContent=err.message;}finally{b.disabled=false;}
});
const manager=document.getElementById('manager');
if(manager) manage(manager);
function manage(root){
  const m=JSON.parse(root.dataset.module);
  let rows=JSON.parse(root.dataset.rows);
  let page=1;
  let editId=null;
  let removeId=null;
  const byId=id=>document.getElementById(id);
  const form=byId('edit-form');
  const editor=byId('editor');
  const deletion=byId('remove-dialog');
  const status=byId('manager-status');
  const api='api/admin/'+m.key;
  const atelier=m.key==='workshops';
  function draw(){
    const term=byId('filter').value.toLocaleLowerCase('fr').trim();
    const visible=rows.filter(x=>x.title.toLocaleLowerCase('fr').includes(term));
    const sort=byId('sort').value;
    if(sort!=='initial') visible.sort((a,b)=>(sort==='az'?1:-1)*a.title.localeCompare(b.title,'fr'));
    const pages=Math.max(1,Math.ceil(visible.length/10));
    page=Math.max(1,Math.min(page,pages));
    const tbody=byId('rows');
    tbody.replaceChildren();
    for(const row of visible.slice((page-1)*10,page*10)){
      const tr=tbody.insertRow();
      tr.insertCell().textContent=row.title;
      tr.insertCell().textContent=atelier?new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(row.day+'T12:00:00Z'))+' · '+row.start_time+' – '+row.end_time:row.category;
      tr.insertCell().textContent=atelier?(row.published?'Ouvert':'Privé'):(row.published?'Prête':'Brouillon');
      const actions=tr.insertCell();
      if(atelier){
        const register=document.createElement('a');
        register.href='personnel?seance='+encodeURIComponent(row.id);
        register.textContent='Registre : '+row.booked+'/2 places réservées · '+row.queued+' en attente';
        actions.append(register,document.createElement('br'));
      }
      const controls=[['edit','Modifier']];
      if(atelier) controls.push(['repeat','Programmer à nouveau']);
      if(!atelier||(!row.booked&&!row.queued)) controls.push(['remove','Supprimer']);
      for(const [attr,label] of controls){
        const b=document.createElement('button');
        b.type='button';
        b.dataset[attr]=row.id;
        b.textContent=label;
        b.setAttribute('aria-label',label+' : '+row.title);
        actions.append(b,' ');
      }
    }
    if(!visible.length){const cell=tbody.insertRow().insertCell();cell.colSpan=4;cell.textContent=term?'Aucun résultat. Effacez le filtre pour retrouver la liste.':'Ajoutez un premier élément pour remplir cette liste.';}
    byId('page').textContent='Page '+page+' sur '+pages;
    byId('prev').disabled=page<=1;
    byId('next').disabled=page>=pages;
  }
  function openEditor(row,repeat=false){
    form.reset();
    form.querySelector('.form-error').textContent='';
    form.querySelectorAll('.media-result').forEach(o=>{o.textContent='';});
    form.querySelectorAll('details').forEach(d=>{d.open=false;});
    editId=repeat?null:(row?.id||null);
    byId('editor-title').textContent=editId?(atelier?'Modifier l’atelier':'Modifier la fiche'):(atelier?'Ajouter un atelier':'Ajouter une fiche');
    for(const f of m.fields){const el=form.elements[f.name];if(f.type==='boolean') el.checked=row?Boolean(row[f.name]):Boolean(f.default);else el.value=row?.[f.name]??'';}
    const locked=atelier&&!repeat&&Boolean(row?.booked||row?.queued);
    if(atelier){
      for(const key of ['day','start_time','end_time','published']) form.elements[key].disabled=locked;
    }
    const note=byId('editor-note');
    note.textContent=locked?'Cette séance a des réservations. Sa date, ses heures et sa visibilité ne peuvent plus être modifiées.':'';
    if(repeat){
      form.elements.day.value='';
      form.elements.published.checked=false;
      byId('editor-title').textContent='Programmer une nouvelle séance';
      note.textContent='Choisissez une date. La nouvelle séance aura deux places libres et restera privée sauf si vous cochez « Ouvrir au public ».';
    }
    editor.showModal();
    (repeat?form.elements.day:form.elements.title).focus();
  }
  async function reload(){rows=(await request(api))[m.key];draw();}
  byId('create').addEventListener('click',()=>openEditor(null));
  byId('filter').addEventListener('input',()=>{page=1;draw();});
  byId('sort').addEventListener('change',()=>{page=1;draw();});
  byId('prev').addEventListener('click',()=>{page--;draw();});
  byId('next').addEventListener('click',()=>{page++;draw();});
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b) return;
    if(b.hasAttribute('data-close')) b.closest('dialog').close();
    if(b.dataset.edit) openEditor(rows.find(x=>String(x.id)===b.dataset.edit));
    if(atelier&&b.dataset.repeat) openEditor(rows.find(x=>String(x.id)===b.dataset.repeat),true);
    if(b.dataset.remove){
      removeId=Number(b.dataset.remove);
      byId('remove-copy').textContent=rows.find(x=>x.id===removeId).title;
      deletion.querySelector('.form-error').textContent='';
      deletion.showModal();
    }
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const b=form.querySelector('[type="submit"]');
    if(b.disabled) return;
    b.disabled=true;
    const body={};
    for(const f of m.fields) body[f.name]=f.type==='boolean'?form.elements[f.name].checked:form.elements[f.name].value;
    try{
      await request(editId?api+'/'+editId:api,editId?'PUT':'POST',body);
      editor.close();
      status.textContent='Modifications enregistrées.';
      try{await reload();}catch{status.textContent='Modifications enregistrées. Actualisez la page pour les afficher.';}
    }catch(err){form.querySelector('.form-error').textContent=err.message;}finally{b.disabled=false;}
  });
  byId('approve-remove').addEventListener('click',async e=>{
    const b=e.currentTarget;
    b.disabled=true;
    try{
      await request(api+'/'+removeId,'DELETE');
      deletion.close();
      status.textContent='Élément supprimé.';
      rows=rows.filter(x=>x.id!==removeId);
      draw();
    }catch(err){deletion.querySelector('.form-error').textContent=err.message;}finally{b.disabled=false;}
  });
  draw();
}