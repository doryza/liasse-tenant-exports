const zone = 'America/Toronto';
const minute = 60000;
const isoDay = d => d.toISOString().slice(0,10);
function shift(day, count) {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + count);
  return isoDay(d);
}
function nextFriday(now) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const part = type => parts.find(p => p.type === type).value;
  const day = `${part('year')}-${part('month')}-${part('day')}`;
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay();
  return shift(day,(5 - weekday + 7) % 7 || 7);
}
function dateLabel(day,lang,options) {
  return new Intl.DateTimeFormat(lang + '-CA',Object.assign({timeZone:'UTC'},options)).format(new Date(day + 'T12:00:00Z'));
}
function fmtClock(hm,lang) {
  const [h,m] = hm.split(':');
  return lang === 'fr' ? Number(h) + ' h ' + m : hm;
}
function localParts(instant) {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(instant);
  const get = key => parts.find(p => p.type === key).value;
  return {day:`${get('year')}-${get('month')}-${get('day')}`,clock:get('hour') + ':' + get('minute')};
}
const imageKey = id => Number(id) === 1 ? '_p_hero_image_url' : `_p_frame_${Number(id)}_image_url`;
const code = id => String(id).padStart(2,'0');
function film(row,lang) {
  const start = new Date(row.starts_at);
  const end = new Date(start.getTime() + Number(row.duration) * minute);
  const endpoint = localParts(end);
  const [h,m] = row.start_time.split(':').map(Number);
  const at = h * 60 + m;
  const titleField = lang === 'fr' ? 'title' : 'title_en';
  const noteField = lang === 'fr' ? 'note' : 'note_en';
  return {...row,code:code(row.id),name:row[titleField],text:row[noteField],titleField,noteField,key:imageKey(row.id),start,end,endDay:endpoint.day,startLabel:fmtClock(row.start_time,lang),endLabel:fmtClock(endpoint.clock,lang),endWeekday:dateLabel(endpoint.day,lang,{weekday:'long'}),crosses:endpoint.day !== row.start_day,left:(at-1080)/420*100,width:row.duration/420*100,cut:(1440-at)/row.duration*100};
}
function model(rows,settings,lang,query,t) {
  const anchor = settings._p_edition_friday;
  if (!anchor || !/^\d{4}-\d{2}-\d{2}$/.test(anchor)) throw new Error('edition');
  const date = (day,opts) => dateLabel(day,lang,opts || {weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const dates = [0,1,2].map(n => shift(anchor,n));
  const day = dates.includes(query.day) ? query.day : 'all';
  const films = rows.map(row => film(row,lang));
  const selected = films.filter(f => day === 'all' || f.start_day === day);
  const pages = Math.max(1,Math.ceil(selected.length/10));
  const page = Math.min(pages,Math.max(1,parseInt(query.page,10) || 1));
  const visible = selected.slice((page-1)*10,page*10);
  const addr = (language,id,chosen=day,p=page) => language + (id ? '/screening/' + code(id) : '') + '?' + new URLSearchParams({day:chosen,...(p > 1 ? {page:String(p)} : {})}).toString();
  const range = new Intl.DateTimeFormat(lang+'-CA',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).formatRange(new Date(anchor+'T12:00:00Z'),new Date(dates[1]+'T12:00:00Z'));
  const format = (pattern,values) => pattern.replace(/\{(\w+)\}/g,(m,k) => Object.prototype.hasOwnProperty.call(values,k) ? String(values[k]) : m);
  const last = films.length ? films.reduce((a,b) => a.end>b.end?a:b) : null;
  const countLabel = format(selected.length === 1 ? t.countone : t.countmany,{n:selected.length});
  return {date,dates,day,films,selected,visible,pages,page,addr,range,last,countLabel,format,clock:hm=>fmtClock(hm,lang)};
}
module.exports = {nextFriday,shift,imageKey,film,model};