const cookieName = 'pf_proof_form';
function readCookie(req) {
  if (req.cookies && typeof req.cookies[cookieName]==='string') return req.cookies[cookieName];
  const part = String(req.get('cookie') || '').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='));
  return part ? part.slice(cookieName.length+1) : '';
}
function token(services,req,res) {
  let value = readCookie(req);
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    value = services.crypto.randomBytes(32);
    res.cookie(cookieName,value,{path:req.tenantPath('/'),httpOnly:true,sameSite:'strict',secure:req.secure || req.get('x-forwarded-proto')==='https',maxAge:86400000});
  }
  return value;
}
function sameSite(req) {
  const origin = req.get('origin');
  const referer = req.get('referer');
  if (!origin && !referer) return false;
  if (req.get('sec-fetch-site') && req.get('sec-fetch-site')!=='same-origin') return false;
  try {
    const protocol = req.secure || req.get('x-forwarded-proto')==='https' ? 'https:' : req.protocol+':';
    const expected = new URL(protocol+'//'+req.get('host')).origin;
    if (origin && new URL(origin).origin!==expected) return false;
    if (referer && new URL(referer).origin!==expected) return false;
    return true;
  } catch { return false; }
}
function validForm(req) {
  const sent = req.body && req.body.form_token;
  return sameSite(req) && typeof sent==='string' && /^[a-f0-9]{64}$/i.test(sent) && sent===readCookie(req);
}
module.exports = {token,sameSite,validForm};