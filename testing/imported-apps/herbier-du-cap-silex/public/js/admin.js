(function() {
  const toggle = document.getElementById('rail-toggle');
  const nav = document.getElementById('rail-nav');
  if (toggle && nav) {
    toggle.closest('.rail').classList.add('enhanced');
    toggle.addEventListener('click',()=>toggle.setAttribute('aria-expanded',String(nav.classList.toggle('shown'))));
  }
  async function request(path,method,body) {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),path.includes('generate-image')?120000:30000);
    try {
      const response = await fetch(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:controller.signal});
      let data;
      try { data=await response.json(); } catch { throw new Error('La réponse n’est pas lisible. Rouvrez le cabinet pour vérifier l’enregistrement.'); }
      if (!response.ok) throw new Error(data.error || 'La modification n’a pas été confirmée. Vérifiez la liste avant de réessayer.');
      return data;
    } catch (e) {
      if (e.name==='AbortError') throw new Error('La réponse tarde. Vérifiez le cabinet avant de relancer l’opération.');
      if (e instanceof TypeError) throw new Error('Le cabinet est inaccessible. Vérifiez votre connexion puis rechargez la liste.');
      throw e;
    } finally { clearTimeout(timer); }
  }
  function preview(tools) {
    const input = document.getElementById(tools.dataset.target);
    const img = tools.querySelector('.art-preview');
    const value = input.value.trim();
    img.hidden = !value || !/^(https:\/\/|public\/art\/[a-z0-9-]+\.svg$)/i.test(value);
    if (!img.hidden) img.src = value; else img.removeAttribute('src');
  }
  function readFile(file) {
    return new Promise((resolve,reject)=>{
      const reader = new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(new Error('Ce fichier ne peut pas être lu. Choisissez une autre image.'));
      reader.readAsDataURL(file);
    });
  }
  for (const tools of document.querySelectorAll('.image-tools')) {
    const input = document.getElementById(tools.dataset.target);
    const file = tools.querySelector('.art-file');
    const generate = tools.querySelector('.generate-art');
    const status = tools.querySelector('.art-status');
    tools.addEventListener('toggle',()=>{if (tools.open) preview(tools);});
    input.addEventListener('change',()=>preview(tools));
    async function choose(action) {
      if (tools.dataset.busy==='1') return;
      tools.dataset.busy='1';
      file.disabled=generate.disabled=true;
      const submit = tools.closest('form').querySelector('button[type="submit"]');
      if (submit) submit.disabled=true;
      const dialog = tools.closest('dialog');
      const keepOpen = e=>e.preventDefault();
      dialog?.addEventListener('cancel',keepOpen);
      dialog?.querySelectorAll('[data-close]').forEach(b=>{b.disabled=true;});
      try {
        status.textContent=action==='upload'?'Dépôt du dessin…':'Génération du dessin…';
        let data;
        if (action==='upload') {
          const selected=file.files[0];
          if (!selected || selected.size>1500000) throw new Error('Choisissez un fichier de moins de 1,5 Mo.');
          data=await request('api/admin/upload','POST',{data:await readFile(selected)});
        } else {
          const prompt=tools.querySelector('.art-prompt').value.trim();
          if (prompt.length<5) throw new Error('Décrivez d’abord le dessin en quelques mots.');
          data=await request('api/admin/generate-image','POST',{prompt,aspectRatio:tools.dataset.ratio});
        }
        input.value=data.imageUrl;
        preview(tools);
        status.textContent='Dessin prêt. Enregistrez pour le conserver dans cette fiche.';
      } catch (error) { status.textContent=error.message; } finally {
        tools.dataset.busy='0';
        file.disabled=generate.disabled=false;
        if (submit) submit.disabled=false;
        dialog?.removeEventListener('cancel',keepOpen);
        dialog?.querySelectorAll('[data-close]').forEach(b=>{b.disabled=false;});
        file.value='';
      }
    }
    file.addEventListener('change',()=>{if (file.files.length) choose('upload');});
    generate.addEventListener('click',()=>choose('generate'));
  }
  const moduleList = document.getElementById('module-list');
  if (!moduleList) return;
  const key=moduleList.dataset.module;
  const titleField=moduleList.dataset.titleField;
  const singular=moduleList.dataset.singular;
  const dialog=document.getElementById('editor');
  const form=document.getElementById('entry-form');
  const tbody=document.getElementById('records');
  const records=Array.from(tbody.rows,row=>({row,data:JSON.parse(row.dataset.entry)}));
  const filter=document.getElementById('list-search');
  const sort=document.getElementById('list-sort');
  const feedback=document.getElementById('list-feedback');
  const message=document.getElementById('editor-message');
  let page=1;
  let editing=null;
  function plain(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim(); }
  function draw() {
    const term=plain(filter.value);
    const matching=records.filter(({data})=>plain([data[titleField],data.id,data.habitat || data.category].join(' ')).includes(term));
    matching.sort((a,b)=>sort.value==='name'?a.data[titleField].localeCompare(b.data[titleField],'fr'):sort.value==='updated'?new Date(b.data.updated_at)-new Date(a.data.updated_at):a.data.id-b.data.id);
    const pages=Math.max(1,Math.ceil(matching.length/10));
    page=Math.min(page,pages);
    for (const {row} of records) row.hidden=true;
    for (const {row} of matching.slice((page-1)*10,page*10)) { tbody.append(row); row.hidden=false; }
    document.getElementById('list-empty').hidden=matching.length!==0;
    document.getElementById('page-state').textContent=matching.length?'Page '+page+' sur '+pages:'Aucune fiche';
    document.getElementById('prev').disabled=page<=1;
    document.getElementById('next').disabled=page>=pages;
  }
  function openEditor(data) {
    editing=data?data.id:null;
    form.reset();
    for (const input of form.elements) {
      if (!input.name || !data) continue;
      if (input.type==='checkbox') input.checked=!!Number(data[input.name]); else input.value=data[input.name] ?? '';
    }
    form.querySelectorAll('.image-tools').forEach(tools=>{tools.open=false;tools.querySelector('.art-status').textContent='';});
    message.textContent='';
    document.getElementById('editor-title').textContent=(data?'Modifier la ':'Ajouter une ')+singular+(data?' nº '+data.id:'');
    dialog.showModal();
    form.elements[titleField].focus();
  }
  function returnToList(flag) {
    const dest=new URL('admin/'+key,document.baseURI);
    dest.searchParams.set(flag,'1');
    location.assign(dest.href);
  }
  document.getElementById('create-entry').addEventListener('click',()=>openEditor(null));
  dialog.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>dialog.close()));
  tbody.addEventListener('click',async event=>{
    const button=event.target.closest('button');
    if (!button) return;
    const row=button.closest('tr');
    const data=JSON.parse(row.dataset.entry);
    if (button.hasAttribute('data-edit')) return openEditor(data);
    if (!button.hasAttribute('data-remove') || !confirm('Retirer définitivement « '+data[titleField]+' » ?')) return;
    button.disabled=true;
    try {
      await request('api/admin/'+key+'/'+data.id,'DELETE');
      returnToList('retire');
    } catch (error) { feedback.textContent=error.message;button.disabled=false; }
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled=true;
    const data=Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type="checkbox"]').forEach(i=>{data[i.name]=i.checked;});
    const stopClose=e=>e.preventDefault();
    dialog.addEventListener('cancel',stopClose);
    dialog.querySelectorAll('[data-close]').forEach(b=>{b.disabled=true;});
    message.textContent='Enregistrement…';
    try {
      await request('api/admin/'+key+(editing?'/'+editing:''),editing?'PUT':'POST',data);
      returnToList('enregistre');
    } catch (error) { message.textContent=error.message; } finally {
      button.disabled=false;
      dialog.removeEventListener('cancel',stopClose);
      dialog.querySelectorAll('[data-close]').forEach(b=>{b.disabled=false;});
    }
  });
  filter.addEventListener('input',()=>{page=1;draw();});
  sort.addEventListener('change',()=>{page=1;draw();});
  document.getElementById('prev').addEventListener('click',()=>{page=Math.max(1,page-1);draw();});
  document.getElementById('next').addEventListener('click',()=>{page++;draw();});
  draw();
  const selected=new URLSearchParams(location.search).get('fiche');
  const match=records.find(r=>String(r.data.id)===selected);
  if (match) openEditor(match.data);
})();