(()=>{
  const C=window.Comptoir;
  if(!C) return;
  const {t,el}=C;
  const list=document.getElementById('cart-lines');
  const button=document.getElementById('confirm');
  const err=document.getElementById('cart-error');
  const live=document.getElementById('cart-live');
  let busy=false;
  let issues=[];
  function notice(message){err.hidden=false;document.getElementById('cart-error-message').textContent=message;err.focus();}
  function edit(id,size,delta,remove){
    if(busy) return;
    const lines=C.cart().lines;
    const idx=lines.findIndex(l=>l.id===id&&l.size===size);
    if(idx<0) return;
    const l=lines[idx];
    if(remove) lines.splice(idx,1);
    else{
      const p=C.products.get(id);
      if(l.boxes+delta<1||l.boxes+delta>999||(delta>0&&(!p||C.reserved(lines,id)+size>p.stock))) return;
      l.boxes+=delta;
    }
    try{
      issues=[];
      err.hidden=true;
      C.save(lines);
      live.textContent=remove?t.removed:t.changed;
      const next=list.querySelector('[data-focus="'+id+'-'+size+'-'+(delta<0?'minus':'plus')+'"]:not(:disabled)')||list.querySelector('button:not(:disabled)')||document.querySelector('#empty a');
      next?.focus();
    }catch{notice(t.local_error);}
  }
  function step(l,p,lines){
    const group=el('div',undefined,'stepper');
    for(const [sign,word,delta] of [['−','less',-1],['+','more',1]]){
      if(delta===1) group.append(el('output',C.boxes(l.boxes)));
      const b=el('button',sign);
      b.type='button';
      b.dataset.focus=l.id+'-'+l.size+'-'+(delta<0?'minus':'plus');
      b.setAttribute('aria-label',t[word]+' · '+(p?.name||l.name)+' · '+l.size+' '+t.pieces);
      b.disabled=busy||(delta===-1?l.boxes<=1:!p||l.boxes>=999||C.reserved(lines,l.id)+l.size>p.stock);
      b.onclick=()=>edit(l.id,l.size,delta,false);
      group.append(b);
    }
    return group;
  }
  function render(){
    const lines=C.cart().lines;
    const fragment=document.createDocumentFragment();
    let total=0,boxes=0,pieces=0;
    let blocked=false;
    for(const l of lines){
      const p=C.products.get(l.id);
      const name=p?.name||l.name;
      const price=p?C.price(p,l.size):l.cents;
      const amount=price*l.boxes;
      const row=el('article',undefined,'cart-row');
      const text=el('div');
      const title=el('h3',name);
      title.dataset.contentSource='products:name';
      title.dataset.contentId=l.id;
      const unit=el('small',l.size+' '+t.pieces+' · '+C.money(price)+' '+t.per_box);
      text.append(title,unit);
      const adjust=el('div',undefined,'cart-adjust');
      adjust.append(step(l,p,lines),el('span',l.boxes*l.size+' '+t.pieces));
      const value=el('div',undefined,'line-value');
      const remove=C.label('button','remove');
      remove.disabled=busy;
      remove.onclick=()=>edit(l.id,l.size,0,true);
      value.append(el('strong',C.money(amount)),remove);
      row.append(C.tray(l.size),text,adjust,value);
      const wanted=C.reserved(lines,l.id);
      const shortage=!!p&&wanted>p.stock;
      if(!p||shortage) blocked=true;
      const issue=issues.find(i=>i.id===l.id&&i.size===l.size);
      const priceChanged=l.cents!==price||(issue&&issue.price!==issue.quoted);
      const message=!p?t.off:shortage?C.fill(t.short,{name,wanted,stock:p.stock}):priceChanged?t.price_changed:'';
      if(message) row.append(el('p',message,'line-problem'));
      fragment.append(row);
      total+=amount;
      boxes+=l.boxes;
      pieces+=l.size*l.boxes;
    }
    list.replaceChildren(fragment);
    document.getElementById('empty').hidden=lines.length>0;
    document.getElementById('cart-total').hidden=!lines.length;
    document.getElementById('summary').textContent=C.boxes(boxes)+' · '+pieces+' '+t.pieces;
    document.getElementById('grand').textContent=C.money(total);
    button.disabled=busy||!lines.length||blocked;
    button.textContent=busy?t.confirming:t.confirm;
    button.dataset.lk='t:'+(busy?'confirming':'confirm');
  }
  button.addEventListener('click',async()=>{
    if(busy) return;
    const cart=C.cart();
    if(!cart.lines.length) return;
    const lines=cart.lines.map(l=>({product_id:l.id,size:l.size,boxes:l.boxes,quoted:C.products.has(l.id)?C.price(C.products.get(l.id),l.size):l.cents}));
    busy=true;
    err.hidden=true;
    render();
    let complete=false;
    try{
      let send=(url,opts)=>fetch(url,opts);
      if(window.TenantSDK){await TenantSDK.ready;send=(url,opts)=>TenantSDK.fetch(url,opts);}
      const res=await send('api/precommandes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestKey:cart.key,lines})});
      const result=await res.json();
      if(!res.ok||!result.success){
        issues=Array.isArray(result.issues)?result.issues:[];
        for(const i of issues){
          const p=C.products.get(i.id);
          if(!i.live) C.products.delete(i.id);
          else if(p){p.stock=i.stock;p['price'+i.size+'_cents']=i.price;}
        }
        notice(issues.length?(issues.some(i=>i.price!==i.quoted&&i.live)?t.price_changed:t.stock_changed):(result.error||t.retry));
        return;
      }
      complete=true;
      try{
        if(result.guest) C.remember({reference:result.reference,token:result.token});
        if(C.cart().key===cart.key) C.save([]);
      }catch{}
      window.location.assign(new URL('confirmation/'+encodeURIComponent(result.token),document.baseURI).href);
    }catch{notice(t.retry);}finally{if(!complete){busy=false;render();}}
  });
  window.addEventListener('cartchanged',render);
  window.addEventListener('pageshow',()=>{busy=false;render();});
  render();
})();