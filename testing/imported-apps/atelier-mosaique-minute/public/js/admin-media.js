window.AtelierAdmin=(()=>{
function el(tag,text,cls){const node=document.createElement(tag);
if(text!==undefined) node.textContent=text;
if(cls) node.className=cls;
return node;
}
async function api(url,method='GET',body){const options={method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}};
if(body!==undefined){options.headers['Content-Type']='application/json';options.body=JSON.stringify(body);}
let response;
try{response=await fetch(url,options);}catch{throw new Error('Connexion interrompue. Vérifiez votre réseau avant de réessayer.');}
const data=await response.json().catch(()=>({}));
if(!response.ok) throw new Error(data.error||(response.status===413?'L’image est trop lourde. Choisissez un fichier plus petit.':'La demande n’a pas abouti. Rechargez la page pour réessayer.'));
return data;
}
function button(text){const node=el('button',text);
node.type='button';
return node;
}
function read(file){return new Promise((resolve,reject)=>{const reader=new FileReader();
reader.onload=()=>resolve(reader.result);
reader.onerror=()=>reject(new Error('Ce fichier ne peut pas être lu.'));
reader.readAsDataURL(file);
});}
function imageTools(input){const box=el('div',undefined,'media-actions');
const preview=el('img');
preview.alt='Aperçu de l’image';
const paint=()=>{preview.hidden=!/^https:\/\//i.test(input.value);
if(!preview.hidden) preview.src=input.value;
else preview.removeAttribute('src');};
paint();
input.addEventListener('change',paint);
const upload=button('Choisir un fichier');
const gen=button('Créer une image');
const file=el('input');
file.type='file';
file.accept='image/png,image/jpeg,image/webp';
file.hidden=true;
const promptBox=el('div',undefined,'media-prompt');
promptBox.hidden=true;
const label=el('label','Décrivez le motif à illustrer');
const prompt=el('input');
prompt.type='text';
prompt.maxLength=1000;
prompt.placeholder='Un sous-verre en triangles cobalt';
label.append(prompt);
const create=button('Générer l’image');
promptBox.append(label,create);
const status=el('small');
status.setAttribute('role','status');
async function action(fn){upload.disabled=gen.disabled=create.disabled=true;
const form=input.closest('form');
const submit=form?.querySelector('[type=submit]');
if(submit) submit.disabled=true;
status.textContent='Préparation de l’image…';
try{const r=await fn();
input.value=r.imageUrl;
paint();
promptBox.hidden=true;
status.textContent='Image prête. Enregistrez pour la conserver.';
}catch(e){status.textContent=e.message;}
finally{upload.disabled=gen.disabled=create.disabled=false;
if(submit) submit.disabled=false;
file.value='';}
}
upload.addEventListener('click',()=>file.click());
file.addEventListener('change',()=>{const f=file.files[0];
if(!f) return;
if(f.size>1800000){status.textContent='Choisissez une image de moins de 1,8 Mo.';return;}
action(async()=>api('api/admin/upload','POST',{data:await read(f)}));
});
gen.addEventListener('click',()=>{promptBox.hidden=!promptBox.hidden;
if(!promptBox.hidden) prompt.focus();
});
create.addEventListener('click',()=>{if(!prompt.value.trim()){status.textContent='Décrivez d’abord l’objet à illustrer.';prompt.focus();return;}
action(()=>api('api/admin/generate-image','POST',{prompt:prompt.value}));
});
box.append(preview,upload,gen,file,promptBox,status);
input.after(box);
}
return {api,el,button,imageTools};
})();