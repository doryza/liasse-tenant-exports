(()=>{
  const t=JSON.parse(document.getElementById('words').textContent);
  const root=new URL(document.baseURI).pathname;
  const store='merle:'+root;
  let draft={lines:[],troupe:'',choices:{},token:''};
  try {Object.assign(draft,JSON.parse(localStorage.getItem(store)||'{}'));} catch {}
  if(!Array.isArray(draft.lines)) draft.lines=[];
  if(!draft.choices||typeof draft.choices!=='object') draft.choices={};
  function count(){return draft.lines.reduce((a,l)=>a+(Number(l.qty)||0),0);}
  function save(changed=true){
    if(changed) draft.token='';
    try {localStorage.setItem(store,JSON.stringify(draft));} catch {window.alert(t.notStored);return false;}
    document.getElementById('bag-count').textContent=count();
    return true;
  }
  function cookie(k,v){document.cookie='mer_'+k+'='+encodeURIComponent(v)+'; Path='+root+'; SameSite=Lax; Max-Age=31536000';}
  const sdk=async()=>{if(!window.TenantSDK) throw new Error(t.network);await TenantSDK.ready;return TenantSDK;};
  async function api(url,opt={},authed=false){
    const client=authed?await sdk():null;
    const options={...opt,headers:{'Content-Type':'application/json',...(opt.headers||{})}};
    const response=client?await client.fetch(url,options):await fetch(url,options);
    const data=await response.json().catch(()=>({}));
    if(!response.ok) throw Object.assign(new Error(response.status===401?t.signAgain:data.error||t.failed),{conflicts:data.conflicts||[]});
    return data;
  }
  window.Merle={t,draft,save,count,cookie,api,sdk,root};
  document.getElementById('bag-count').textContent=count();
  const filters=document.getElementById('filters');
  if(filters){
    const pickup=filters.elements.namedItem('pickup'),due=filters.elements.namedItem('due');
    function updateDates(){
      due.min=pickup.value>pickup.min?pickup.value:pickup.min;
      pickup.required=due.required=Boolean(pickup.value||due.value);
    }
    for(const field of filters.querySelectorAll('[data-date]')){
      field.addEventListener('input',updateDates);
      field.addEventListener('change',updateDates);
    }
    updateDates();
  }
  for(const c of document.querySelectorAll('[data-card]')){
    const id=Number(c.dataset.card),input=c.querySelector('input'),ack=c.querySelector('.ack'),buttons=[...c.querySelectorAll('[data-size]')];
    const add=c.querySelector('[data-add]'),display=c.querySelector('[data-current]');
    const decrease=c.querySelector('[data-delta="-1"]'),increase=c.querySelector('[data-delta="1"]');
    const limit=b=>Number(b.dataset.limit)||0;
    const stocked=buttons.filter(b=>limit(b)>0);
    for(const b of buttons) b.disabled=limit(b)<=0;
    const picked=draft.choices[id]||{};
    let current=stocked.find(b=>b.dataset.size===picked.size)||stocked[0];
    const matches=(line,size)=>Number(line.costume_id)===id&&line.size===size;
    function remaining(){
      if(!current) return 0;
      const size=current.dataset.size;
      const used=draft.lines.reduce((sum,line)=>sum+(matches(line,size)?Math.max(0,Number(line.qty)||0):0),0);
      return Math.max(0,Math.floor(limit(current)-used));
    }
    function updateStepper(max){
      const value=input.valueAsNumber;
      decrease.disabled=max===0||!(value>1);
      increase.disabled=max===0||value>=max;
    }
    function update(qty=input.valueAsNumber){
      for(const b of buttons) b.setAttribute('aria-pressed',String(b===current));
      display.textContent=current?.dataset.size||'—';
      const max=remaining();
      input.min=max>0?1:0;
      input.max=max;
      input.value=max>0?Math.min(max,Math.max(1,Math.trunc(qty)||1)):0;
      input.disabled=add.disabled=max===0;
      updateStepper(max);
      if(current) draft.choices[id]={size:current.dataset.size,qty:input.value};
      return max;
    }
    ack.textContent=update(Number(picked.qty))?'':t.unavailable;
    for(const b of stocked) b.onclick=()=>{current=b;ack.textContent=update()?'':t.unavailable;save(false);};
    input.oninput=()=>{
      if(!current) return;
      updateStepper(remaining());
      draft.choices[id].qty=input.value;
      save(false);
    };
    for(const b of [decrease,increase]) b.onclick=()=>{
      update((Math.trunc(input.valueAsNumber)||0)+Number(b.dataset.delta));
      save(false);
    };
    add.onclick=()=>{
      const max=remaining();
      if(!max){update();ack.textContent=t.unavailable;return;}
      const qty=input.valueAsNumber;
      if(!input.reportValidity()||!Number.isInteger(qty)||qty<1){ack.textContent=t.invalidLines;return;}
      if(qty>max){update();ack.textContent=t.freeCount+' : '+max+' · '+t.wanted+' : '+qty;return;}
      const size=current.dataset.size,line=draft.lines.find(l=>matches(l,size));
      if(line) line.qty=Math.max(0,Number(line.qty)||0)+qty;
      else draft.lines.push({costume_id:id,size,qty,title:c.querySelector('h3').textContent});
      ack.textContent='';
      update();
      if(save()) ack.textContent=t.added+' · '+size+' × '+qty;
    };
  }
  for(const b of document.querySelectorAll('[data-copy]')) b.onclick=async()=>{try {await navigator.clipboard.writeText(document.querySelector('[data-reference]').dataset.reference);b.textContent=t.copied;}catch {b.textContent=t.copyFail;}};
  async function privateReceipt(client){
    const page=document.querySelector('[data-confirmation]');
    if(!page||document.querySelector('[data-reference]')||!client.auth.isLoggedIn()) return;
    const holder=document.getElementById('receipt');
    try {const r=await client.fetch('api/my-loans/'+page.dataset.confirmation+'/slip');if(!r.ok) throw new Error(r.status===401?t.signAgain:t.missing);holder.innerHTML=await r.text();document.getElementById('receipt-tools').hidden=false;} catch(e){holder.textContent=e.message||t.network;}
  }
  async function start(){
    try {
      const client=await sdk();
      client.ui.showInstallBanner();
      if(client.config?.notifications?.enabled){
        const schedule=()=>setTimeout(()=>{try {client.ui.showPushPrompt();}catch {}},800);
        document.addEventListener('pointerup',schedule,{once:true});
        document.addEventListener('keydown',schedule,{once:true});
      } else for(const btn of document.querySelectorAll('[data-push-btn]')) btn.hidden=true;
      for(const btn of document.querySelectorAll('[data-signout]')) btn.onclick=async()=>{await client.auth.logout();location.assign('.');};
      await privateReceipt(client);
    } catch {}
  }
  if(document.readyState==='complete') start();else window.addEventListener('load',start,{once:true});
})();