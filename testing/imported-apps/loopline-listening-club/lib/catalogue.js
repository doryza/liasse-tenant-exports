const {brandDefaults,translate} = require('./copy');
const {genres} = require('./modules');
const order = 'CAST(SUBSTRING(catalogue_id FROM 3) AS INTEGER),id';
async function publicContext(services) {
  const settings = brandDefaults(services.config);
  const rows = await services.db.all("SELECT key,value FROM admin_settings WHERE key IN ('business_name','tagline','hero_title','hero_subtitle','footer_note','_p_nav_logo_url','_p_hero_image_url') OR (left(key,5)='text_' AND right(key,3)='_en')");
  for (const row of rows) settings[row.key] = row.value;
  const albums = await services.db.all('SELECT * FROM albums WHERE published=1 ORDER BY '+order);
  const counts = Object.fromEntries(genres.map(genre => [genre,albums.filter(a => a.genre === genre).length]));
  return {settings,t:translate(settings),lang:'en',albums,counts,genres,feature:albums[0] || null};
}
async function getShelf(db,ctx,query) {
  const genre = genres.includes(query.genre) ? query.genre : '';
  const count = genre ? ctx.counts[genre] : ctx.albums.length;
  const pages = Math.max(1,Math.ceil(count/8));
  const page = Math.min(pages,Math.max(1,parseInt(query.page,10) || 1));
  const records = await db.all("SELECT * FROM albums WHERE published=1 AND ($1='' OR genre=$1) ORDER BY "+order+' LIMIT 8 OFFSET $2',[genre,(page-1)*8]);
  return {genre,count,page,pages,records};
}
async function list(db,module) {
  if (module.key === 'albums') return await db.all("SELECT a.*,CASE WHEN catalogue_id='LL01' THEN COALESCE(NULLIF((SELECT value FROM admin_settings WHERE key='_p_hero_image_url'),''),image_url) ELSE image_url END AS image_url FROM albums a ORDER BY "+order);
  return await db.all('SELECT * FROM posts ORDER BY updated_at DESC,id DESC');
}
async function save(db,module,values,id) {
  const names = Object.keys(values);
  const params = Object.values(values);
  const marks = names.map((_,i) => '$'+(i+1));
  let sql = 'INSERT INTO '+module.key+' ('+names.join(',')+') VALUES ('+marks.join(',')+')';
  if (id) {
    params.push(id);
    sql = 'UPDATE '+module.key+' SET '+names.map((name,i) => name+'='+marks[i]).join(',')+',updated_at=NOW() WHERE id=$'+params.length;
  }
  if (module.key === 'albums') sql = "WITH record AS ("+sql+" RETURNING *), artwork AS (INSERT INTO admin_settings (key,value) SELECT '_p_hero_image_url',image_url FROM record WHERE catalogue_id='LL01' ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()) SELECT * FROM record";
  else sql += ' RETURNING *';
  return await db.get(sql,params);
}
async function stats(services) {
  const visits = await services.db.get("SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at>=NOW()-INTERVAL '7 days')::int AS recent FROM site_visits");
  const [users,push,albums,posts] = await Promise.all([services.auth.getUserCount(),services.push.getSubscriptionCount(),services.db.get('SELECT COUNT(*)::int AS n FROM albums'),services.db.get('SELECT COUNT(*)::int AS n FROM posts')]);
  return {userCount:Number(users) || 0,pushSubscriberCount:Number(push) || 0,totalVisits:visits.total,recentVisits:visits.recent,albums:albums.n,posts:posts.n};
}
module.exports = {publicContext,getShelf,list,save,stats};