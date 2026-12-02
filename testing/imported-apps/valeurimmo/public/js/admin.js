(()=>{
  const $ = id=>document.getElementById(id);
  const w = JSON.parse(document.querySelector('.work').dataset.adminWords);
  async function api(path,method='GET',body) {
    if (!window.TenantSDK) throw new Error(w.failed);
    await TenantSDK.ready;
    const response = await TenantSDK.fetch(path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    const result = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(result.error || w.failed);
    return result;
  }
  document.querySelectorAll('.settingform').forEach(form=>form.addEventListener('submit',async e=>{
    e.preventDefault();
    const note = form.querySelector('.setting-result');
    const button = form.querySelector('button');
    button.disabled=true;
    note.textContent=w.busy;
    try {
      await api('api/admin/settings','PUT',{key:form.dataset.key,value:form.elements.value.value});
      note.textContent=w.saved;
    } catch (err) {note.textContent=err.message || w.failed;}
    finally {button.disabled=false;}
  }));
  const config = $('module-config');
  if (!config) return;
  const m = JSON.parse(config.dataset.module);
  const base = 'api/admin/'+m.key;
  const lang = document.documentElement.lang;
  let items = JSON.parse(config.dataset.items),page=1,editing=null,working=false;
  const nameOf = row=>m.key==='posts'?(lang==='fr'?row.title:row.title_en):row.full_name;
  function button(text,handler) {
    const el=document.createElement('button');
    el.type='button';
    el.textContent=text;
    el.addEventListener('click',handler);
    return el;
  }
  const group=m.fields.find(f=>f.name===(m.key==='posts'?'category':'status'));
  const groupFilter=document.createElement('select');
  const groupLabel=document.createElement('label');
  groupLabel.textContent=group.label;
  groupFilter.add(new Option(m.key==='posts'?w.allSections:w.allStages,''));
  for(const value of group.options) groupFilter.add(new Option(group.optionLabels[value],value));
  groupLabel.appendChild(groupFilter);
  $('sort').closest('label').before(groupLabel);
  groupFilter.addEventListener('change',()=>{page=1;draw();});
  function draw() {
    const needle=$('filter').value.trim().toLocaleLowerCase(lang);
    const rows=items.filter(r=>(!groupFilter.value || groupFilter.value===r[group.name]) && m.fields.some(f=>String(f.optionLabels ? f.optionLabels[r[f.name]] || '' : r[f.name] || '').toLocaleLowerCase(lang).includes(needle)));
    const sort=$('sort').value;
    rows.sort((a,b)=>sort==='alpha'?String(nameOf(a)).localeCompare(String(nameOf(b)),lang):sort==='old'?a.id-b.id:b.id-a.id);
    const pages=Math.max(1,Math.ceil(rows.length/10));
    page=Math.min(Math.max(1,page),pages);
    $('rows').replaceChildren();
    for(const row of rows.slice((page-1)*10,page*10)) {
      const tr=document.createElement('tr');
      const labels=[nameOf(row),group.optionLabels[row[group.name]] || row[group.name],new Date(row.updated_at).toLocaleDateString(lang+'-CA')];
      for(const value of labels) {
        const td=document.createElement('td');
        td.textContent=value;
        tr.appendChild(td);
      }
      if (m.key==='callback_requests') {
        const line=document.createElement('small');
        const call=document.createElement('a');
        call.href='tel:'+String(row.phone).replace(/[^+\d]/g,'');
        call.textContent=row.phone;
        line.append(call,' · '+row.address);
        tr.firstChild.appendChild(line);
        const notice=document.createElement('small');
        const state=['sent','failedMail','pending','off','none'].includes(row.notification_status)?row.notification_status:'pending';
        notice.textContent=w.mailState+' · '+w[state];
        tr.children[1].appendChild(notice);
      }
      const actions=document.createElement('td');
      actions.append(button(w.edit,()=>open(row)),button(w.del,()=>remove(row)));
      tr.appendChild(actions);
      $('rows').appendChild(tr);
    }
    $('empty-list').hidden=!!rows.length;
    $('range').textContent=w.page+' '+page+' / '+pages;
    $('prev').disabled=page<=1;
    $('next').disabled=page>=pages;
  }
  function open(row) {
    if (working) return;
    editing=row ? row.id : null;
    $('record-form').reset();
    $('editor-feedback').textContent='';
    $('dialog-title').textContent=row?w.edit+' · '+nameOf(row):w.newItem;
    for(const f of m.fields) {
      const el=$('f-'+f.name);
      const value=row?row[f.name]:(f.default ?? (f.options && f.options[0]) ?? '');
      if(f.type==='boolean') el.checked=!!Number(value);
      else el.value=value ?? '';
    }
    $('editor').showModal();
  }
  function lock(value) {
    working=value;
    $('editor').querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=value;});
  }
  async function remove(row) {
    if(working || !confirm(w.confirm+'\n'+nameOf(row))) return;
    working=true;
    try {
      await api(base+'/'+row.id,'DELETE');
      items=items.filter(x=>x.id!==row.id);
      draw();
      $('admin-feedback').textContent=w.deleted;
    } catch(err) {$('admin-feedback').textContent=err.message || w.failed;}
    finally {working=false;}
  }
  $('record-form').addEventListener('submit',async e=>{
    e.preventDefault();
    if(working) return;
    const body=Object.fromEntries(m.fields.map(f=>[f.name,f.type==='boolean'?$('f-'+f.name).checked:$('f-'+f.name).value]));
    lock(true);
    $('editor-feedback').textContent=w.busy;
    try {
      const result=await api(editing?base+'/'+editing:base,editing?'PUT':'POST',body);
      const row=result[m.singular];
      items=[row,...items.filter(x=>x.id!==row.id)];
      page=1;
      $('filter').value='';
      if(groupFilter.value && groupFilter.value!==row[group.name]) groupFilter.value='';
      draw();
      $('editor').close();
      $('admin-feedback').textContent=w.saved;
    } catch(err) {$('editor-feedback').textContent=err.message || w.failed;}
    finally {lock(false);}
  });
  async function imageRequest(task) {
    if(working) return;
    lock(true);
    $('editor-feedback').textContent=w.busy;
    try {
      const result=await task();
      if(!result || !result.imageUrl) throw new Error(w.imageFailed);
      $('f-image_url').value=result.imageUrl;
      $('editor-feedback').textContent='';
    } catch(err) {$('editor-feedback').textContent=err.message || w.imageFailed;}
    finally {lock(false);}
  }
  $('upload').addEventListener('change',()=>{
    const file=$('upload').files[0];
    if(!file) return;
    if(file.size>2*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
      $('editor-feedback').textContent=w.uploadLimit;
      $('upload').value='';
      return;
    }
    imageRequest(async()=>{
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error(w.uploadLimit));
        reader.readAsDataURL(file);
      });
      return await api('api/admin/upload','POST',{data});
    });
  });
  $('generate').addEventListener('click',()=>{
    const promptText=window.prompt(w.prompt);
    if(promptText && promptText.trim()) imageRequest(()=>api('api/admin/generate-image','POST',{prompt:promptText.trim()}));
  });
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>{if(!working) $('editor').close();}));
  $('editor').addEventListener('cancel',e=>{if(working) e.preventDefault();});
  $('add-record').addEventListener('click',()=>open(null));
  $('filter').addEventListener('input',()=>{page=1;draw();});
  $('sort').addEventListener('change',()=>{page=1;draw();});
  $('prev').addEventListener('click',()=>{page--;draw();});
  $('next').addEventListener('click',()=>{page++;draw();});
  draw();
  const requested=Number(new URLSearchParams(location.search).get('record'));
  const initial=items.find(row=>row.id===requested);
  if(initial) open(initial);
})();