const copyButton = document.getElementById('copy-link');
if (copyButton) {
  let timer;
  copyButton.addEventListener('click',async ()=>{
    const link = new URL(window.location.href);
    link.search='';
    link.hash='';
    const manual = document.getElementById('manual-copy');
    try {
      await navigator.clipboard.writeText(link.href);
      manual.hidden=true;
      const confirm = document.getElementById('copy-confirm');
      confirm.hidden=false;
      clearTimeout(timer);
      timer=setTimeout(()=>{confirm.hidden=true;},3000);
    } catch {
      manual.hidden=false;
      const field = document.getElementById('permalink');
      field.value=link.href;
      field.focus();
      field.select();
    }
  });
}