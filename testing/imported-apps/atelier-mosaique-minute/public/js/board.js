(()=>{let pending=false;
async function refresh(){if(document.hidden||pending) return;
pending=true;
try{const res=await fetch('api/disponibilites',{cache:'no-store'});
if(!res.ok) return;
const data=await res.json();
for(const w of data.seances){
for(const svg of document.querySelectorAll('[data-sample="'+w.id+'"]')){
for(const g of svg.querySelectorAll('[data-seat]')) g.classList.toggle('taken',w.occupied.includes(Number(g.dataset.seat)));
const link=svg.closest('a');
const title=document.querySelector('#seance-'+w.id+' h3');
if(link&&title) link.setAttribute('aria-label',title.textContent+' · '+w.free+(w.free<=1?' place libre':' places libres'));
}
for(const c of document.querySelectorAll('[data-count="'+w.id+'"]')){c.querySelector('b').textContent=w.free;
const label=c.querySelector('span');
label.textContent=w.free<=1?c.dataset.one:c.dataset.many;
const compact=label.dataset.lk.includes('short_');
label.dataset.lk='t:'+(compact?'short_':'free_')+(w.free<=1?'one':'many');
}
const action=document.querySelector('[data-action-for="'+w.id+'"]');
if(action){action.querySelector('a').hidden=!w.free;
action.querySelector('.full').hidden=!!w.free;
}
}
}catch{}finally{pending=false;}
}
setInterval(refresh,10000);
window.addEventListener('pageshow',refresh);
document.addEventListener('visibilitychange',refresh);
})();