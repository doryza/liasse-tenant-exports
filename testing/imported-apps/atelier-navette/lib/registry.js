const columns="id,title,description,to_char(day,'YYYY-MM-DD') AS day,to_char(start_time,'HH24:MI') AS start_time,to_char(end_time,'HH24:MI') AS end_time,image_url,published,created_at,updated_at";
const upcoming="SELECT id FROM workshops WHERE published=1 AND ((day+start_time) AT TIME ZONE 'Europe/Paris')>NOW() ORDER BY day,start_time,id LIMIT 3";
function refusal(message,status=400){const e=new Error(message);e.status=status;return e;}
function cleanId(x){const n=Number(x);return Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:0;}
async function calendar(db){return await db.all(`SELECT ${columns},2-jsonb_array_length(confirmed) AS free FROM workshops WHERE id IN (${upcoming}) ORDER BY day,start_time,id`);}
async function session(db,id,open=false,privateView=false){
  const extra=privateView?',confirmed,waiting,withdrawn,revision':'';
  return await db.get(`SELECT ${columns},2-jsonb_array_length(confirmed) AS free${extra} FROM workshops WHERE id=$1${open?' AND id IN ('+upcoming+')':''}`,[cleanId(id)]);
}
function stamp(s){return [s.title,s.day,s.start_time,s.end_time].join('|');}
function alias(value){
  if(typeof value!=='string') throw refusal('Indiquez un pseudonyme de 1 à 40 caractères.');
  const name=value.trim().normalize('NFC');
  if(!name||name.length>40||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name)) throw refusal('Indiquez un pseudonyme de 1 à 40 caractères, sur une seule ligne.');
  return name;
}
async function reserve(services,id,input){
  const db=services.db;
  const name=alias(input.alias);
  if(typeof input.ticket!=='string'||!/^[0-9a-f-]{36}$/i.test(input.ticket)) throw refusal('Rouvrez la séance pour obtenir un nouveau formulaire.');
  const digest=await services.crypto.sha256(input.ticket);
  for(let attempt=0;attempt<10;attempt++){
    const s=await session(db,id,false,true);
    if(!s) throw refusal('Cette séance n’est plus proposée.',404);
    if(s.withdrawn.includes(digest)) throw refusal('Cette réservation a été annulée. Ouvrez un nouveau formulaire pour réserver à nouveau.',410);
    for(const group of ['confirmed','waiting']){
      const found=s[group].find(x=>x.token===digest);
      if(found){
        if(found.alias!==name) throw refusal('Ce formulaire a déjà servi. Revenez au calendrier pour une autre réservation.',409);
        return {receipt:{alias:name,ref:found.ref,group}};
      }
    }
    if(!await session(db,id,true)) throw refusal('Cette séance n’est plus ouverte à la réservation.',410);
    if(input.stamp!==stamp(s)) throw refusal('La séance a été modifiée. Vérifiez le nouvel horaire avant de continuer.',409);
    const group=s.confirmed.length<2?'confirmed':'waiting';
    if(input.intent!==group) throw refusal(group==='waiting'?'La dernière place vient d’être prise. Votre pseudonyme est conservé. Souhaitez-vous rejoindre la liste d’attente ?':'Une place s’est libérée. Vérifiez la séance puis confirmez votre réservation.',409);
    let ref;
    do{ref='NV-'+Number(s.id).toString(36).toUpperCase()+'-'+services.crypto.randomBytes(5).toUpperCase();}while([...s.confirmed,...s.waiting].some(x=>x.ref===ref));
    s[group].push({alias:name,ref,token:digest,at:new Date().toISOString()});
    const changed=await db.get(`UPDATE workshops SET confirmed=$1::jsonb,waiting=$2::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$3 AND revision=$4 AND id IN (${upcoming}) RETURNING id`,[JSON.stringify(s.confirmed),JSON.stringify(s.waiting),s.id,s.revision]);
    if(changed) return {receipt:{alias:name,ref,group}};
  }
  throw refusal('Plusieurs inscriptions sont arrivées ensemble. Vérifiez la disponibilité et réessayez avec ce formulaire.',409);
}
function preview(s,ref){
  if(!s) throw refusal('Cette séance est introuvable.',404);
  const confirmed=s.confirmed.find(x=>x.ref===ref);
  const item=confirmed||s.waiting.find(x=>x.ref===ref);
  if(!item) throw refusal('Cette réservation ne figure plus au registre. Consultez la liste actualisée.',409);
  const next=confirmed?s.waiting[0]:null;
  const target={alias:item.alias,ref:item.ref};
  const effect=next?`${next.alias} (${next.ref}), première personne en attente, obtiendra la place.`:confirmed?'Une place sera libérée et pourra être réservée.':'Seule cette inscription sera retirée de la liste d’attente. Les places confirmées ne changeront pas.';
  return {target,effect,revision:s.revision};
}
async function cancel(db,id,ref,revision){
  const s=await session(db,id,false,true);
  if(!s) throw refusal('Cette séance est introuvable.',404);
  if(String(s.revision)!==String(revision)) throw refusal('Le registre a changé. Vérifiez à nouveau la conséquence de l’annulation.',409);
  const p=preview(s,ref);
  const onSeat=s.confirmed.some(x=>x.ref===ref);
  const list=onSeat?s.confirmed:s.waiting;
  const removed=list.splice(list.findIndex(x=>x.ref===ref),1)[0];
  const promoted=onSeat?s.waiting.shift():null;
  if(promoted) s.confirmed.push(promoted);
  const updated=await db.get('UPDATE workshops SET confirmed=$1::jsonb,waiting=$2::jsonb,withdrawn=withdrawn||$3::jsonb,revision=revision+1,updated_at=NOW() WHERE id=$4 AND revision=$5 RETURNING id',[JSON.stringify(s.confirmed),JSON.stringify(s.waiting),JSON.stringify([removed.token]),s.id,s.revision]);
  if(!updated) throw refusal('Le registre a changé. Aucune annulation effectuée. Vérifiez les listes actualisées.',409);
  return `Réservation de ${p.target.alias} (${ref}) annulée. `+(promoted?`${promoted.alias} (${promoted.ref}) a maintenant une place confirmée.`:onSeat?'Une place est à nouveau libre.':'La personne a été retirée de la liste d’attente.');
}
function privateList(s){
  if(!s) return null;
  const entry=x=>({alias:x.alias,ref:x.ref,at:x.at});
  const {withdrawn,confirmed,waiting,...safe}=s;
  return {...safe,confirmed:confirmed.map(entry),waiting:waiting.map(entry)};
}
module.exports={columns,calendar,session,reserve,preview,cancel,stamp,cleanId,refusal,privateList};