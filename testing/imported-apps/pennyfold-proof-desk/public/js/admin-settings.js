const settingsForm = document.getElementById('settings-form');
const settingFields = JSON.parse(settingsForm.dataset.fields);
const keyInput = settingsForm.elements.key;
const valueInput = settingsForm.elements.value;
const statusLine = document.getElementById('setting-status');
keyInput.addEventListener('change',()=>{
  valueInput.value=settingFields.find(field=>field.key===keyInput.value).value;
  statusLine.textContent='';
});
settingsForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const key=keyInput.value;
  const button=settingsForm.querySelector('[type=submit]');
  button.disabled=true;
  keyInput.disabled=true;
  statusLine.textContent='Saving changes…';
  try {
    const response=await fetch('api/admin/settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,value:valueInput.value})});
    const data=await response.json();
    if (!response.ok) throw new Error(data.error || 'Your changes were not saved.');
    settingFields.find(field=>field.key===key).value=data.value;
    valueInput.value=data.value;
    statusLine.textContent='Changes saved.';
  } catch(err) { statusLine.textContent=err.message || 'Reopen the desk and try again.'; }
  finally {
    keyInput.disabled=false;
    button.disabled=false;
  }
});