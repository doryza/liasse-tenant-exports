for (const form of document.querySelectorAll('.reglage')) {
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const bouton = form.querySelector('button[type=submit]');
    if (bouton.disabled) return;
    const etat = form.querySelector('[data-retour]');
    const champ = form.elements.namedItem('value');
    const envoi = {key:form.dataset.cle,value:champ.value};
    bouton.disabled = true;
    etat.textContent = 'Enregistrement en cours…';
    try {
      const r = await fetch('api/admin/settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(envoi)});
      const data = await r.json().catch(()=>({}));
      if (!r.ok || data?.key!==envoi.key || data?.value!==envoi.value.trim()) {
        throw new Error(data?.error || 'Enregistrement non confirmé. Vérifiez le réglage avant de réessayer.');
      }
      const inchange = champ.value===envoi.value;
      if (inchange) champ.value = data.value;
      etat.textContent = inchange ? 'Changement enregistré.' : 'Valeur précédente enregistrée. La modification en cours reste à enregistrer.';
      const photo = form.querySelector('.photo-reglage');
      if (photo) {
        photo.hidden = !data.value;
        if (data.value) photo.src = data.value;
        else photo.removeAttribute('src');
      }
    } catch (err) { etat.textContent = err instanceof TypeError ? 'Connexion interrompue. Vérifiez la connexion avant de réessayer.' : err.message; }
    finally { bouton.disabled=false; }
  });
}