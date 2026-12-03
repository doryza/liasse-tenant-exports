const ink='#181A18',paper='#F7F4EA',blue='#2858EF',yellow='#EDDA64',orange='#FF906F';
const field = color => `<rect width="400" height="400" fill="${color}"/>`;
const art = {
  steps:field(orange)+`<path fill="${ink}" d="M-20 320h95v-78h96v-78h97v-77h97v257h-385z"/>`,
  cable:field(yellow)+`<path fill="none" stroke="${blue}" stroke-width="29" d="M-30 316C62 321 151 110 261 121s65 172-48 158c-106-12-87-137 15-94s105 105 210 29"/>`,
  windows:field(orange)+`<g fill="none" stroke="${paper}" stroke-width="14" transform="rotate(-7 200 210)"><path d="M55 123h162v160H55zM116 156h162v160H116zM176 190h162v160H176z"/></g>`,
  tallies:field(paper)+`<g stroke="${blue}" stroke-width="33" transform="rotate(8 200 220)"><path d="M60 146v180m76-196v179m76-197v180m76-198v180M23 297l329-143"/></g>`,
  transfers:field(ink)+`<g fill="${yellow}" stroke="${ink}" stroke-width="4"><path d="m27 211 254-76 35 116-254 77z"/><path d="m92 147 270 61-27 119-270-61z"/></g><path stroke="${ink}" stroke-width="2" stroke-dasharray="6 5" d="m302 197-27 120"/>`,
  horizon:field(paper)+`<g fill="${blue}"><ellipse cx="164" cy="214" rx="204" ry="81"/><ellipse cx="280" cy="268" rx="163" ry="65"/></g><path stroke="${paper}" stroke-width="14" d="M0 241h400"/>`,
  dots:field(ink)+Array.from({length:7},(_,i)=>`<circle fill="${yellow}" cx="${103+i*44}" cy="${315-i*34}" r="${10+i*2}"/>`).join(''),
  slats:field(paper)+Array.from({length:13},(_,i)=>`<rect y="${125+i*16}" width="400" height="11" fill="${ink}"/>`).join('')+`<path stroke="${orange}" stroke-width="30" d="m46 397 306-297"/>`,
  blank:field(paper)+`<rect x="29" y="29" width="342" height="342" fill="none" stroke="${blue}" stroke-width="3"/>`
};
module.exports = function(req,res) {
  const key = req.params.name.replace(/\.svg$/,'');
  const body = Object.hasOwn(art,key) ? art[key] : art.blank;
  res.set('Cache-Control','public,max-age=86400').type('image/svg+xml').send('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">'+body+'</svg>');
};