window.AdminMedia=function(container,input,lock){
  const file=document.createElement('input');
  file.type='file';
  file.accept='image/jpeg,image/png,image/webp';
  file.setAttribute('aria-label','Importer une photographie');
  const prompt=document.createElement('input');
  prompt.type='text';
  prompt.maxLength=1200;
  prompt.placeholder='Six cannelés dans une boîte bleue ouverte';
  prompt.setAttribute('aria-label','Description de la photo à générer');
  const generate=document.createElement('button');
  generate.type='button';
  generate.className='abtn';
  generate.textContent='Générer une photo';
  const message=document.createElement('small');
  message.setAttribute('role','status');
  const panel=document.createElement('details');
  const title=document.createElement('summary');
  title.textContent='Importer ou générer une photo';
  panel.append(title,file,prompt,generate,message);
  container.append(panel);
  function busy(on){file.disabled=generate.disabled=on;lock(on);}
  async function uploadImage(blob){
    if(!['image/jpeg','image/png','image/webp'].includes(blob.type)||blob.size>12000000) throw new Error('Choisissez une photo JPEG, PNG ou WebP de moins de 12 Mo.');
    const image=new Image();
    const url=URL.createObjectURL(blob);
    try{
      image.src=url;
      await image.decode();
      const canvas=document.createElement('canvas');
      let scale=Math.min(1,1200/Math.max(image.naturalWidth,image.naturalHeight));
      for(let i=0;i<9;i++){
        canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));
        canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
        const ctx=canvas.getContext('2d');
        ctx.fillStyle='#F8F5ED';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL('image/jpeg',.83);
        if(data.length<88000) return data;
        scale*=.8;
      }
      throw new Error('Réduisez les dimensions de la photo avant de la réimporter.');
    }finally{URL.revokeObjectURL(url);}
  }
  async function request(path,body){
    const res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await res.json();
    if(!res.ok||!data.imageUrl){message.textContent=data.error||'La photo n’a pas pu être préparée.';return;}
    input.value=data.imageUrl;
    message.textContent='Photo prête. Enregistrez la modification pour l’appliquer.';
  }
  file.addEventListener('change',async()=>{
    if(!file.files[0]) return;
    busy(true);
    message.textContent='Préparation de la photo…';
    try{await request('api/admin/upload',{data:await uploadImage(file.files[0])});}catch{message.textContent='Import impossible. Essayez une photo JPEG, PNG ou WebP de moins de 12 Mo.';}finally{busy(false);}
  });
  generate.onclick=async()=>{
    if(prompt.value.trim().length<4){message.textContent='Décrivez la photo en quelques mots.';prompt.focus();return;}
    busy(true);
    message.textContent='Génération de la photo en cours…';
    try{await request('api/admin/generate-image',{prompt:prompt.value.trim()});}catch{message.textContent='La génération n’a pas abouti. Réessayez ou importez une photo.';}finally{busy(false);}
  };
};