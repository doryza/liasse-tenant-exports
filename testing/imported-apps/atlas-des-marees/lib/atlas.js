const L = require('./language');
const places = ['quay','cove','wall'];
const points = [[10.5,62],[25.5,56],[41,40],[56.5,42],[73,29],[88,23]];
function fold(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/[’‘`']/g,' ').replace(/\s+/g,' ').trim();
}
function input(query) {
  const q = typeof query.q === 'string' ? query.q.trim().slice(0,120) : '';
  const m = ['steel','terracotta'].includes(query.m) ? query.m : '';
  return {q,m};
}
function link(lang, filters, plate, extra) {
  const params = new URLSearchParams();
  if (plate) params.set('work',String(plate).padStart(2,'0'));
  params.set('lang',lang);
  if (filters.q) params.set('q',filters.q);
  if (filters.m) params.set('m',filters.m);
  if (extra) params.set('return','1');
  return './?'+params.toString();
}
async function read(db,query,settings,lang) {
  const filters = input(query);
  const fr = L.translate('fr',settings);
  const en = L.translate('en',settings);
  const t = lang === 'fr' ? fr : en;
  const rows = await db.all('SELECT * FROM works WHERE published=1 ORDER BY plate');
  const works = rows.map(row => {
    const plate = Number(row.plate);
    const district = places[Math.floor((plate-1)/2)];
    const words = fold([row.title_fr,row.title_en,fr[district],en[district],fr[row.material],en[row.material]].join(' '));
    return Object.assign({},row,{plate,district,point:points[plate-1],words,href:link(lang,filters,plate)});
  });
  const search = fold(filters.q).split(' ').filter(Boolean);
  const matches = works.filter(w => (!filters.m || w.material === filters.m) && search.every(word => w.words.includes(word)));
  const groups = places.map(key => ({key,items:matches.filter(w => w.district === key)})).filter(g => g.items.length);
  const countText = (matches.length === 1 ? t.count_one : t.count).replace('{n}',matches.length).replace('{total}',works.length);
  return {filters,works,groups,countText,total:works.length,places};
}
module.exports = {read,link,input,places};