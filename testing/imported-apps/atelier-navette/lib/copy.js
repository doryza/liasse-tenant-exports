const defaults={business_name:'Atelier Navette',tagline:'Atelier de tissage',hero_title:'Deux places',hero_finish:'sur le métier.',hero_subtitle:'Trois prochains ateliers pour apprendre à croiser les fils, deux personnes à la fois.',calendar_title:'Les prochains ateliers',calendar_note:'Un pseudonyme suffit. Votre référence s’affiche à la fin de la réservation.'};
const labels={business_name:'Nom de l’atelier',tagline:'Domaine de l’atelier',hero_title:'Titre, première ligne',hero_finish:'Titre, seconde ligne',hero_subtitle:'Présentation',calendar_title:'Titre du calendrier',calendar_note:'Note de réservation',contact_email:'Courriel public',contact_phone:'Téléphone public',business_address:'Adresse publique',_p_hero_image_url:'Fond de la planche',_p_nav_logo_url:'Marque de l’atelier'};
const words={nav:'Les ateliers',staff:'Accès du personnel',register:'Registre de l’atelier',logout:'Se déconnecter',skip:'Aller au contenu',see:'Voir les trois ateliers',see_other:'Voir les ateliers',plate:'Planche 1',two:'2 places libres',one:'1 place libre',full:'Complet',book:'Réserver',join:'Rejoindre la liste d’attente',back:'Retour aux ateliers',none:'Le métier est au repos. Les prochaines séances paraîtront ici.',empty_plate:'La prochaine planche accompagnera la prochaine séance.',paris:'Heure de Paris',push:'Notifications de l’atelier',pseudo:'Votre pseudonyme',hint:'Votre pseudonyme figurera sur votre reçu et dans le registre privé du personnel.',example:'Par exemple : Fil de lune',confirm:'Confirmer ma réservation',wait:'M’inscrire sur la liste d’attente',order:'Si une place se libère, elle revient à la première personne en attente.',personal:'Votre reçu personnel',yes:'Votre place est confirmée',queued:'Vous êtes sur la liste d’attente',reference:'Votre référence',keep:'Gardez cette référence : aucun message ne sera envoyé.',copy:'Copier la référence',copied:'Référence copiée.',manual:'Sélectionnez la référence pour la copier.',access_intro:'Le registre est réservé au personnel autorisé. Utilisez votre accès sécurisé pour consulter les listes et gérer les annulations.',open_access:'Ouvrir l’accès sécurisé',not_found:'Cette séance n’est plus proposée.',other_dates:'Retrouvez les séances ouvertes dans le calendrier.',incident:'La page n’a pas pu être chargée.',retry:'Réessayez dans un instant. Si vous venez de réserver, renvoyez le même formulaire pour retrouver votre reçu sans créer de doublon.',sample:'Échantillon de la séance',capacity:'Deux places par séance',select_session:'Choisir une séance',open_session:'Ouvrir le registre',empty_reg:'Aucune séance inscrite. Ajoutez-en une dans la gestion des ateliers.',manage:'Gestion des ateliers',cancel:'Annuler',review:'Vérifier l’annulation',confirm_cancel:'Annuler cette réservation',keep_booking:'Garder la réservation',rank:'Rang',alias:'Pseudonyme',ref:'Référence',operation:'Action',confirmed_list:'Places confirmées',waiting_list:'Liste d’attente · par ordre d’arrivée',empty_wait:'Personne en attente',empty_seats:'Aucune place réservée',private:'Personnel uniquement',no_change:'Le registre a changé. Relisez les deux listes avant de confirmer une annulation.',saved_title:'Réservation',home:'Accueil',access:'Accès sécurisé',no_account:'Ni compte, ni paiement.',refresh:'Actualiser le registre',time_label:'Horaire',wait_note:'L’inscription en attente ne réserve pas encore de place.'};
function translate(settings){
  const result={...words};
  for(const [key,value] of Object.entries(settings)){
    if(key.startsWith('text_')&&key.endsWith('_fr')){
      const name=key.slice(5,-3).replace(/^t:/,'');
      if(Object.hasOwn(result,name)) result[name]=value;
    }
  }
  return result;
}
function datePart(day,options){
  return new Intl.DateTimeFormat('fr-FR',{timeZone:'UTC',...options}).format(new Date(String(day).slice(0,10)+'T12:00:00Z'));
}
function hours(s){
  const clock=v=>{const [h,m]=String(v).split(':');return Number(h)+' h'+(m==='00'?'':' '+m);};
  return clock(s.start_time)+' – '+clock(s.end_time);
}
function freeKey(n){return n===0?'full':n===1?'one':'two';}
module.exports={defaults,labels,translate,datePart,hours,freeKey};