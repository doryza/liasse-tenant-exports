(() => {
  async function reduire(fichier) {
    if (!['image/jpeg','image/png','image/webp'].includes(fichier.type) || fichier.size>16*1024*1024) throw new Error('Choisissez une image JPEG, PNG ou WebP de moins de 16 Mo.');
    const source = URL.createObjectURL(fichier);
    try {
      const image = new Image();
      image.src = source;
      try { await image.decode(); } catch { throw new Error('Cette image ne peut pas être lue. Essayez une autre photographie.'); }
      const facteur = Math.min(1,1800/Math.max(image.width,image.height));
      const toile = document.createElement('canvas');
      toile.width = Math.max(1,Math.round(image.width*facteur));
      toile.height = Math.max(1,Math.round(image.height*facteur));
      const ctx = toile.getContext('2d');
      ctx.fillStyle = '#F6F3EC';
      ctx.fillRect(0,0,toile.width,toile.height);
      ctx.drawImage(image,0,0,toile.width,toile.height);
      const data = toile.toDataURL('image/jpeg',.84);
      if (data.length>3000000) throw new Error('L’image est trop lourde. Réduisez ses dimensions et réessayez.');
      return data;
    } finally { URL.revokeObjectURL(source); }
  }
  for (const zone of document.querySelectorAll('[data-photo]')) {
    const input = zone.querySelector('input[type=url]');
    const fichier = zone.querySelector('[data-fichier]');
    const generer = zone.querySelector('[data-generer]');
    const etat = zone.querySelector('[data-etat-photo]');
    async function changer(mode,source) {
      if (zone.getAttribute('aria-busy')==='true') return;
      zone.setAttribute('aria-busy','true');
      fichier.disabled = generer.disabled = true;
      const sauvegarde = zone.closest('form').querySelector('button[type=submit]');
      sauvegarde.disabled = true;
      etat.textContent = mode==='upload-image'?'Importation en cours…':'Génération de la photographie…';
      try {
        const body = mode==='upload-image' ? {data:await reduire(source)} : {prompt:source,aspectRatio:'4:3'};
        const r = await fetch('api/admin/'+mode,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
        const data = await r.json().catch(()=>({}));
        if (!r.ok || !data.imageUrl) throw new Error(data.error || 'La photographie n’a pas été reçue. Réessayez avec un fichier plus petit.');
        input.value = data.imageUrl;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        etat.textContent = 'Photo prête. Enregistrez pour conserver le changement.';
      } catch (e) { etat.textContent = e instanceof TypeError ? 'Connexion interrompue. Réessayez lorsque la connexion est rétablie.' : e.message; }
      finally {
        zone.removeAttribute('aria-busy');
        fichier.disabled = generer.disabled = sauvegarde.disabled = false;
        fichier.value = '';
      }
    }
    fichier.addEventListener('change',()=>{if (fichier.files[0]) changer('upload-image',fichier.files[0]);});
    generer.addEventListener('click',()=>{
      const texte = window.prompt('Décrivez la photographie fictive à générer. La confirmation utilise le service de génération d’images de l’atelier.');
      if (texte && texte.trim()) changer('generate-image',texte.trim());
    });
  }
})();