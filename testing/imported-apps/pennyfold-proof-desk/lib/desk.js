const {settingsDefaults,textFor} = require('./copy');
const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
function whole(value,min,max) {
  if (!['string','number'].includes(typeof value) || !/^\d{1,9}$/.test(String(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number>=min && number<=max ? number : null;
}
function priceCents(value) {
  if (typeof value!=='string') return null;
  const raw = value.trim();
  if (!/^(?:\d{1,6}(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw)) return null;
  const [major,minor=''] = raw.split('.');
  return whole(Number(major)*100+Number(minor.padEnd(2,'0')),1,99999999);
}
function decimal(cents) {
  const amount = Number(cents);
  return Math.floor(amount/100)+'.'+String(amount%100).padStart(2,'0');
}
function money(cents) {
  const [major,minor] = decimal(cents).split('.');
  return '$'+Number(major).toLocaleString('en-CA')+'.'+minor;
}
function split(quantity,unit,count) {
  const total = quantity*unit;
  const remainder = total%count;
  return {total,remainder,amounts:Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<remainder ? 1 : 0))};
}
async function bootstrap(services) {
  const {db,config={}} = services;
  const rows = {business_name:config.businessName || config.displayName || settingsDefaults.business_name,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress};
  for (const [k,v] of Object.entries(rows)) {
    if (v) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[k,v]);
  }
  await db.run('INSERT INTO pack_pricing (id,unit_price_cents) VALUES (1,725) ON CONFLICT (id) DO NOTHING');
}
async function settings(db) {
  const rows = await db.all('SELECT key,value FROM admin_settings');
  return Object.assign(Object.create(null),settingsDefaults,Object.fromEntries(rows.map(r=>[r.key,r.value])));
}
async function currentPrice(db) {
  const row = await db.get('SELECT unit_price_cents FROM pack_pricing WHERE id=1');
  const price = whole(row && row.unit_price_cents,1,99999999);
  if (!price) throw new Error('Price unavailable');
  return price;
}
async function issue(services,{key,quantity,count,quoted}) {
  const {db} = services;
  const prior = await db.get('SELECT reference FROM receipts WHERE issue_key=$1',[key]);
  if (prior) return prior.reference;
  const proof = split(quantity,quoted,count);
  const row = await db.get('WITH price AS (SELECT unit_price_cents FROM pack_pricing WHERE id=1 AND unit_price_cents=$3 FOR SHARE) INSERT INTO receipts (reference,issue_key,quantity,unit_price_cents,total_cents,envelope_count,envelope_amounts) SELECT $1::uuid,$2,$4::integer,unit_price_cents,unit_price_cents::bigint*$4::integer,$5::integer,$6::jsonb FROM price ON CONFLICT (issue_key) DO NOTHING RETURNING reference',[services.crypto.randomUUID(),key,quoted,quantity,count,JSON.stringify(proof.amounts)]);
  if (row) return row.reference;
  const duplicate = await db.get('SELECT reference FROM receipts WHERE issue_key=$1',[key]);
  return duplicate ? duplicate.reference : null;
}
async function drawer(db,page) {
  const n = await db.get('SELECT COUNT(*)::integer AS n FROM club_prints WHERE published=1');
  const pages = Math.max(1,Math.ceil(n.n/8));
  const sheet = Math.min(whole(page,1,1000000) || 1,pages);
  const prints = await db.all('SELECT id,title,caption,image_url FROM club_prints WHERE published=1 ORDER BY id LIMIT 8 OFFSET $1',[(sheet-1)*8]);
  const notes = await db.all('SELECT id,title,content,image_url FROM posts WHERE published=1 ORDER BY id');
  return {prints,notes,sheet,pages};
}
module.exports = {uuidPattern,whole,priceCents,decimal,money,split,bootstrap,settings,currentPrice,issue,drawer,textFor};