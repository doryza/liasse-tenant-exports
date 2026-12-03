const textes = {
  nom_studio:'Studio Sureau',tagline:'Céramique · Charlevoix, Québec',hero_title:'Le grain',hero_italique:'et la forme.',hero_subtitle:'Six pièces de grès, deux collections, un atelier dans Charlevoix.',hero_cartel:'Vase Estran — Batture',hero_detail:'Détail de l’arrêt d’émail.',hero_alt:'Vase trapu à col court, émail gris de brume et pied de grès nu, sur une table de plâtre.',collection_batture:'Batture',collection_sillons:'Sillons',about_text:'Je m’appelle Maude Lavoie. Dans mon atelier de Charlevoix, je tourne les formes de Batture en laissant une bande de terre nue sous l’émail. Pour Sillons, je travaille un grès roux : j’y taille les lignes quand la paroi est encore assez tendre pour céder sous l’outil.',atelier_alt:'Les mains de Maude ébarbent le pied d’un bol retourné sur le tour.',footer_title:'Studio Sureau · Charlevoix, Québec',footer_note:'Portfolio de démonstration. L’atelier, la potière et les pièces sont fictifs.',hero_temoin_x:'53',hero_temoin_y:'65'
};
const T = {nav_pieces:'Les pièces',nav_atelier:'L’atelier',voir:'Voir les pièces',pieces:'Les pièces',toutes:'Toutes les pièces',atelier:'L’atelier',haut:'Retour en haut',notifications:'Recevoir les nouvelles de l’atelier',saut:'Aller aux pièces',vide:'Aucune pièce n’est accrochée pour le moment. La présentation de l’atelier se trouve juste en dessous.',vide_collection:'Aucune pièce de cette collection n’est accrochée. Choisissez « Toutes les pièces » pour retrouver la galerie.',sans_photo:'Photographie à venir',precedent:'Page précédente',suivant:'Page suivante',page:'Page',sur:'sur',une_piece:'pièce affichée',des_pieces:'pièces affichées',erreur_filtre:'La galerie n’a pas pu se mettre à jour. Sélectionnez le filtre de nouveau.',avis_titre:'Des nouvelles de l’atelier',avis_texte:'Souhaitez-vous être prévenu lorsqu’une pièce rejoint la galerie?'};
const noms = {nom_studio:'Nom dans l’en-tête',tagline:'Lieu et discipline',hero_title:'Première ligne du titre',hero_italique:'Seconde ligne du titre, en italique',hero_subtitle:'Phrase d’ouverture',hero_cartel:'Nom et collection sous la grande photo',hero_detail:'Légende du témoin de matière',hero_alt:'Description de la photo d’ouverture',collection_batture:'Nom de la collection Batture',collection_sillons:'Nom de la collection Sillons',about_text:'Présentation de la potière',atelier_alt:'Description de la photo de l’atelier',footer_title:'Signature en pied de page',footer_note:'Mention de démonstration',hero_temoin_x:'Centre horizontal du témoin d’ouverture (%)',hero_temoin_y:'Centre vertical du témoin d’ouverture (%)',_p_hero_image_url:'Photographie d’ouverture',_p_atelier_image_url:'Photographie de l’atelier',business_name:'Nom de l’entreprise',contact_email:'Courriel professionnel',contact_phone:'Téléphone professionnel',business_address:'Adresse professionnelle'};
function traduire(settings) {
  const t = Object.assign({},T);
  for (const [key,value] of Object.entries(settings)) {
    if (key.startsWith('text_') && key.endsWith('_fr')) t[key.slice(5,-3).replace(/^t:/,'')] = value;
  }
  return t;
}
async function infosEntreprise(db,config) {
  const valeurs = {business_name:config.businessName || config.displayName || 'Studio Sureau',contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress};
  for (const [key,value] of Object.entries(valeurs)) {
    if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
}
async function lire(db) {
  const rows = await db.all('SELECT key,value FROM admin_settings');
  return Object.fromEntries(rows.map(r=>[r.key,r.value]));
}
module.exports = {textes,T,noms,traduire,lire,infosEntreprise};