const genres = ['Jazz','Dub','Ambient'];
const styles = ['Steps','Cable','Windows','Tallies','Transfers','Horizon','Dots','Slats','Artwork only'];
const field = (name,label,type,description,placeholder,extra = {}) => ({name,label,type,description,placeholder,...extra});
const title = field('title','Title','text','The name printed on the sleeve or notebook entry.','Corner Index',{required:true,maxLength:160});
const image = field('image_url','Artwork','image','Square artwork, ideally 1200 × 1200 pixels. Upload a scan or paste an HTTPS image address.','HTTPS image address');
const published = field('published','Published','boolean','Check to publish; uncheck to keep this entry as a draft. Notebook entries are managed privately, with no public blog.','',{default:true});
const modules = [
  {key:'albums',singular:'album',label:'Records',icon:'music',fields:[field('catalogue_id','Catalogue ID','text','The permanent printed code. The numeric part determines counter order.','LL09',{required:true,maxLength:8}),title,field('artist','Artist','text','The performing name beneath the record title.','Mina Vale Trio',{required:true,maxLength:160}),field('genre','Genre','select','Chooses the shelf filter for this record.','Jazz',{options:genres,required:true}),field('duration','Album duration','text','Full running time in minutes and seconds, such as 38:14.','38:14',{required:true,maxLength:6}),field('counter_note','Counter note','textarea','On the detail page: describe one sound, then suggest a moment to hear it.','The piano climbs three notes…',{required:true,maxLength:1600}),image,field('print_style','Sleeve lettering','select','Places title and artist around the artwork. Choose Artwork only for a finished, lettered scan.','Artwork only',{options:styles,default:'Artwork only',required:true}),{...published,description:'Checked records appear on the counter. Drafts are not available to visitors.'}]},
  {key:'posts',singular:'post',label:'Notebook',icon:'edit',fields:[title,field('category','Subject','text','Groups the club’s editorial notes in the notebook.','Listening pair',{maxLength:60}),field('content','Note','textarea','A working note for the club. There is no public news page.','Try these two records together.',{maxLength:10000}),image,{...published,default:false}]}
];
const settingsFields = [field('business_name','Club name','text','The wordmark used across the site.','Loopline Listening Club',{required:true}),field('tagline','Club description','text','The small introduction above the opening headline.','Neighbourhood album club'),field('hero_title','Opening headline','textarea','Use a line break where the second line should start.','Eight records.\nYour running order.'),field('hero_subtitle','Opening copy','textarea','The short explanation on the blue panel.','Three genres on the counter.'),field('footer_note','Footer note','text','The reminder beside the club name in the footer.','Your shortlist stays in this browser.'),{...image,name:'_p_hero_image_url',label:'Corner Index artwork',description:'The square LL01 image used on the opening panel, shelf and detail page.'},{...image,name:'_p_nav_logo_url',label:'Club mark',description:'A square, lettering-free mark for the masthead. Recommended: 512 × 512.'}];
function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  throw error;
}
function imageValue(value) {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && value.length <= 2500) return value;
  } catch {}
  return invalid('Use an HTTPS artwork address or upload an image.');
}
function validate(module,body,original = {}) {
  const values = {};
  for (const f of module.fields) {
    const input = body[f.name] ?? original[f.name] ?? f.default ?? '';
    if (f.type === 'boolean') {
      values[f.name] = [true,1,'1','true','on'].includes(input) ? 1 : 0;
      continue;
    }
    let value = String(input).trim();
    if (f.required && !value) invalid('Enter a value for '+f.label+'.');
    if (value.length > (f.maxLength || 2500)) invalid(f.label+' is too long.');
    if (f.options && !f.options.includes(value)) invalid('Choose a listed value for '+f.label+'.');
    if (f.name === 'catalogue_id') {
      value = value.toUpperCase();
      if (!/^LL[0-9]{2,6}$/.test(value)) invalid('Use LL followed by two to six digits, for example LL09.');
    }
    if (f.name === 'duration' && (!/^\d{1,3}:[0-5]\d$/.test(value) || !Number(value.replace(':','')))) invalid('Enter a nonzero duration in minutes:seconds, for example 38:14.');
    values[f.name] = f.type === 'image' ? imageValue(value) : value;
  }
  return values;
}
module.exports = {genres,styles,modules,settingsFields,invalid,imageValue,validate};