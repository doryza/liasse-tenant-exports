function reservationForm(){const form=document.getElementById('reserve-form');
if(!form) return;
const button=document.getElementById('reserve-btn');
const label=button.querySelector('span');
const original=label.textContent;
form.addEventListener('submit',event=>{if(button.disabled){event.preventDefault();return;}
button.disabled=true;
label.textContent=button.dataset.wait;
});
window.addEventListener('pageshow',()=>{button.disabled=false;
label.textContent=original;
});
}
function copyReceipt(){const btn=document.getElementById('copy-reference');
if(!btn) return;
btn.addEventListener('click',async()=>{const node=document.getElementById('reference');
const status=document.getElementById('copy-status');
try{await navigator.clipboard.writeText(node.textContent.trim());
status.textContent=btn.dataset.ok;
}catch{const range=document.createRange();
range.selectNodeContents(node);
const selection=window.getSelection();
selection.removeAllRanges();
selection.addRange(range);
status.textContent=btn.dataset.fail;
}
});
}
async function startPlatform(){if(!window.TenantSDK) return;
try{await TenantSDK.ready;
TenantSDK.ui.showInstallBanner();
if(!TenantSDK.config?.notifications?.enabled){document.querySelectorAll('[data-push-btn]').forEach(b=>b.hidden=true);return;}
const schedule=()=>{setTimeout(()=>{try{const c=document.getElementById('push-copy');
if(TenantSDK.config.notifications.enabled) TenantSDK.ui.showPushPrompt({title:c.dataset.title,description:c.dataset.detail});
}catch{}},8000);
window.removeEventListener('scroll',schedule);
window.removeEventListener('pointerdown',schedule);
window.removeEventListener('keydown',schedule);
};
window.addEventListener('scroll',schedule,{once:true,passive:true});
window.addEventListener('pointerdown',schedule,{once:true,passive:true});
window.addEventListener('keydown',schedule,{once:true});
}catch{}
}
reservationForm();
copyReceipt();
if(document.readyState==='complete') startPlatform();
else window.addEventListener('load',startPlatform,{once:true});