const words=require('./text');
const defaults={business_name:'Les Carnets de Craie',tagline:'Revue illustrée de Belrive-sur-Orme',footer_note:'Revue locale fictive'};
async function configure(db,cfg){
 const values={...defaults,business_name:cfg.businessName||cfg.displayName||defaults.business_name,contact_email:cfg.contactEmail,contact_phone:cfg.contactPhone,business_address:cfg.businessAddress};
 for(const [key,value] of Object.entries(values)) if(value) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING',[key,value]);
}
async function read(db){
 const rows=await db.all('SELECT key,value FROM admin_settings');
 return Object.assign(Object.create(null),defaults,Object.fromEntries(rows.map(r=>[r.key,r.value])));
}
function dictionary(settings){
 const t={...words};
 for(const [key,value] of Object.entries(settings)) if(key.startsWith('text_')&&key.endsWith('_fr')){
  const word=key.slice(5,-3).replace(/^t:/,'');
  if(Object.hasOwn(t,word)) t[word]=value;
 }
 return t;
}
module.exports={configure,read,dictionary};