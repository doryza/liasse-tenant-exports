(() => {
  const filtres = document.getElementById('filtres');
  if (!filtres || !window.fetch || !window.AbortController) return;
  const zone = document.getElementById('accrochage');
  const annonce = document.getElementById('annonce');
  let requete;
  let affiche = new URLSearchParams(location.search).get('collection') || 'toutes';
  let pageAffichee = Number(new URLSearchParams(location.search).get('page')) || 1;
  async function accrocher(collection,page,pousser,placerFocus) {
    if (requete) requete.abort();
    const controle = new AbortController();
    requete = controle;
    const timer = setTimeout(()=>controle.abort(),18000);
    zone.setAttribute('aria-busy','true');
    try {
      const q = new URLSearchParams({collection,page:String(page)});
      const reponse = await fetch('api/galerie?'+q,{signal:controle.signal,headers:{Accept:'application/json'}});
      if (!reponse.ok) throw new Error();
      const donnees = await reponse.json();
      if (controle !== requete) return;
      zone.innerHTML = donnees.html;
      for (const bouton of filtres.querySelectorAll('button')) {
        bouton.setAttribute('aria-pressed',String(bouton.value === donnees.active));
        bouton.querySelector('[data-compte]').textContent = '('+donnees.counts[bouton.value]+')';
      }
      for (const a of document.querySelectorAll('[data-ancre]')) a.setAttribute('href',donnees.path+'#'+a.dataset.ancre);
      affiche = donnees.active;
      pageAffichee = donnees.page;
      if (pousser) {
        const destination = new URL(donnees.path+'#pieces', document.baseURI);
        if (destination.href !== location.href) history.pushState(null,'',destination.href);
      }
      annonce.className = 'lecteur';
      annonce.textContent = donnees.total+' '+(donnees.total>1 ? annonce.dataset.plus : annonce.dataset.un)+'.';
      if (placerFocus) document.getElementById('titre-pieces').focus();
    } catch {
      if (controle !== requete) return;
      annonce.className = 'erreur-galerie';
      annonce.textContent = annonce.dataset.echec;
    } finally {
      clearTimeout(timer);
      if (controle === requete) {
        requete = undefined;
        zone.removeAttribute('aria-busy');
      }
    }
  }
  filtres.addEventListener('submit',e=>{
    if (!e.submitter) return;
    e.preventDefault();
    accrocher(e.submitter.value,1,true,false);
  });
  zone.addEventListener('click',e=>{
    const lien = e.target.closest('a[data-page]');
    if (!lien || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button!==0) return;
    e.preventDefault();
    accrocher(affiche,Number(lien.dataset.page),true,true);
  });
  window.addEventListener('popstate',()=>{
    const precedente = requete;
    requete = undefined;
    if (precedente) precedente.abort();
    const q = new URLSearchParams(location.search);
    const choix = q.get('collection') || 'toutes';
    const page = Number(q.get('page')) || 1;
    if (choix!==affiche || page!==pageAffichee) accrocher(choix,page,false,false);
    else zone.removeAttribute('aria-busy');
  });
})();