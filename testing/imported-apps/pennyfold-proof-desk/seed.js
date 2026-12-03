const {settingsDefaults} = require('./lib/copy');
module.exports = async function(db,services) {
  const config = services && services.config || {};
  const defaults = {...settingsDefaults,business_name:config.businessName || config.displayName,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress};
  for (const [key,value] of Object.entries(defaults)) {
    if (!value || key==='_p_hero_image_url') continue;
    await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
  await db.run("INSERT INTO admin_settings (key,value) VALUES ('_p_hero_image_url','https://media.liasse.tech/upload/v1796286640/tapavis_tenant_pennyfold-proof-desk/build_pennyfold-proof-desk_9c1b382a-899f-46ed-8723-0eab7fb2fb33.png') ON CONFLICT (key) DO NOTHING");
  await db.run('INSERT INTO pack_pricing (id,unit_price_cents) VALUES (1,725) ON CONFLICT (id) DO NOTHING');
  const prints = [['Northbank Ramblers','A cream footpath winds between two banks of blue.','https://media.liasse.tech/upload/v1796286641/tapavis_tenant_pennyfold-proof-desk/build_pennyfold-proof-desk_a7d8964f-3e42-42f1-abaf-679dae253288.png'],['Little Reach Rowing Club','Three bright oars mark a turn in the river.','https://media.liasse.tech/upload/v1796286642/tapavis_tenant_pennyfold-proof-desk/build_pennyfold-proof-desk_2e99b684-eee2-4f7e-a219-3e7b87b9c4b2.png'],['Orchard Field Society','A cut apple and a leaf, printed in two passes.','https://placehold.co/800x450/e2e8f0/64748b/png?text=Image+Coming+Soon#%7B%7BIMG_APPLE%7D%7D'],['Dusk Watch Club','An apricot moon hangs over the observatory roof.','https://media.liasse.tech/upload/v1796286640/tapavis_tenant_pennyfold-proof-desk/build_pennyfold-proof-desk_9b416a7f-66d2-4d8f-9f06-021c7aa8cb69.png']];
  const seeded = await db.get("SELECT key FROM admin_settings WHERE key='_pf_drawer_seeded'");
  if (seeded) return;
  for (const row of prints) {
    await db.run('INSERT INTO club_prints (title,caption,image_url) SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM club_prints WHERE title=$1)',row);
  }
  const notes = [['What goes in the first envelope?','When the bill won’t divide evenly in cents, fill the numbered envelopes in order. The first ones take one extra cent apiece.','Splitting the bill'],['Do we need an account?','No. Choose your packs and envelopes, then create one receipt for the club. Anyone with its link can read it.','At the desk'],['Can we read the ticket again?','Copy the receipt link before you close the tab. The same link opens the same ticket, even if the price at the desk changes.','Keeping a receipt'],['Where do we pay?','Nowhere on this desk. It’s a fictional print counter for working out a cash split; no payment is taken and no postcards are shipped.','Demo orders']];
  for (const row of notes) {
    await db.run('INSERT INTO posts (title,content,category) SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM posts WHERE title=$1)',row);
  }
  await db.run("INSERT INTO admin_settings (key,value) VALUES ('_pf_drawer_seeded','1') ON CONFLICT (key) DO NOTHING");
};