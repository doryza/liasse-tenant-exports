(()=>{const {api,imageTools}=window.AtelierAdmin;
document.querySelectorAll('[data-image]').forEach(imageTools);
for(const form of document.querySelectorAll('.setting-form')) form.addEventListener('submit',async event=>{event.preventDefault();
const save=form.querySelector('[type=submit]');
const status=form.querySelector('.save-setting [role=status]');
if(save.disabled) return;
save.disabled=true;
try{await api('api/admin/settings','PUT',{key:form.dataset.key,value:form.elements.value.value});
status.textContent='Réglage enregistré.';
}catch(e){status.textContent=e.message;}
finally{save.disabled=false;}
});
})();