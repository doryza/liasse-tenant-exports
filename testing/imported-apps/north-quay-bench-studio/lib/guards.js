const {fault} = require('./desk');
const tokenName = 'nq_bench_csrf';
function cookie(req,name) {
  if (req.cookies && typeof req.cookies[name]==='string') return req.cookies[name];
  const match = String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name+'='));
  return match ? match.slice(name.length+1) : '';
}
function options(req) { return {path:req.tenantPath('/'),httpOnly:true,sameSite:'lax',secure:req.secure || req.protocol==='https'}; }
function formToken(req,res,services) {
  const existing = cookie(req,tokenName);
  if (/^[a-f0-9]{48}$/.test(existing)) return existing;
  const token = services.crypto.randomBytes(24);
  res.cookie(tokenName,token,{...options(req),maxAge:43200000});
  return token;
}
function local(req,required=true) {
  if (req.get('Sec-Fetch-Site')==='cross-site') return false;
  const source = req.get('Origin') || req.get('Referer');
  if (!source) return !required;
  try { return new URL(source).origin===req.tenantOrigin; } catch { return false; }
}
function checkForm(req) {
  const token = cookie(req,tokenName);
  if (!local(req) || !/^[a-f0-9]{48}$/.test(token) || req.body._csrf!==token) throw fault(403,'This form is no longer valid. Reopen the desk and try again.');
  return token;
}
function id(value) {
  if (!/^\d{1,10}$/.test(String(value)) || Number(value)<1 || Number(value)>2147483647) throw fault(400,'Choose an existing entry.');
  return Number(value);
}
module.exports = {cookie,options,formToken,local,checkForm,id};