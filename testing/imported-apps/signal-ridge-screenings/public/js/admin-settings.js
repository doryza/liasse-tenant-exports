const {lang,t}=JSON.parse(document.getElementById('copy-state').textContent);
const form=document.getElementById('copy-form');
const select=document.getElementById('text-key');
const value=document.getElementById('text-value');
const status=document.getElementById('copy-status');
function read() {
  value.value=select.selectedOptions[0].dataset.value;
  status.textContent='';
}
async function save(reset) {
  const opt=select.selectedOptions[0];
  const text=reset?'':value.value.trim();
  if (!reset && (!text || (opt.dataset.base.match(/\{\w+\}/g) || []).some(key=>!text.includes(key)))) {
    status.textContent=t.settingshint;
    return;
  }
  form.querySelectorAll('button,select,textarea').forEach(node=>node.disabled=true);
  try {
    const key='text_'+opt.value+'_'+lang;
    const res=await fetch('api/admin/settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,value:text})});
    if (!res.ok) throw new Error();
    const saved=await res.json();
    if (saved.key!==key || saved.value!==text) throw new Error();
    opt.dataset.value=saved.value || opt.dataset.base;
    read();
    status.textContent=reset?t.restore:t.saved;
  } catch {status.textContent=t.error;}
  finally {form.querySelectorAll('button,select,textarea').forEach(node=>node.disabled=false);}
}
select.onchange=read;
form.onsubmit=e=>{e.preventDefault();save(false);};
document.getElementById('restore').onclick=()=>save(true);
read();