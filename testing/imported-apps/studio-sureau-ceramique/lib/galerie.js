const familles = {batture:'Batture',sillons:'Sillons'};
function chemin(collection,page=1) {
  const q = new URLSearchParams();
  if (collection !== 'toutes') q.set('collection',collection);
  if (page>1) q.set('page',String(page));
  return q.size ? '.?'+q.toString() : '.';
}
async function accrochage(db,query) {
  const active = Object.prototype.hasOwnProperty.call(familles,query.collection) ? query.collection : 'toutes';
  const groupes = await db.all('SELECT collection,COUNT(*) AS n FROM pieces WHERE published=1 GROUP BY collection');
  const counts = {toutes:0,batture:0,sillons:0};
  for (const g of groupes) {
    const k = String(g.collection).toLowerCase();
    if (Object.prototype.hasOwnProperty.call(familles,k)) counts[k] = Number(g.n);
    counts.toutes += Number(g.n);
  }
  const total = counts[active];
  const pages = Math.max(1,Math.ceil(total/9));
  const page = Math.max(1,Math.min(pages,parseInt(query.page,10) || 1));
  const args = active === 'toutes' ? [] : [familles[active]];
  const where = args.length ? ' AND collection=$1' : '';
  const items = await db.all('SELECT id,nom,collection,technique,image_url,description_image,temoin_x,temoin_y FROM pieces WHERE published=1'+where+' ORDER BY ordre,id LIMIT 9 OFFSET $'+(args.length+1),[...args,(page-1)*9]);
  return {items,active,counts,total,page,pages,path:chemin(active,page)};
}
module.exports = {accrochage,chemin};