const {defaults,dictionary}=require('./copy');
const {fail}=require('./program');
const {imageUrl}=require('./modules');
async function settings(db){const rows=await db.all('SELECT key,value FROM admin_settings');
return Object.fromEntries(rows.map(r=>[r.key,r.value]));
}
async function context(services){const cfg=services.config||{};
const all=await settings(services.db);
const contact={business_name:cfg.businessName||cfg.displayName,contact_email:cfg.contactEmail,contact_phone:cfg.contactPhone,business_address:cfg.businessAddress};
for(const [key,value] of Object.entries(contact)) if(value&&!(key in all)){
await services.db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
all[key]=value;
}
return {lang:'fr',t:dictionary(all),settings:{...defaults,...all}};
}
async function write(db,body){const key=String(body.key||'');
if(!/^[a-zA-Z0-9_:-]{1,100}$/.test(key)||key==='_mm_demo_seeded'||['__proto__','constructor','prototype'].includes(key)) fail(400,'Ce réglage ne peut pas être modifié.');
if(typeof body.value!=='string'||body.value.length>20000) fail(400,'Indiquez une valeur de moins de 20 000 caractères.');
const value=key.endsWith('_url')?imageUrl(body.value):body.value.trim();
if(Object.hasOwn(defaults,key)&&!value) fail(400,'Le texte de cette rubrique ne peut pas être vide.');
await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
return {key,value};
}
module.exports={settings,context,write};