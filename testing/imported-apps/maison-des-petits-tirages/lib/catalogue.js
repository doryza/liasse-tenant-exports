const refPattern = /^mpt-[0-9]{2,8}$/;
function refLabel(value) { return String(value).toUpperCase().replace('-','—'); }
function fallback(ref) { return 'public/art/' + (['mpt-01','mpt-02','mpt-03','mpt-04'].includes(ref) ? ref : 'original') + '.svg'; }
function source(z) { return /^https:\/\//i.test(z.image_url || '') ? z.image_url : fallback(z.reference); }
function queryText(value) { return typeof value === 'string' ? value.trim().slice(0,160) : ''; }
function suffix(q,page) {
  const pairs = [];
  if (q) pairs.push('q=' + encodeURIComponent(q));
  if (page>1) pairs.push('page=' + page);
  return pairs.length ? '?' + pairs.join('&') : '';
}
function pageNumber(value,count,size) { return Math.max(1,Math.min(Math.ceil(count/size) || 1,parseInt(value,10) || 1)); }
async function board(db,query) {
  const q = queryText(query.q);
  const normalized = q.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[‐‑–—−]/g,'-');
  const where = "archived=FALSE AND (strpos(translate(lower(title),'àâäçéèêëîïôöùûüÿ','aaaceeeeiioouuuy'),$1)>0 OR strpos(reference,$1)>0)";
  const counts = await db.get('SELECT COUNT(*) FILTER (WHERE archived=FALSE)::int AS active,COUNT(*) FILTER (WHERE '+where+')::int AS matches FROM zines',[normalized]);
  const page = pageNumber(query.page,counts.matches,8);
  const rows = await db.all('SELECT id,reference,title,imprint,stock,image_url FROM zines WHERE '+where+' ORDER BY reference LIMIT 8 OFFSET $2',[normalized,(page-1)*8]);
  return {q,page,zines:rows,total:counts.active,matches:counts.matches,pages:Math.ceil(counts.matches/8),trail:suffix(q,page)};
}
async function register(db,archived,query) {
  const counts = await db.get('SELECT COUNT(*) FILTER (WHERE archived=FALSE)::int AS active,COUNT(*) FILTER (WHERE archived=TRUE)::int AS archives FROM zines');
  const n = archived ? counts.archives : counts.active;
  const page = pageNumber(query.page,n,10);
  const rows = await db.all('SELECT * FROM zines WHERE archived=$1 ORDER BY reference LIMIT 10 OFFSET $2',[archived,(page-1)*10]);
  return {counts,rows,archived,page,pages:Math.ceil(n/10)};
}
function editable(data) {
  const errors = {};
  const title = typeof data.title === 'string' ? data.title.trim() : '';
  const raw = String(data.stock ?? '').trim();
  const stock = Number(raw);
  if (!title || title.length>200) errors.title = 'bad_title';
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(stock) || stock>2147483647) errors.stock = 'bad_stock';
  return {title,stock,errors};
}
async function isStaff(services,req) {
  if (services.admin.isAdmin(req)) return true;
  if (!req.user || !req.user.id) return false;
  const row = await services.db.get("SELECT value FROM admin_settings WHERE key='personnel_ids'");
  return String(row && row.value || '').split(/[\s,;]+/).includes(String(req.user.id));
}
module.exports = {refPattern,refLabel,fallback,source,queryText,suffix,pageNumber,board,register,editable,isStaff};