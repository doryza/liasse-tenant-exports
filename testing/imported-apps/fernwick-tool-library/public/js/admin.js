(()=>{
  const $ = id=>document.getElementById(id);
  const initial = JSON.parse($('admin-data').textContent);
  const mod = initial.moduleInfo;
  const path = 'api/admin/'+mod.key;
  let rows = initial.items;
  let page = 1;
  let selected = null;
  function text(id,message) { $(id).textContent=message; }
  async function api(url,method='GET',body) {
    const response = await fetch(url,{method,credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const data = await response.json().catch(()=>({error:'The owner session expired. Open the owner console again.'}));
    if (!response.ok || data.error) {
      const error = new Error(data.error || 'Could not save. Try again.');
      error.status = response.status;
      throw error;
    }
    return data;
  }
  const title = row=>row.name || row.title;
  function btn(label,fn) {
    const b = document.createElement('button');
    b.type='button';
    b.textContent=label;
    b.addEventListener('click',fn);
    return b;
  }
  function draw() {
    const query = $('search').value.trim().toLowerCase();
    const status = $('circulation-filter')?.value || '';
    const list = rows.filter(x=>{
      if (status==='Overdue' ? !x.overdue : status && x.state!==status) return false;
      const number = x.unit_no ? '#'+String(x.unit_no).padStart(2,'0') : '';
      return [number,title(x),x.category,x.state,x.borrower_alias].join(' ').toLowerCase().includes(query);
    });
    const mode = $('sort').value;
    list.sort((a,b)=>mode==='az'?title(a).localeCompare(title(b)):mode==='recent'?new Date(b.updated_at)-new Date(a.updated_at):(a.unit_no||a.id)-(b.unit_no||b.id));
    const pages = Math.max(1,Math.ceil(list.length/10));
    page=Math.min(Math.max(1,page),pages);
    const body = $('record-rows');
    body.replaceChildren();
    for (const row of list.slice((page-1)*10,page*10)) {
      const tr = body.insertRow();
      for (const val of [row.unit_no?'#'+String(row.unit_no).padStart(2,'0'):row.id,title(row),row.category,row.state || (row.published?'Published':'Draft')]) tr.insertCell().textContent=val;
      if (row.state==='Borrowed') {
        const detail=document.createElement('small');
        const due=row.due_label ? (row.overdue?'Overdue since ':'Due ')+row.due_label : 'Date pending first rack visit';
        detail.textContent=[row.borrower_alias,due].filter(Boolean).join(' · ');
        tr.cells[3].append(document.createElement('br'),detail);
      }
      const actions=tr.insertCell();
      actions.append(btn('Edit',()=>edit(row)));
      if (mod.key==='tools') actions.append(btn('Circulation',()=>loan(row)));
      if (row.state==='Borrowed') continue;
      actions.append(btn('Remove',()=>{
        selected=row;
        text('remove-name',title(row));
        text('remove-error','');
        $('remove-dialog').showModal();
      }));
    }
    if (!list.length) {
      const cell=body.insertRow().insertCell();
      cell.colSpan=5;
      cell.textContent=query || status?'No matching records. Try another search or filter.':'No records yet. Add a record to get started.';
    }
    text('range',list.length+' records · Page '+page+' of '+pages);
    $('prev').disabled=page<=1;
    $('next').disabled=page>=pages;
  }
  async function reload() { rows=(await api(path))[mod.key]; draw(); }
  function edit(row) {
    selected=row;
    $('record-form').reset();
    for (const f of mod.fields) {
      const field=$('record-form').elements[f.name];
      if (f.type==='boolean') field.checked=row?Boolean(row[f.name]):Boolean(f.default);
      else field.value=row?(row[f.name]??''):(f.options?.[0]??'');
    }
    text('edit-title',row?'Edit '+title(row):'Add '+(mod.key==='tools'?'tool':'guide note'));
    text('edit-error','');
    $('editor').showModal();
  }
  $('add-record').addEventListener('click',()=>edit(null));
  $('search').addEventListener('input',()=>{page=1;draw();});
  $('sort').addEventListener('change',()=>{page=1;draw();});
  $('circulation-filter')?.addEventListener('change',()=>{page=1;draw();});
  $('prev').addEventListener('click',()=>{page--;draw();});
  $('next').addEventListener('click',()=>{page++;draw();});
  document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.close).close()));
  $('record-form').addEventListener('submit',async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(e.target));
    for (const f of mod.fields) if (f.type==='boolean') data[f.name]=e.target.elements[f.name].checked;
    if (selected && mod.key==='tools') data.revision=selected.revision;
    $('save').disabled=true;
    try {
      await api(path+(selected?'/'+selected.id:''),selected?'PUT':'POST',data);
      $('editor').close();
      text('admin-status','Record saved.');
      await reload();
    } catch(err) {text($('editor').open?'edit-error':'admin-status',err.message);}
    finally {$('save').disabled=false;}
  });
  $('remove-confirm').addEventListener('click',async()=>{
    $('remove-confirm').disabled=true;
    try {
      await api(path+'/'+selected.id,'DELETE');
      $('remove-dialog').close();
      text('admin-status','Record removed.');
      await reload();
    } catch(err) {text($('remove-dialog').open?'remove-error':'admin-status',err.message);}
    finally {$('remove-confirm').disabled=false;}
  });
  function loan(row) {
    selected=row;
    const form=$('loan-form');
    form.reset();
    form.setAttribute('action',path+'/'+row.id+'/action');
    const options=row.state==='Available'?[['checkout','Check out'],['maintenance','Mark under maintenance']]:row.state==='Maintenance'?[['restore','Put back in service']]:[...(row.renewed?[]:[['renew','Renew once']]),['return','Return tool']];
    form.elements.action.replaceChildren(...options.map(([v,label])=>new Option(label,v)));
    text('loan-info','#'+String(row.unit_no).padStart(2,'0')+' '+row.name+' · '+row.state+(row.borrower_alias?' · '+row.borrower_alias+' · due '+(row.due_label || 'pending first rack visit'):'')+(row.renewed?' · Renewal used':''));
    text('loan-status','');
    loanFields();
    $('loan-dialog').showModal();
  }
  function loanFields() {
    const form=$('loan-form');
    const action=form.elements.action.value;
    $('loan-alias').hidden=action!=='checkout';
    $('loan-date').hidden=!['renew','checkout'].includes(action);
    form.elements.borrower_alias.required=!$('loan-alias').hidden;
    form.elements.due_date.required=!$('loan-date').hidden;
  }
  $('loan-form').elements.action.addEventListener('change',loanFields);
  $('loan-form').addEventListener('submit',async e=>{
    e.preventDefault();
    const record=selected;
    const dialog=$('loan-dialog');
    const isCurrentDialog=()=>dialog.open && selected===record;
    const status=()=>isCurrentDialog()?'loan-status':'admin-status';
    $('loan-save').disabled=true;
    try {
      const result=await api(path+'/'+record.id+'/action','POST',{...Object.fromEntries(new FormData(e.target)),revision:record.revision});
      if (isCurrentDialog()) dialog.close();
      text('admin-status',result.message);
      await reload().catch(()=>text('admin-status',result.message+' Reload the page to see the updated list.'));
    } catch(err) {
      if (err.status===409) {
        try { await reload(); }
        catch(e) {
          text(status(),err.message+' The list could not be refreshed. Reload the page before trying again.');
          return;
        }
        const fresh=rows.find(row=>row.id===record.id);
        if (!fresh || fresh.revision!==record.revision) {
          if (isCurrentDialog()) dialog.close();
          text('admin-status',fresh?'The unit changed before your save. Reopen Circulation for the current record.':'The unit was removed before your save. Reopen Circulation from the updated list for any other unit.');
          return;
        }
      }
      text(status(),err.message);
    } finally {$('loan-save').disabled=false;}
  });
  async function imageWork(task) {
    $('save').disabled=true;
    $('generate').disabled=true;
    $('file-image').disabled=true;
    text('edit-error','Preparing image…');
    try {
      const result=await task();
      if (!$('editor').open) return;
      $('f-image_url').value=result.imageUrl;
      text('edit-error','Image ready. Save the record to use it.');
    } catch(err) {text('edit-error',err.message);}
    finally {$('save').disabled=false;$('generate').disabled=false;$('file-image').disabled=false;}
  }
  $('file-image').addEventListener('change',async e=>{
    const file=e.target.files[0];
    if (!file) return;
    if (file.size>1048576) return text('edit-error','Choose an image smaller than 1 MB.');
    await imageWork(async()=>{
      const data=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=()=>reject(new Error('The file could not be read. Choose it again.'));
        reader.readAsDataURL(file);
      });
      return await api('api/admin/upload-image','POST',{data});
    });
  });
  $('generate').addEventListener('click',()=>{
    const prompt=$('image-prompt').value.trim();
    if (!prompt) return text('edit-error','Describe the illustration first.');
    imageWork(()=>api('api/admin/generate-image','POST',{prompt}));
  });
  draw();
})();