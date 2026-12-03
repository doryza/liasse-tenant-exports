function field(name,label,type,description,placeholder,extra) {
  return Object.assign({name,label,type,description,placeholder},extra || {});
}
const image = field('image_url','Illustration','image','Utilisez un dessin isolé sur papier clair, de préférence de 1040 × 920 px. Laissez la base de la tige au centre.','Adresse HTTPS du dessin');
const modules = [
  {key:'plants',recordKey:'plant',label:'Planches',singular:'planche',icon:'leaf',titleField:'name',fields:[
    field('name','Nom commun','text','Nom affiché sur la face de la planche et utilisé pour la recherche.','Épilobe à feuilles étroites',{required:true,maxLength:160}),
    field('habitat','Habitat','select','Classe la planche dans l’un des deux habitats de l’herbier.','Prairie',{required:true,options:['Prairie','Forêt']}),
    field('scientific_name','Nom scientifique','text','Nom latin en italique dans la fiche ouverte.','Chamaenerion angustifolium',{required:true,maxLength:200}),
    field('observation','Observation','textarea','Décrivez un caractère visible du spécimen. Cette phrase apparaît sous le nom latin.','Les fleurs roses s’ouvrent de bas en haut le long de la grappe.',{required:true,maxLength:3000}),
    image,field('published','Visible dans l’herbier','boolean','Cochez pour montrer la planche. Décochez pour la conserver en réserve, sans modifier son numéro.','',{default:true})
  ]},
  {key:'posts',recordKey:'post',label:'Notes du club',singular:'note',icon:'edit',titleField:'title',fields:[
    field('title','Titre','text','Un titre bref pour retrouver cette note dans le cabinet.','Suivre la grappe',{required:true,maxLength:200}),
    field('content','Texte','textarea','Consignez ici vos notes de rédaction. Ce carnet ne figure pas dans l’herbier public.','Regarder les boutons au sommet de la grappe.',{maxLength:20000}),
    field('category','Rubrique','text','Regroupez les notes par sujet.','Lecture de planche',{maxLength:80}),
    field('image_url','Étude illustrée','image','Dessin associé à la note. Un format de 1000 × 750 px convient.','Adresse HTTPS de l’étude'),
    field('published','Note prête','boolean','Cochez pour marquer la rédaction terminée. Les notes restent réservées au club dans les deux cas.','',{default:false})
  ]}
];
function problem(message,status=400) {
  const error = new Error(message);
  error.status = status;
  return error;
}
function validImage(value) {
  if (!value || /^public\/art\/[a-z0-9-]+\.svg$/.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}
function validate(mod,body) {
  const source = body && typeof body === 'object' ? body : {};
  return mod.fields.map(f => {
    const raw = source[f.name];
    if (f.type === 'boolean') {
      if (raw === undefined) return f.default ? 1 : 0;
      if (![0,1,true,false,'0','1','true','false'].includes(raw)) throw problem('Vérifiez le choix « '+f.label+' ».');
      return [1,true,'1','true'].includes(raw) ? 1 : 0;
    }
    if (raw != null && typeof raw !== 'string') throw problem('Vérifiez le champ « '+f.label+' ».');
    const value = (raw || '').trim();
    if (f.required && !value) throw problem('Remplissez le champ « '+f.label+' ».');
    if (value.length > (f.maxLength || 2400)) throw problem('Raccourcissez le champ « '+f.label+' ».');
    if (f.options && !f.options.includes(value)) throw problem('Choisissez un habitat dans la liste.');
    if (f.type === 'image' && !validImage(value)) throw problem('Utilisez une adresse HTTPS ou un dessin de cet herbier.');
    return value;
  });
}
function recordId(value) {
  if (!/^\d{1,10}$/.test(String(value)) || Number(value)<1 || Number(value)>2147483647) throw problem('Numéro de fiche non valide.');
  return Number(value);
}
module.exports = {modules,problem,validate,validImage,recordId};