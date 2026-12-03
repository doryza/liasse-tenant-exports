const {refPattern,editable} = require('./catalogue');
const image = {name:'image_url',label:'Image',type:'image',description:'Original sans lettrage, au format 900 × 1200 px pour une couverture. Importez une image ou collez son adresse HTTPS.',placeholder:'Adresse HTTPS de l’image'};
const title = {name:'title',label:'Titre',type:'text',required:true,maxLength:200,description:'Nom actuel de la fiche. Le modifier ne change ni la référence ni le texte imprimé.',placeholder:'Passages'};
const modules = [{key:'zines',label:'Zines',singular:'zine',icon:'book',fields:[{name:'reference',label:'Référence permanente',type:'text',required:true,maxLength:12,immutable:true,description:'Adresse définitive : mpt- suivi de 2 à 8 chiffres. Non modifiable après création.',placeholder:'mpt-05'},title,{name:'imprint',label:'Titre imprimé sur la couverture',type:'text',required:true,immutable:true,maxLength:200,description:'Inscription de l’original. Elle est conservée même si le titre du catalogue change.',placeholder:'Passages'},{name:'notice',label:'Notice',type:'textarea',maxLength:3000,description:'Quelques phrases sur le motif, le papier ou les encres, visibles sur la fiche publique.',placeholder:'Un escalier monte à travers la feuille.'},{name:'stock',label:'Stock en exemplaires',type:'number',required:true,min:0,max:2147483647,step:1,default:0,description:'Quantité exacte. À zéro, le zine reste visible avec la mention « Épuisé ».',placeholder:'12'},image,{name:'archived',label:'Fiche archivée',type:'boolean',default:false,description:'Coché : retirer la fiche du catalogue et de la recherche. Décoché : la rendre publique à son adresse permanente.'}]},{key:'posts',label:'Notes d’atelier',singular:'post',icon:'edit',fields:[{...title,description:'Titre de la note conservée dans le carnet interne.',placeholder:'Le papier en réserve'},{name:'content',label:'Texte de la note',type:'textarea',maxLength:12000,description:'Texte de travail du personnel. Le carnet n’est pas un journal public.',placeholder:'La première épreuve laisse apparaître…'},{...image,description:'Image de travail de la note. Format conseillé : 1200 × 900 px.'},{name:'category',label:'Rubrique',type:'text',maxLength:80,description:'Sujet de classement dans le carnet interne.',placeholder:'Essais d’encrage'},{name:'published',label:'Note finalisée',type:'boolean',default:false,description:'Coché : note finalisée. Décoché : brouillon. Les deux restent dans le carnet interne.'}]}];
const settingsFields = [{name:'personnel_ids',label:'Comptes du personnel',type:'textarea',description:'Identifiants de comptes autorisés, séparés par une virgule. Chaque personne retrouve le sien sur la page Accès du personnel après identification. Un compte retiré perd immédiatement l’accès au registre.',placeholder:'18, 27'}];
function clean(mod,body,old) {
  const result = {};
  for (const f of mod.fields) {
    const raw = f.immutable && old ? old[f.name] : body[f.name] ?? (old ? old[f.name] : f.default);
    let value = typeof raw === 'string' ? raw.trim() : raw;
    if (f.type==='boolean') value = [true,1,'1','true','on'].includes(value);
    else if (f.type!=='number') value = value == null ? '' : String(value);
    if (f.required && (value==null || value==='')) throw new Error('Renseignez le champ « '+f.label+' ».');
    if (f.maxLength && value.length>f.maxLength) throw new Error('Le champ « '+f.label+' » dépasse '+f.maxLength+' caractères.');
    if (f.type==='image' && value && (!/^https:\/\//i.test(value) || value.length>3000)) throw new Error('Utilisez une adresse HTTPS pour l’image.');
    result[f.name] = value;
  }
  if (mod.key==='zines') {
    if (!refPattern.test(result.reference)) throw new Error('Utilisez une référence comme mpt-05.');
    const checked = editable(result);
    if (checked.errors.stock) throw new Error('Le stock doit être un entier compris entre 0 et 2 147 483 647.');
    result.stock = checked.stock;
  } else result.published = result.published ? 1 : 0;
  return result;
}
async function save(db,mod,body,old) {
  const values = clean(mod,body,old);
  const cols = Object.keys(values);
  const args = Object.values(values);
  if (!old) return await db.get('INSERT INTO '+mod.key+' ('+cols.join(',')+') VALUES ('+cols.map((v,i)=>'$'+(i+1)).join(',')+') RETURNING *',args);
  args.push(old.id);
  let sql = 'UPDATE '+mod.key+' SET '+cols.map((c,i)=>c+'=$'+(i+1)).join(',')+',updated_at=NOW()';
  if (mod.key==='zines') sql += ',revision=revision+1';
  sql += ' WHERE id=$'+args.length;
  if (mod.key==='zines') {
    args.push(body.revision ?? old.revision);
    sql += ' AND revision=$'+args.length;
  }
  return await db.get(sql+' RETURNING *',args);
}
module.exports = {modules,settingsFields,save};