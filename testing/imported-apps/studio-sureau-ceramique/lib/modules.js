function champ(name,label,type,description,placeholder,options={}) {
  return {name,label,type,description,placeholder,...options};
}
const image = champ('image_url','Photographie','image','Choisissez une photo horizontale de 1600 × 1200 px. Le témoin de matière est découpé dans cette même image.','Adresse HTTPS de la photographie');
const modules = [
  {key:'pieces',label:'Pièces',singular:'piece',itemLabel:'pièce',icon:'image',fields:[
    champ('nom','Nom de la pièce','text','Le titre du cartel, sous la photographie.','Vase Estran',{required:true,maxLength:140}),
    champ('collection','Collection','select','La collection détermine dans quel filtre apparaît la pièce.','Batture',{required:true,options:['Batture','Sillons'],default:'Batture'}),
    champ('technique','Technique','textarea','Décrivez la terre, le façonnage et la finition en une phrase.','Grès tourné, émail satiné à mi-hauteur.',{required:true,maxLength:600}),
    image,champ('description_image','Description de la photo','textarea','Décrivez la forme et la surface pour les personnes qui ne voient pas la photo.','Vase à col court et pied de grès nu.',{maxLength:600}),
    champ('ordre','Ordre d’accrochage','number','Les plus petits nombres apparaissent en premier. À rang égal, la première pièce ajoutée précède les autres.','7',{min:1,max:9999,step:1,default:7,required:true}),
    champ('temoin_x','Centre horizontal du témoin (%)','number','Déplacez le prélèvement de gauche à droite dans la photographie.','50',{min:10,max:90,step:1,default:50,required:true}),
    champ('temoin_y','Centre vertical du témoin (%)','number','Déplacez le prélèvement de haut en bas pour isoler une incision ou un arrêt d’émail.','65',{min:12,max:88,step:1,default:65,required:true}),
    champ('published','Accrocher dans la galerie','boolean','Coché : visible dans le portfolio. Décoché : la pièce reste en réserve.','',{default:true})]},
  {key:'posts',label:'Carnet privé',singular:'post',itemLabel:'note',icon:'edit',fields:[
    champ('title','Titre','text','Le titre permet de retrouver la note dans le carnet de l’atelier.','La trace de la cuillère',{required:true,maxLength:200}),
    champ('content','Texte de la note','textarea','Conservez ici vos observations. Le carnet n’est pas affiché dans le portfolio.','Sur la terre encore souple…',{maxLength:15000}),
    champ('category','Sujet','text','Un mot pour classer vos observations.','Façonnage',{maxLength:80}),
    {...image,description:'Photo de travail conservée avec la note, idéalement 1200 × 900 px.'},
    champ('published','Note terminée','boolean','Coché : note terminée. Décoché : brouillon. Dans les deux cas, la note reste privée.','',{default:false})]}
];
function invalide(message,status=400) {
  const e = new Error(message);
  e.status = status;
  return e;
}
function verifierImage(value) {
  if (!value) return '';
  let url;
  try { url = new URL(value); } catch { throw invalide('Indiquez une adresse de photographie HTTPS valide.'); }
  if (url.protocol !== 'https:' || url.username || url.password || value.length>3000) throw invalide('La photographie doit utiliser une adresse HTTPS sans identifiants.');
  return value;
}
function valeurs(module,body,previous={}) {
  return module.fields.map(f=>{
    const raw = body[f.name] ?? previous[f.name] ?? f.default ?? '';
    if (f.type === 'boolean') {
      if (![true,false,1,0,'1','0','true','false'].includes(raw)) throw invalide('Choisissez un état valide pour « '+f.label+' ».');
      return [true,1,'1','true'].includes(raw) ? 1 : 0;
    }
    if (typeof raw !== 'string' && typeof raw !== 'number') throw invalide('Vérifiez le champ « '+f.label+' ».');
    const v = String(raw).trim();
    if (f.required && !v) throw invalide('Renseignez le champ « '+f.label+' ».');
    if (f.type === 'number') {
      const n = Number(v);
      if (!Number.isInteger(n) || n<f.min || n>f.max) throw invalide('« '+f.label+' » : entrez un entier de '+f.min+' à '+f.max+'.');
      return n;
    }
    if (f.type === 'select' && !f.options.includes(v)) throw invalide('Choisissez une collection dans la liste.');
    if (v.length>(f.maxLength || 3000)) throw invalide('Raccourcissez le champ « '+f.label+' ».');
    return f.type === 'image' ? verifierImage(v) : v;
  });
}
async function liste(db,m) {
  return await db.all('SELECT * FROM '+m.key+' ORDER BY '+(m.key === 'pieces' ? 'ordre ASC,id ASC' : 'updated_at DESC,id DESC'));
}
async function enregistrer(db,m,body,id) {
  const cols = m.fields.map(f=>f.name);
  let previous = {};
  if (id) {
    previous = await db.get('SELECT * FROM '+m.key+' WHERE id=$1',[id]);
    if (!previous) throw invalide('Cet élément n’existe plus. Actualisez la liste.',404);
  }
  const vals = valeurs(m,body,previous);
  const params = cols.map((_,i)=>'$'+(i+1));
  const sql = id ? 'UPDATE '+m.key+' SET '+cols.map((c,i)=>c+'='+params[i]).join(',')+',updated_at=NOW() WHERE id=$'+(cols.length+1)+' RETURNING *' : 'INSERT INTO '+m.key+' ('+cols.join(',')+') VALUES ('+params.join(',')+') RETURNING *';
  const row = await db.get(sql,id ? [...vals,id] : vals);
  if (!row) throw invalide('Cet élément n’existe plus. Actualisez la liste.',404);
  return row;
}
module.exports = {modules,liste,enregistrer,invalide,verifierImage};