function modules(lang,t,venues) {
  const l = (a,b) => lang==='fr' ? a : b;
  const f = (name,type,label,description,placeholder,extra={}) => ({name,type,label,description,placeholder,...extra});
  const tx = (name,label,help,eg,max=200,type='text') => f(name,type,label,help,eg,{required:true,maxLength:max});
  const image = f('image_url','image',t.image,l('Illustration facultative, format paysage 1500 × 1000 px. Importez un fichier ou collez une adresse HTTPS.','Optional landscape illustration, ideally 1500 × 1000 px. Upload a file or paste an HTTPS address.'),'https://…');
  const select = (name,label,options,optionLabels,description) => f(name,'select',label,description,t.choose,{options,optionLabels,required:true});
  const languages = [['fr','FR'],['en','EN']];
  const titles = languages.map(([code,label])=>tx('title_'+code,t.title+' · '+label,l('Titre du film affiché dans cette langue.','Film title shown in this language.'),code==='fr'?'Les Dormeurs du quai':'Sleepers on the Quay'));
  const synopses = languages.map(([code,label])=>tx('synopsis_'+code,t.synopsis+' · '+label,l('Une phrase sur la fiche du film, dans la langue indiquée.','One sentence on the film sheet, in the indicated language.'),code==='fr'?'À l’aube, le bus attend au terminus.':'At dawn, the bus waits at the terminus.',1600,'textarea'));
  return [{key:'screenings',single:'screening',label:t.screenings,icon:'calendar',hint:t.filmsHint,fields:[...titles,tx('director',t.director,l('Nom crédité sous le titre du film.','Name credited under the film title.'),'Lise Orval'),select('day',t.day,['sat','sun'],{sat:t.sat,sun:t.sun},l('Journée de la projection.','Day of the screening.')),tx('start_time',t.time,l('Heure de début sur 24 heures, au format HH:MM.','Start time in 24-hour HH:MM format.'),'16:30',5),select('genre',t.genre,['fiction','documentary','animation','experimental'],{fiction:t.fiction,documentary:t.documentary,animation:t.animation,experimental:t.experimental},l('Catégorie utilisée par le filtre du programme.','Category used by the schedule filter.')),f('runtime','number',t.runtime,l('Durée du film en minutes.','Film length in minutes.'),'82',{min:1,max:600,step:1,required:true}),select('venue_id',t.room,venues.map(v=>String(v.id)),Object.fromEntries(venues.map(v=>[String(v.id),v.name])),l('Salle qui accueille cette projection. Créez les salles dans leur rubrique.','Venue hosting this screening. Add venues in the Venues section.')),...synopses,image,f('published','boolean',t.published,l('Coché : la fiche et la séance sont visibles. Décoché : elles sont masquées.','Checked: show the sheet and screening. Unchecked: hide both.'),'',{default:true})]},
  {key:'venues',single:'venue',label:t.venues,icon:'map-pin',hint:t.venuesHint,fields:[tx('name',t.name,l('Nom de la salle dans les deux langues.','Venue name in both languages.'),'La Criée'),...languages.map(([code,label])=>tx('note_'+code,t.body+' · '+label,l('Courte description dans la rubrique Les salles.','Short description in the Venues section.'),code==='fr'?'Ancienne halle du quai nord':'Former market hall on the north quay',500,'textarea')),image]},
  {key:'posts',single:'post',label:t.posts,icon:'edit',hint:t.notesHint,fields:[tx('title',t.title,l('Titre de la note dans le carnet interne.','Note title in the internal notebook.'),l('Le tirage du port','The harbour print')),f('content','textarea',t.body,l('Texte de travail réservé à la régie.','Working text for festival staff only.'),l('Choisir une image pour le programme…','Choose a print for the schedule…'),{maxLength:10000}),f('category','text',t.category,l('Rubrique pour retrouver la note.','Category for finding this note.'),l('Rédaction','Editorial'),{maxLength:60}),image,f('published','boolean',l('Note prête','Note ready'),l('Coché : note prête ; décoché : brouillon. Le carnet reste privé.','Checked: ready; unchecked: draft. The notebook stays private.'),'',{default:false})]}];
}
function validate(fields,body,t) {
  const data = {};
  for (const f of fields) {
    const raw = body[f.name] ?? f.default ?? '';
    if (f.type==='boolean') {
      data[f.name] = [true,1,'1','true','on'].includes(raw) ? 1 : 0;
      continue;
    }
    const s = String(raw).trim();
    let bad = (f.required && !s) || s.length>(f.maxLength || 3000);
    if (f.type==='select' && !f.options.includes(s)) bad = true;
    if (f.type==='number' && (!Number.isInteger(Number(s)) || Number(s)<f.min || Number(s)>f.max)) bad = true;
    if (f.name==='start_time' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) bad = true;
    if (f.type==='image' && s && !safeImage(s)) return {error:t.badUrl};
    if (bad) return {error:t.badInput+' '+f.label};
    data[f.name] = f.type==='number' || f.name==='venue_id' ? Number(s) : s;
  }
  return {data};
}
function safeImage(s) {
  try {
    const u = new URL(s);
    return u.protocol==='https:' && !u.username && !u.password;
  } catch { return false; }
}
async function save(db,m,id,body,t) {
  const existing = id ? await db.get('SELECT * FROM '+m.key+' WHERE id=$1',[id]) : {};
  if (!existing) return {status:404,error:t.notFound};
  const clean = validate(m.fields,{...existing,...body},t);
  if (clean.error) return {status:400,error:clean.error};
  const cols = Object.keys(clean.data);
  const params = Object.values(clean.data);
  const slots = cols.map((k,i)=>'$'+(i+1));
  const sql = id ? 'UPDATE '+m.key+' SET '+cols.map((k,i)=>k+'='+slots[i]).join(',')+',updated_at=NOW() WHERE id=$'+(params.length+1)+' RETURNING *' : 'INSERT INTO '+m.key+' ('+cols.join(',')+') VALUES ('+slots.join(',')+') RETURNING *';
  const row = await db.get(sql,id ? params.concat(id) : params);
  return row ? {row} : {status:404,error:t.notFound};
}
module.exports = {modules,save,safeImage};