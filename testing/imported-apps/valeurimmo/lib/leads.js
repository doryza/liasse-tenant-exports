function fail(message,status=422) {
  throw Object.assign(new Error(message),{status});
}
function clean(data,t) {
  const full_name = String(data.full_name || '').trim();
  const raw = String(data.phone || '').trim();
  const phone = raw.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
  const address = String(data.address || '').trim();
  if (full_name.length<2 || full_name.length>100) fail(t.badName);
  if (!/^\d{10}$/.test(phone) || !/^[+\d\s().-]{10,28}$/.test(raw)) fail(t.badPhone);
  if (address.length<7 || address.length>300 || !/\d/.test(address) || !/[\p{L}]/u.test(address) || !/,\s*[\p{L}]/u.test(address)) fail(t.badAddress);
  return {full_name,phone,address};
}
function timed(promise,ms) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),ms);})]).finally(()=>clearTimeout(timer));
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
async function notify(services,row) {
  if (!services.config.contactEmail) return 'off';
  const html = '<h2>Demande de rappel · ValeurImmo</h2><p>Nom : '+escapeHtml(row.full_name)+'</p><p>Téléphone : '+escapeHtml(row.phone)+'</p><p>Propriété : '+escapeHtml(row.address)+'</p><p>Langue : '+escapeHtml(row.language.toUpperCase())+'</p>';
  try {
    await timed(services.email.send({to:services.config.contactEmail,subject:'ValeurImmo · demande de rappel',html}),6000);
    return 'sent';
  } catch (err) {
    return err.message==='timeout' ? 'pending' : 'failedMail';
  }
}
async function receive(services,data,lang,t) {
  const lead = clean(data,t);
  if (!['map','manual'].includes(data.address_mode) || (data.address_mode==='manual' && data.confirmed_qc!==true) || data.website || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(String(data.request_key))) fail(t.invalid);
  const values = [lead.full_name,lead.phone,lead.address,data.address_mode,lang,data.request_key];
  const row = await services.db.get("INSERT INTO callback_requests (full_name,phone,address,address_mode,language,request_key,notification_status) VALUES ($1,$2,$3,$4,$5,$6,'pending') ON CONFLICT (request_key) DO NOTHING RETURNING *",values);
  if (!row) {
    const existing = await services.db.get('SELECT phone,address,full_name FROM callback_requests WHERE request_key=$1',[data.request_key]);
    if (!existing || existing.phone!==lead.phone || existing.address!==lead.address || existing.full_name!==lead.full_name) fail(t.conflict,409);
    return;
  }
  const state = await notify(services,row);
  try { await services.db.run('UPDATE callback_requests SET notification_status=$1 WHERE id=$2',[state,row.id]); } catch (err) {}
}
module.exports = {clean,receive,timed};