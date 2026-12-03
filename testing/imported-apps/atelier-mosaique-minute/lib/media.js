const {fail}=require('./program');
async function limited(promise,ms){let timer;
try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),ms);})]);}
finally{clearTimeout(timer);}
}
async function upload(services,body){const data=body.data;
if(typeof data!=='string'||data.length>2600000||!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(data)) fail(400,'Choisissez une image JPEG, PNG ou WebP de moins de 1,8 Mo.');
if(typeof services.media?.uploader?.upload!=='function') fail(503,'Le dépôt d’images est indisponible. Vous pouvez utiliser une adresse HTTPS.');
try{const result=await limited(services.media.uploader.upload(data,{folder:'motifs',allowed_formats:['jpg','jpeg','png','webp']}),30000);
if(!result?.secure_url) throw new Error('missing');
return result.secure_url;
}catch{fail(503,'L’image n’a pas pu être déposée. Réessayez ou utilisez son adresse HTTPS.');}
}
async function generate(services,body){const prompt=String(body.prompt||'').trim();
if(!prompt||prompt.length>1000) fail(400,'Décrivez l’objet en 1 à 1 000 caractères.');
try{const result=await limited(services.ai.generateImage(prompt+' Vue orthogonale, lumière diffuse de gauche, émaux mats sur crème. Sans texte ni personne.',{aspectRatio:'4:3'}),90000);
if(typeof result!=='string'||!result.startsWith('https://')) throw new Error('missing');
return result;
}catch{fail(503,'La création d’image n’a pas abouti. Réessayez plus tard ou choisissez un fichier.');}
}
module.exports={upload,generate};