const genres = ['fiction','documentary','animation','experimental'];
const days = ['sat','sun'];
function filters(query) {
  return {day:days.includes(query.day) ? query.day : '',genre:genres.includes(query.genre) ? query.genre : '',page:Math.min(1000000,Math.max(1,parseInt(query.page,10) || 1))};
}
function search(f) {
  const q = new URLSearchParams();
  if (f.day) q.set('day',f.day);
  if (f.genre) q.set('genre',f.genre);
  if (f.page > 1) q.set('page',String(f.page));
  return q.size ? '?' + q.toString() : '';
}
function path(lang,id) {
  return id ? lang + '/p/' + String(id).padStart(2,'0') : lang;
}
const join = ' FROM screenings s JOIN venues v ON v.id=s.venue_id';
async function ledger(db,f) {
  const values = [];
  const clauses = ['s.published=1'];
  for (const field of ['day','genre']) {
    if (!f[field]) continue;
    values.push(f[field]);
    clauses.push('s.'+field+'=$'+values.length);
  }
  const where = join+' WHERE '+clauses.join(' AND ');
  const counts = await db.get('SELECT count(*)::int AS n,(SELECT count(*)::int FROM screenings WHERE published=1) AS total'+where,values);
  const pages = Math.max(1,Math.ceil(counts.n/10));
  const page = Math.min(f.page,pages);
  const rows = await db.all('SELECT s.*,v.name AS venue'+where+' ORDER BY s.day,s.start_time,s.id LIMIT 10 OFFSET $'+(values.length+1),values.concat((page-1)*10));
  return {rows,count:Number(counts.n),total:Number(counts.total),pages,page};
}
async function sheet(db,id) {
  return await db.get('SELECT s.*,v.name AS venue,(SELECT count(*)::int FROM screenings WHERE published=1) AS total'+join+' WHERE s.id=$1 AND s.published=1',[id]);
}
async function rowPage(db,row,f) {
  if ((f.day && f.day!==row.day) || (f.genre && f.genre!==row.genre)) return 1;
  const found = await db.get("SELECT count(*)::int AS n FROM screenings WHERE published=1 AND ($1='' OR day=$1) AND ($2='' OR genre=$2) AND (day,start_time,id)<($3,$4,$5)",[f.day,f.genre,row.day,row.start_time,row.id]);
  return 1+Math.floor(found.n/10);
}
module.exports = {genres,days,filters,search,path,ledger,sheet,rowPage};