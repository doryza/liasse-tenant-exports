(()=>{
  const el=id=>document.getElementById(id);
  const t=JSON.parse(el('words').textContent);
  async function api(url,method,body){
    const r=await fetch(url,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const data=await r.json().catch(()=>({}));
    if(!r.ok) throw new Error(data.error||t.failed);
    return data;
  }
  const settings=el('setting-form');
  if(settings) settings.onsubmit=async e=>{e.preventDefault();try{await api('api/admin/settings','PUT',{key:'business_name',value:settings.elements.business_name.value.trim()});settings.querySelector('output').textContent=t.saved;}catch(err){settings.querySelector('output').textContent=err.message||t.network;}};
  if(!el('record-data')) return;
  const data=JSON.parse(el('record-data').textContent),mod=data.mod,url='api/admin/'+mod.key,dialog=el('record-dialog'),form=el('record-form');
  let items=data.items,page=1,id=0;
  function display(){
    const q=el('record-filter').value.trim().toLocaleLowerCase(),order=Number(el('record-order').value);
    const filtered=items.filter(r=>[r.title,r.title_fr,r.title_en,r.plate,r.category,t[r.era]].some(v=>String(v||'').toLocaleLowerCase().includes(q))).sort((a,b)=>((a.plate||a.id)-(b.plate||b.id))*order);
    const pages=Math.max(1,Math.ceil(filtered.length/10));
    page=Math.min(Math.max(1,page),pages);
    el('record-page').textContent=page+' / '+pages;
    el('prev').disabled=page===1;
    el('next').disabled=page===pages;
    const tbody=el('record-rows');
    tbody.replaceChildren();
    for(const r of filtered.slice((page-1)*10,page*10)){
      const tr=tbody.insertRow();
      for(const v of [r.plate||r.id,r['title_'+data.lang]||r.title,t[r.era]||r.category||'—']) tr.insertCell().textContent=v;
      const btn=document.createElement('button');
      btn.textContent=t.edit;
      btn.onclick=()=>editor(r);
      tr.insertCell().append(btn);
    }
    if(!filtered.length){const cell=tbody.insertRow().insertCell();cell.colSpan=4;cell.textContent=t.noRows;}
  }
  function editor(r){
    id=r?.id||0;
    form.reset();
    el('form-feedback').textContent='';
    el('dialog-title').textContent=id?t.edit:t.create;
    el('delete-record').hidden=!id;
    for(const f of mod.fields){const input=form.elements.namedItem(f.name);if(f.type==='boolean') input.checked=Boolean(r?r[f.name]:f.default);else input.value=r?.[f.name]??(f.type==='select'?f.options[0]:f.type==='number'&&f.min===0?'0':'');}
    dialog.showModal();
  }
  async function reload(){items=(await api(url,'GET'))[mod.key];display();}
  el('new-record').onclick=()=>editor(null);
  el('dismiss').onclick=()=>dialog.close();
  el('record-filter').oninput=()=>{page=1;display();};
  el('record-order').onchange=()=>{page=1;display();};
  el('prev').onclick=()=>{page--;display();};
  el('next').onclick=()=>{page++;display();};
  form.onsubmit=async e=>{
    e.preventDefault();
    el('save-record').disabled=true;
    const payload={};
    for(const f of mod.fields){const input=form.elements.namedItem(f.name);payload[f.name]=f.type==='boolean'?input.checked:input.value;}
    try {await api(url+(id?'/'+id:''),id?'PUT':'POST',payload);await reload();dialog.close();el('list-feedback').textContent=t.saved;}catch(err){el('form-feedback').textContent=err.message||t.network;}finally{el('save-record').disabled=false;}
  };
  el('delete-record').onclick=async()=>{if(!window.confirm(t.deleteAsk)) return;try{await api(url+'/'+id,'DELETE');await reload();dialog.close();}catch(e){el('form-feedback').textContent=e.message||t.network;}};
  async function imageJob(job){
    const control=el('image-gen');
    control.disabled=el('image-file').disabled=el('save-record').disabled=true;
    el('form-feedback').textContent=t.busy;
    try{const data=await job();form.elements.image_url.value=data.imageUrl;el('form-feedback').textContent='';}catch(e){el('form-feedback').textContent=e.message||t.imageFail;}finally{control.disabled=el('image-file').disabled=el('save-record').disabled=false;}
  }
  el('image-gen').onclick=()=>{const prompt=window.prompt(t.prompt);if(prompt?.trim()) imageJob(()=>api('api/admin/generate-image','POST',{prompt}));};
  el('image-file').onchange=()=>{
    const file=el('image-file').files[0];
    if(!file) return;
    imageJob(async()=>{
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12000000) throw new Error(t.imageFail);
      const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas'),ratio=Math.min(1,1000/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#F8F5ED';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
      return await api('api/admin/image','POST',{data:canvas.toDataURL('image/jpeg',.78)});
    });
  };
  display();
})();