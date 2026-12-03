(()=>{
  const t=JSON.parse(document.getElementById('ui-copy').textContent);
  function el(tag,text,cls) {
    const node=document.createElement(tag);
    if (text!==undefined) node.textContent=text;
    if (cls) node.className=cls;
    return node;
  }
  function date(day) {return new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/London'}).format(new Date(day+'T12:00:00Z'));}
  function time(h) {return Number(h)+':00–'+(Number(h)+1)+':00';}
  function summary(s) {return s.room+' · '+date(s.day)+' · '+time(s.start_hour)+' · '+t.zone;}
  function strip(host,label,s) {
    const band=el('div',undefined,'transfer');
    band.append(el('b',label),el('span',s.room+' · '+time(s.start_hour)));
    host.replaceChildren(band);
  }
  class Board {
    constructor(root,onPick,onDay) {
      this.root=root;
      this.onPick=onPick;
      this.onDay=onDay;
      this.day=root.querySelector('[data-shown]')?.dataset.shown||'';
      this.current=null;
      this.selected=null;
      this.seq=0;
      this.busy=false;
      this.active=true;
      this.latest='';
      root.addEventListener('click',e=>{
        const b=e.target.closest('button');
        if (!b||this.busy||!this.active) return;
        if (b.dataset.day) { this.load(b.dataset.day,true); return; }
        if (!b.dataset.slot||b.disabled||b.closest('.table-frame[inert]')) return;
        const s={id:Number(b.dataset.slot),day:b.dataset.date,room:b.dataset.room,start_hour:Number(b.dataset.hour)};
        this.mark(s.id);
        this.onPick(s);
      });
      setInterval(()=>{if(this.active&&!this.busy&&!this.loading&&!document.hidden) this.load(this.day);},12000);
      window.addEventListener('pageshow',e=>{if(e.persisted&&this.active&&!this.busy&&!this.loading) this.load(this.day);});
    }
    mark(id) {this.selected=id;this.paint();}
    paint() {
      this.root.querySelectorAll('.cell').forEach(b=>{
        const id=Number(b.dataset.slot);
        const orig=b.dataset.state;
        const state=id&&id===this.current?'current':id&&id===this.selected&&orig==='open'?'selected':orig;
        b.className='cell '+state;
        b.disabled=orig!=='open'||state==='current'||this.busy;
        b.setAttribute('aria-pressed',String(state==='selected'));
        b.setAttribute('aria-label',b.dataset.room+', '+time(b.dataset.hour)+', '+t[state]);
        const label=b.querySelector('.state-label');
        label.textContent=t[state];
        label.dataset.lk='t:'+state;
        b.querySelector('.cell-glyph').textContent=state==='open'?'+':state==='selected'?'✓':'−';
      });
    }
    async load(day,manual=false) {
      const ticket=++this.seq;
      this.loading=true;
      this.root.setAttribute('aria-busy','true');
      const message=this.root.nextElementSibling;
      const frame=this.root.querySelector('.table-frame');
      if (frame&&manual&&day!==this.day) {
        frame.setAttribute('inert','');
        frame.style.opacity='0.6';
      }
      try {
        const response=await fetch('api/board?day='+encodeURIComponent(day||''),{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if (!response.ok) throw new Error();
        const data=await response.json();
        if (ticket!==this.seq||!this.active) return false;
        const changed=this.day!==data.day;
        this.day=data.day;
        if (changed) { this.selected=null; this.onDay?.(data.day); }
        if (data.html!==this.latest||!this.root.firstElementChild) {
          const focused=document.activeElement;
          const focusKey=this.root.contains(focused)?(focused.dataset.day?'[data-day="'+focused.dataset.day+'"]':focused.dataset.slot?'[data-slot="'+focused.dataset.slot+'"]':null):null;
          this.root.innerHTML=data.html;
          this.latest=data.html;
          this.paint();
          if (focusKey) this.root.querySelector(focusKey)?.focus({preventScroll:true});
        }
        if (message?.classList.contains('board-error')) message.replaceChildren();
        if (manual) this.root.querySelector('[data-day="'+data.day+'"]')?.focus({preventScroll:true});
        return true;
      } catch {
        if (ticket===this.seq&&this.active&&message?.classList.contains('board-error')) {
          const retry=el('button',t.retry);
          retry.type='button';
          retry.dataset.lk='t:retry';
          retry.onclick=()=>this.load(day,true);
          message.replaceChildren(document.createTextNode(t.hoursFailed+' '),retry);
        }
        return false;
      } finally {
        if (ticket===this.seq) {
          if (frame?.hasAttribute('inert')) {
            frame.removeAttribute('inert');
            frame.style.removeProperty('opacity');
          }
          this.loading=false;
          this.root.removeAttribute('aria-busy');
        }
      }
    }
  }
  window.Callboard={Board,strip,summary,date,time,el,t};
})();