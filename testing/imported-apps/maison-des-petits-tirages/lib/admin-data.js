async function stats(services) {
  const counts = await services.db.get("SELECT (SELECT COUNT(*)::int FROM site_visits) AS total,(SELECT COUNT(*)::int FROM site_visits WHERE created_at>NOW()-INTERVAL '7 days') AS recent,(SELECT COUNT(*)::int FROM zines WHERE archived=FALSE) AS active,(SELECT COUNT(*)::int FROM zines WHERE archived=TRUE) AS archives,(SELECT COUNT(*)::int FROM zines WHERE archived=FALSE AND stock=0) AS exhausted,(SELECT COUNT(*)::int FROM posts) AS notes");
  let userCount = null;
  let pushSubscriberCount = null;
  try { userCount = await services.auth.getUserCount(); } catch {}
  try { pushSubscriberCount = await services.push.getSubscriptionCount(); } catch {}
  return {userCount,pushSubscriberCount,totalVisits:counts.total,recentVisits:counts.recent,active:counts.active,archives:counts.archives,exhausted:counts.exhausted,notes:counts.notes};
}
async function loadSettings(db) {
  const rows = await db.all('SELECT key,value FROM admin_settings');
  return Object.fromEntries(rows.map(r=>[r.key,r.value]));
}
async function configure(services) {
  const c = services.config;
  const initial = {business_name:c.businessName || c.displayName || 'Maison des Petits Tirages',contact_email:c.contactEmail,contact_phone:c.contactPhone,business_address:c.businessAddress};
  for (const [key,value] of Object.entries(initial)) {
    if (value) await services.db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
}
async function limited(promise,ms) {
  let timer;
  try { return await Promise.race([promise,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Délai dépassé. Réessayez ou importez un fichier.')),ms);})]); }
  finally { clearTimeout(timer); }
}
module.exports = {stats,loadSettings,configure,limited};