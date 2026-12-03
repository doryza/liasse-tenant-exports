const copy = {
  club_name: 'Club botanique du Cap Silex', region: 'Québec', hero_title: 'L’herbier', hero_italic: 'de poche', hero_subtitle: 'Six plantes du Québec, de la prairie au sous-bois.', colophon: 'Herbier de poche du Club botanique du Cap Silex · Club fictif du Québec'
};
const words = {
  collection: 'Les planches', search: 'Rechercher une plante', example: 'ex. épilobe', habitat: 'Habitat', all: 'Tous', meadow: 'Prairie', forest: 'Forêt', habitat_prefix: 'Habitat :', none: 'Aucune plante trouvée', no_match: 'Essayez une partie du nom ou changez d’habitat.', reset_six: 'Revoir les six plantes', reset_all: 'Revoir toutes les plantes', waiting: 'Les planches sont en préparation.', waiting_text: 'Les spécimens seront réunis ici dès leur publication.', one: 'plante', many: 'plantes', apply: 'Appliquer les filtres', skip: 'Aller aux planches', notifications: 'Activer les notifications', more: 'Afficher les planches suivantes', no_art: 'Illustration à venir', push_title: 'Des nouvelles de l’herbier', push_body: 'Recevoir les nouvelles du club sur cet appareil.', unavailable: 'L’herbier ne peut pas s’ouvrir pour le moment.', retry: 'Rouvrir l’herbier'
};
const captions = {club_name:'Nom du club',region:'Région',hero_title:'Titre, première ligne',hero_italic:'Titre, ligne en italique',hero_subtitle:'Phrase d’ouverture',colophon:'Colophon',_p_hero_image_url:'Étude de l’épilobe',_p_nav_logo_url:'Emblème du club'};
const labels = {collection:'Titre de la collection',search:'Libellé de recherche',example:'Exemple de recherche',habitat:'Libellé du filtre',all:'Choix sans filtre',meadow:'Choix de prairie',forest:'Choix de forêt',habitat_prefix:'Légende de l’habitat',none:'Titre sans résultat',no_match:'Explication sans résultat',reset_six:'Retour aux six planches',reset_all:'Retour à la collection',waiting:'Titre avant publication',waiting_text:'Message avant publication',one:'Unité au singulier',many:'Unité au pluriel',apply:'Application des filtres',skip:'Lien d’évitement',notifications:'Commande de notifications',more:'Suite de la collection',no_art:'Dessin manquant',push_title:'Titre des notifications',push_body:'Invitation aux notifications',unavailable:'Message d’indisponibilité',retry:'Retour après une erreur'};
function translate(settings) {
  const t = Object.assign({}, words);
  for (const key of Object.keys(words)) {
    if (settings['text_' + key + '_fr']) t[key] = settings['text_' + key + '_fr'];
    if (settings['text_t:' + key + '_fr']) t[key] = settings['text_t:' + key + '_fr'];
  }
  return t;
}
function contactDefaults(config) {
  return {business_name:config.businessName || config.displayName,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress};
}
module.exports = {copy,words,captions,labels,translate,contactDefaults};