function modulesFor(lang) {
  const l = (fr,en) => lang === 'en' ? en : fr;
  const f = (name,type,label,description,placeholder,extra={}) => ({name,type,label:l(...label),description:l(...description),placeholder:l(...placeholder),...extra});
  const image = f('image_url','image',['Image','Image'],['Illustration facultative. Format conseillé : 1200 × 900 px.','Optional illustration. Recommended size: 1200 × 900 px.'],['https://…','https://…']);
  return [{key:'posts',label:l('Fiches d’analyse','Analysis notes'),icon:'edit',singular:'post',fields:[
    f('title','text',['Titre français','French title'],['Titre de la fiche en français.','Heading shown in French.'],['Emplacement','Emplacement'],{required:true,maxLength:160}),
    f('title_en','text',['Titre anglais','English title'],['Titre de la même fiche en anglais.','Heading shown in English.'],['Location','Location'],{required:true,maxLength:160}),
    f('content','textarea',['Texte français','French copy'],['Explication affichée dans le guide français.','Explanation in the French guide.'],['Le courtier compare…','Le courtier compare…'],{required:true,maxLength:4000}),
    f('content_en','textarea',['Texte anglais','English copy'],['Explication affichée dans le guide anglais.','Explanation in the English guide.'],['Your broker compares…','Your broker compares…'],{required:true,maxLength:4000}),
    f('category','select',['Rubrique','Section'],['Les trois premières comparaisons figurent sur l’accueil.','The first three comparison notes appear on the home page.'],['',''],{options:['comparaison','echange'],optionLabels:{comparaison:l('Comparaison','Comparison'),echange:l('Préparer le rappel','Prepare for the call')}}),
    f('position','number',['Ordre','Order'],['Les plus petits nombres apparaissent en premier.','Lower numbers appear first.'],['1','1'],{min:1,max:9999,step:1,default:10}),image,
    f('published','boolean',['Publier','Publish'],['Cochez pour afficher la fiche. Décochez pour la retirer du site.','Check to show the note. Uncheck to hide it from the site.'],['',''],{default:true})
  ]},{key:'callback_requests',label:l('Demandes de rappel','Callback requests'),icon:'phone',singular:'callback_request',fields:[
    f('full_name','text',['Nom complet','Full name'],['Nom de la personne à rappeler.','Name of the person requesting the call.'],['Nom et prénom','First and last name'],{required:true,maxLength:100}),
    f('phone','text',['Téléphone','Phone number'],['Numéro de rappel à 10 chiffres, avec ou sans indicatif 1.','10-digit callback number, optionally beginning with 1.'],['Numéro de rappel','Callback number'],{required:true,maxLength:28}),
    f('address','text',['Adresse','Address'],['Numéro, rue et municipalité de la propriété au Québec.','Street number, street and municipality of the Québec property.'],['Numéro, rue, ville','Number and street, city'],{required:true,maxLength:300}),
    f('language','select',['Langue du rappel','Call language'],['Langue choisie pour la demande.','Language used for the request.'],['',''],{options:['fr','en'],optionLabels:{fr:'Français',en:'English'}}),
    f('address_mode','select',['Saisie de l’adresse','Address entry'],['Indique comment la personne a sélectionné son adresse.','How the homeowner selected the address.'],['',''],{options:['manual','map'],optionLabels:{manual:l('Saisie manuelle','Manual entry'),map:l('Recherche cartographique','Map lookup')}}),
    f('status','select',['Suivi','Follow-up'],['Mettez à jour le suivi après votre appel.','Update the follow-up stage after your call.'],['',''],{options:['new','contacted','closed'],optionLabels:{new:l('À rappeler','To call'),contacted:l('Contact établi','Contacted'),closed:l('Terminé','Closed')}}),
    f('notes','textarea',['Notes privées','Private notes'],['Notes réservées au courtier, jamais affichées publiquement.','Broker-only notes, never displayed publicly.'],['Prochain suivi…','Next follow-up…'],{maxLength:4000}),{...image,description:l('Illustration publique non confidentielle seulement, 1200 × 900 px. Ne téléversez pas de documents personnels.','Non-confidential illustration only, 1200 × 900 px. Do not upload personal documents.')}
  ]}];
}
function validate(module,body,t) {
  const row = {};
  for (const field of module.fields) {
    let v = body[field.name] ?? field.default ?? (field.options ? field.options[0] : '');
    if (field.type === 'boolean') v = [true,1,'1','true','on'].includes(v) ? 1 : 0;
    else if (field.type === 'number') {
      v = Number(v);
      if (!Number.isInteger(v) || v<field.min || v>field.max) throw Object.assign(new Error(t.invalid+' '+field.label),{status:422});
    } else {
      v = String(v).trim();
      if ((field.required && !v) || v.length>(field.maxLength || 2200) || (field.options && !field.options.includes(v)) || (field.type==='image' && v && !/^https:\/\//i.test(v))) throw Object.assign(new Error(t.invalid+' '+field.label),{status:422});
    }
    row[field.name] = v;
  }
  return row;
}
module.exports = {modulesFor,validate};