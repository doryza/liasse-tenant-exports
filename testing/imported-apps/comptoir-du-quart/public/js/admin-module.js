(()=>{
  const payload=JSON.parse(document.getElementById('module-info').textContent);
  const mod=payload.mod;
  let rows=payload.items,page=1,editing=null,removing=null;
  const $=id=>document.getElementById(id);
  const endpoint='api/admin/'+mod.key;
  const product=mod.key==='products';
  const archived=product&&payload.archived===true;
  function node(tag,text){const e=document.createElement(tag);if(text!==undefined) e.textContent=text;return e;}
  function action(text,fn){const b=node('button',text);b.type='button';b.className='abtn small';b.onclick=fn;return b;}
  function money(c){return (Number(c)/100).toLocaleString('fr-CA',{minimumFractionDigits:2,maximumFractionDigits:2})+' $ CA';}
  function norm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
  function render(){
    const term=norm($('filter').value);
    const sort=$('sort').value;
    const selected=rows.filter(r=>norm([r.name,r.title,r.description,r.category].join(' ')).includes(term)).sort((a,b)=>sort==='alpha'?(a.name||a.title).localeCompare(b.name||b.title,'fr'):sort==='older'?a.id-b.id:b.id-a.id);
    const pages=Math.max(1,Math.ceil(selected.length/10));
    page=Math.min(page,pages);
    const target=$('records');
    target.replaceChildren();
    if(!selected.length){
      const row=node('tr');
      const cell=node('td',term?'Aucune fiche ne correspond. Effacez la recherche pour revoir la liste.':archived?'Aucune pâtisserie retirée.':'Aucune fiche. Ajoutez la première pour commencer.');
      cell.colSpan=4;row.append(cell);target.append(row);
    }
    for(const r of selected.slice((page-1)*10,page*10)){
      const tr=node('tr');
      tr.append(node('td',(r.name||r.title)+(product&&!r.active?' · hors boutique':'')),node('td',product?r.stock+' pièces':r.category||'Sans rubrique'),node('td',product?money(r.price4_cents)+' / '+money(r.price6_cents):r.published?'Finalisée':'Brouillon'));
      const acts=node('td');
      const wrap=node('div');
      wrap.className='table-actions';
      if(archived) wrap.append(action('Restaurer hors boutique',event=>restore(r,event.currentTarget)));
      else wrap.append(action('Modifier',()=>openEditor(r)),action('Retirer',()=>askRemove(r)));
      acts.append(wrap);tr.append(acts);target.append(tr);
    }
    $('position').textContent='Page '+page+' sur '+pages+' · '+selected.length+(selected.length===1?' fiche':' fiches');
    $('previous').disabled=page===1;
    $('following').disabled=page>=pages;
  }
  async function restore(row,button){
    button.disabled=true;
    try{
      const res=await fetch(endpoint+'/'+row.id+'/restore',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'});
      const data=await res.json();
      if(!res.ok||!data.product){$('feedback').textContent=data.error||'Restauration refusée.';return;}
      rows=rows.filter(r=>r.id!==row.id);
      render();
      $('feedback').textContent=row.name+' : fiche restaurée, hors boutique.';
    }catch{$('feedback').textContent='Impossible de vérifier la restauration. Actualisez la liste.';}finally{button.disabled=false;}
  }
  async function refresh(){
    try{
      const res=await fetch(endpoint+(archived?'?archives=1':''),{cache:'no-store',credentials:'same-origin'});
      const data=await res.json();
      if(!res.ok){$('feedback').textContent=data.error;return;}
      rows=data[mod.key];
      render();
      $('feedback').textContent='Liste actualisée.';
    }catch{$('feedback').textContent='Actualisation impossible. Réessayez.';}
  }
  function openEditor(row){
    editing=row;
    $('dialog-heading').textContent=row?'Modifier la fiche':product?'Nouvelle pâtisserie':'Nouvelle note';
    $('edit-error').textContent='';
    const host=$('fields');
    host.replaceChildren();
    for(const f of mod.fields){
      const box=node('div');box.className='editor-field';
      const lab=node('label',f.label+(f.required?' · obligatoire':''));lab.htmlFor='input-'+f.name;
      const input=node(f.type==='textarea'?'textarea':'input');
      input.id=lab.htmlFor;
      input.name=f.name;
      if(f.type!=='textarea') input.type=f.type==='image'?'url':f.type==='boolean'?'checkbox':f.type==='number'?'number':'text';
      input.required=!!f.required;
      input.placeholder=f.placeholder||'';
      if(f.maxLength) input.maxLength=f.maxLength;
      if(f.type==='number') for(const a of ['min','max','step']) input[a]=f[a];
      if(f.type==='boolean') input.checked=row?!!row[f.name]:!!f.default;
      else input.value=row?.[f.name]??'';
      const help=node('small',f.description);help.id='help-'+f.name;input.setAttribute('aria-describedby',help.id);
      box.append(lab,input,help);
      if(f.type==='image') window.AdminMedia(box,input,on=>{$('save-item').disabled=on;$('close-edit').disabled=on;});
      host.append(box);
    }
    $('editor').showModal();
    host.querySelector('input,textarea')?.focus();
  }
  function askRemove(row){
    removing=row;
    $('remove-name').textContent=row.name||row.title;
    $('remove-error').textContent='';
    $('remove-dialog').showModal();
    $('keep').focus();
  }
  $('edit-form').onsubmit=async e=>{
    e.preventDefault();
    const data={};
    for(const f of mod.fields){const n=$('input-'+f.name);data[f.name]=f.type==='boolean'?n.checked:f.type==='number'?Number(n.value):n.value;}
    if(editing&&product) data.version=editing.version;
    $('save-item').disabled=$('close-edit').disabled=true;
    try{
      const res=await fetch(endpoint+(editing?'/'+editing.id:''),{method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
      const result=await res.json();
      if(!res.ok){$('edit-error').textContent=result.error||'Vérifiez les champs de la fiche.';return;}
      const record=result[mod.single];
      rows=[record,...rows.filter(r=>r.id!==record.id)];
      $('editor').close();render();$('feedback').textContent='Fiche enregistrée.';
    }catch{$('edit-error').textContent='Enregistrement impossible. Actualisez la liste avant de réessayer.';}finally{$('save-item').disabled=$('close-edit').disabled=false;}
  };
  $('remove-now').onclick=async()=>{
    if(!removing) return;
    const id=removing.id;
    $('remove-now').disabled=$('keep').disabled=true;
    try{
      const res=await fetch(endpoint+'/'+id,{method:'DELETE'});
      const data=await res.json();
      if(!res.ok){$('remove-error').textContent=data.error;return;}
      rows=rows.filter(r=>r.id!==id);render();$('remove-dialog').close();$('feedback').textContent='Fiche retirée.';
    }catch{$('remove-error').textContent='Retrait impossible. Actualisez la liste et réessayez.';}finally{$('remove-now').disabled=$('keep').disabled=false;}
  };
  $('editor').addEventListener('cancel',e=>{if($('close-edit').disabled) e.preventDefault();});
  $('remove-dialog').addEventListener('cancel',e=>{if($('keep').disabled) e.preventDefault();});
  $('add-item').onclick=()=>openEditor(null);
  $('keep').onclick=()=>$('remove-dialog').close();
  $('close-edit').onclick=()=>$('editor').close();
  $('refresh-list').onclick=refresh;
  $('filter').oninput=()=>{page=1;render();};
  $('sort').onchange=()=>{page=1;render();};
  $('previous').onclick=()=>{page--;render();};
  $('following').onclick=()=>{page++;render();};
  render();
})();