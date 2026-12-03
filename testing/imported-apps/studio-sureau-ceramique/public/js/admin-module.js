(() => {
  const {mod,items,familles} = JSON.parse(document.getElementById('donnees-module').textContent);
  const el = id=>document.getElementById(id);
  const dialogue = el('editeur');
  const fiche = el('fiche');
  const titre = r=>r.nom || r.title;
  const url = 'api/admin/'+mod.key;
  const normaliser = s=>String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr');
  let modification = null;
  let page = 1;
  let sauvegarde = false;
  let lignes = items;
  function cellule(tr,texte) {
    const td = document.createElement('td');
    td.textContent = texte;
    tr.append(td);
    return td;
  }
  function bouton(td,label,cle,id) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.className = 'commande';
    b.dataset[cle] = id;
    td.append(b);
  }
  function afficher() {
    const q = normaliser(el('recherche').value.trim());
    const filtres = lignes.filter(r=>normaliser([titre(r),familles[r.collection],r.technique,r.content,r.category].join(' ')).includes(q));
    const tri = el('tri').value;
    if (tri!=='initial') filtres.sort((a,b)=>titre(a).localeCompare(titre(b),'fr')*(tri==='inverse'?-1:1));
    const pages = Math.max(1,Math.ceil(filtres.length/10));
    page = Math.max(1,Math.min(page,pages));
    const body = el('lignes');
    body.replaceChildren();
    for (const r of filtres.slice((page-1)*10,page*10)) {
      const tr = document.createElement('tr');
      cellule(tr,titre(r));
      cellule(tr,familles[r.collection] || r.category || '—');
      cellule(tr,mod.key==='pieces' ? (Number(r.published)?'Accrochée':'En réserve') : (Number(r.published)?'Terminée':'Brouillon'));
      const actions = cellule(tr,'');
      bouton(actions,'Modifier','editer',r.id);
      bouton(actions,'Supprimer','effacer',r.id);
      body.append(tr);
    }
    if (!filtres.length) {
      const tr = document.createElement('tr');
      cellule(tr,q?'Aucun résultat. Essayez un autre mot ou effacez la recherche.':'Ajoutez une première '+mod.itemLabel+' pour commencer.').colSpan = 4;
      body.append(tr);
    }
    el('precedente').disabled = page===1;
    el('suivante').disabled = page===pages;
    el('page-info').textContent = 'Page '+page+' sur '+pages;
    el('page-info').parentElement.hidden = pages===1;
  }
  function temoin() {
    if (!el('apercu')) return;
    const photo = fiche.elements.image_url.value.trim();
    const visible = /^https:\/\//i.test(photo);
    el('apercu').hidden = !visible;
    if (!visible) return;
    const img = el('image-temoin');
    if (img.getAttribute('src')!==photo) img.src = photo;
    img.parentElement.style.setProperty('--cx','-'+(Number(fiche.elements.temoin_x.value)||50)+'%');
    img.parentElement.style.setProperty('--cy','-'+(Number(fiche.elements.temoin_y.value)||65)+'%');
  }
  function ouvrir(r) {
    modification = r ? r.id : null;
    fiche.reset();
    for (const f of mod.fields) {
      const v = r ? r[f.name] : f.default;
      const input = fiche.elements[f.name];
      if (f.type==='boolean') input.checked = v===true || Number(v)===1;
      else input.value = v ?? '';
    }
    fiche.querySelector('[data-etat-photo]').textContent = '';
    el('avis-fiche').textContent = '';
    el('titre-editeur').textContent = (r?'Modifier la ':'Ajouter une ')+mod.itemLabel;
    temoin();
    dialogue.showModal();
  }
  async function appel(endpoint,options={}) {
    const r = await fetch(endpoint,{credentials:'same-origin',...options});
    const data = await r.json().catch(()=>({}));
    if (!r.ok) throw new Error(data.error || 'L’action a échoué. Actualisez la page avant de réessayer.');
    return data;
  }
  function reclasser() {
    lignes.sort((a,b)=>mod.key==='pieces' ? Number(a.ordre)-Number(b.ordre) || a.id-b.id : new Date(b.updated_at)-new Date(a.updated_at) || b.id-a.id);
  }
  el('nouveau').addEventListener('click',()=>ouvrir(null));
  el('fermer').addEventListener('click',()=>{if (!sauvegarde && !fiche.querySelector('[aria-busy=true]')) dialogue.close();});
  dialogue.addEventListener('cancel',e=>{if (sauvegarde || fiche.querySelector('[aria-busy=true]')) e.preventDefault();});
  fiche.addEventListener('input',temoin);
  el('recherche').addEventListener('input',()=>{page=1;afficher();});
  el('tri').addEventListener('change',()=>{page=1;afficher();});
  el('precedente').addEventListener('click',()=>{page--;afficher();});
  el('suivante').addEventListener('click',()=>{page++;afficher();});
  el('lignes').addEventListener('click',async e=>{
    const b = e.target.closest('button');
    if (!b) return;
    const r = lignes.find(x=>String(x.id)===(b.dataset.editer || b.dataset.effacer));
    if (!r) return;
    if (b.dataset.editer) return ouvrir(r);
    if (!window.confirm('Supprimer « '+titre(r)+' » ? Cette action est définitive.')) return;
    b.disabled = true;
    try {
      const resultat = await appel(url+'/'+r.id,{method:'DELETE'});
      if (resultat?.success!==true || String(resultat.id)!==String(r.id)) {
        throw new Error('Suppression non confirmée. Actualisez la liste pour vérifier la fiche.');
      }
      lignes = lignes.filter(x=>x.id!==r.id);
      afficher();
      el('avis-liste').textContent = '« '+titre(r)+' » a été supprimée.';
      el('nouveau').focus();
    } catch (err) { el('avis-liste').textContent = err instanceof TypeError ? 'Connexion interrompue. Vérifiez votre connexion et réessayez.' : err.message; }
    finally { b.disabled=false; }
  });
  fiche.addEventListener('submit',async e=>{
    e.preventDefault();
    if (sauvegarde || fiche.querySelector('[aria-busy=true]')) return;
    sauvegarde = true;
    el('sauver').disabled = true;
    el('avis-fiche').textContent = 'Enregistrement en cours…';
    const body = Object.fromEntries(mod.fields.map(f=>[f.name,f.type==='boolean' ? fiche.elements[f.name].checked : fiche.elements[f.name].value]));
    try {
      const data = await appel(modification ? url+'/'+modification : url,{method:modification?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      const r = data[mod.singular];
      lignes = [...lignes.filter(x=>x.id!==r.id),r];
      reclasser();
      afficher();
      dialogue.close();
      el('avis-liste').textContent = '« '+titre(r)+' » a été enregistrée.';
    } catch (err) { el('avis-fiche').textContent = err instanceof TypeError ? 'Connexion interrompue. Vos changements sont encore dans le formulaire.' : err.message; }
    finally { sauvegarde=false;el('sauver').disabled=false; }
  });
  afficher();
  const selection = new URLSearchParams(location.search).get('modifier');
  const correspondance = lignes.find(r=>String(r.id)===selection);
  if (correspondance) ouvrir(correspondance);
})();