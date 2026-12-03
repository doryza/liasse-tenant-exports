(()=>{
  const C=window.Comptoir;
  if(!C) return;
  const {t}=C;
  let toastTimer;
  function toast(message){
    const n=document.getElementById('toast');
    document.getElementById('toast-text').textContent=message;
    n.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{n.hidden=true;},6000);
  }
  for(const row of document.querySelectorAll('[data-product]')){
    const id=Number(row.dataset.product);
    const product=C.products.get(id);
    if(!product) continue;
    const plus=row.querySelector('[data-plus]');
    const minus=row.querySelector('[data-minus]');
    const add=row.querySelector('[data-add]');
    const note=row.querySelector('[data-limit]');
    let quantity=1;
    function size(){return Number(row.querySelector('input:checked').value);}
    function maximum(lines){
      const same=lines.find(l=>l.id===id&&l.size===size());
      return Math.max(0,Math.min(999-(same?.boxes||0),Math.floor((product.stock-C.reserved(lines,id))/size())));
    }
    function paint(){
      const lines=C.cart().lines;
      const max=maximum(lines);
      quantity=Math.min(Math.max(1,max),Math.max(1,quantity));
      row.querySelector('output').textContent=C.boxes(quantity);
      plus.disabled=quantity>=max;
      minus.disabled=quantity<=1;
      add.disabled=max<quantity;
      note.hidden=max>0;
      const k=C.reserved(lines,id)?'no_more':'too_few';
      note.dataset.lk='t:'+k;
      note.textContent=t[k];
    }
    row.querySelectorAll('input').forEach(input=>input.addEventListener('change',()=>{quantity=1;paint();}));
    plus.addEventListener('click',()=>{quantity++;paint();});
    minus.addEventListener('click',()=>{quantity--;paint();});
    add.addEventListener('click',()=>{
      const lines=C.cart().lines;
      if(quantity>maximum(lines)){paint();return;}
      const amount=quantity;
      const format=size();
      const line=lines.find(l=>l.id===id&&l.size===format);
      if(line) line.boxes+=amount;
      else lines.push({id,name:product.name,size:format,boxes:amount,cents:C.price(product,format)});
      try{
        quantity=1;
        C.save(lines);
        toast(C.fill(t.added,{name:product.name,count:C.boxes(amount)+' '+t.of+' '+format+' · '+amount*format+' '+t.pieces}));
      }catch{toast(t.local_error);}
    });
    window.addEventListener('cartchanged',paint);
    window.addEventListener('pageshow',paint);
    paint();
  }
})();