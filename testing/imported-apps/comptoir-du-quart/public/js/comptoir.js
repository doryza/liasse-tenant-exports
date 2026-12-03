(()=>{
  const data=JSON.parse(document.getElementById('comptoir-data').textContent);
  const t=data.t;
  const root='cdq:'+new URL(document.baseURI).pathname+':';
  const products=new Map(data.products.map(p=>[Number(p.id),p]));
  function key(){return crypto.randomUUID();}
  function read(name,other){try{return JSON.parse(localStorage.getItem(root+name))??other;}catch{return other;}}
  function write(name,value){localStorage.setItem(root+name,JSON.stringify(value));}
  function cart(){
    const c=read('cart',null);
    if(!c||!Array.isArray(c.lines)||typeof c.key!=='string') return {key:key(),lines:[]};
    c.lines=c.lines.filter(l=>l&&Number.isInteger(l.id)&&l.id>0&&[4,6].includes(l.size)&&Number.isInteger(l.boxes)&&l.boxes>0&&l.boxes<=999);
    return c;
  }
  function boxes(n){return n+' '+(n===1?t.box:t.boxes);}
  function money(cents){return (Number(cents)/100).toLocaleString('fr-CA',{minimumFractionDigits:2,maximumFractionDigits:2})+' $ CA';}
  function reserved(lines,id){return lines.filter(l=>l.id===id).reduce((sum,l)=>sum+l.size*l.boxes,0);}
  function price(p,size){return Number(p['price'+size+'_cents']);}
  function counter(){const n=cart().lines.reduce((a,l)=>a+l.boxes,0);document.querySelectorAll('.bag-count').forEach(el=>{el.textContent='('+n+')';el.setAttribute('aria-label',boxes(n));});}
  function save(lines){
    const next={key:key(),lines};
    write('cart',next);
    counter();
    window.dispatchEvent(new Event('cartchanged'));
    return next;
  }
  function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined) node.textContent=text;if(cls) node.className=cls;return node;}
  function label(tag,id,cls){const n=el(tag,t[id],cls);n.dataset.lk='t:'+id;return n;}
  function tray(size){return document.getElementById('tray'+size).content.cloneNode(true);}
  function fill(str,variables){return str.replace(/\{(\w+)\}/g,(match,k)=>variables[k]??match);}
  function remember(bon){
    const list=read('bons',[]);
    write('bons',[bon,...(Array.isArray(list)?list:[]).filter(b=>b.token!==bon.token)].slice(0,100));
  }
  window.Comptoir={t,products,cart,save,boxes,money,reserved,price,el,label,tray,fill,read,write,remember};
  counter();
  window.addEventListener('storage',e=>{if(e.key===root+'cart'||e.key===null){counter();window.dispatchEvent(new Event('cartchanged'));}});
  window.addEventListener('pageshow',counter);
})();