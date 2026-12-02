const {fault}=require('./register');
const {goodImage}=require('./catalog');
async function timebox(job,ms){
 let timer;
 try{return await Promise.race([job,new Promise((_,reject)=>{timer=setTimeout(()=>reject(fault(504,'image_failed')),ms);})]);}
 finally{clearTimeout(timer);}
}
async function media(services,body,generate){
 try{
  let url;
  if(generate){
   const prompt=typeof body.prompt==='string'?body.prompt.trim():'';
   if(!prompt||prompt.length>600) throw fault(422,'invalid');
   url=await timebox(services.ai.generateImage(prompt+'. Ink line illustration on white paper. No text overlays. No people.',{aspectRatio:'4:3'}),110000);
  }else{
   const data=body.data;
   if(typeof data!=='string'||data.length>2796300||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)) throw fault(422,'image_bad');
   if(!services.media||!services.media.uploader||typeof services.media.uploader.upload!=='function') throw fault(503,'image_failed');
   const result=await timebox(services.media.uploader.upload(data,{folder:'desk-illustrations',allowed_formats:['png','jpg','jpeg','webp']}),45000);
   url=result.secure_url;
  }
  if(!url||!goodImage(url)) throw fault(502,'image_failed');
  return url;
 }catch(e){
  if(e.http) throw e;
  throw fault(Number(e.status)===429?429:502,'image_failed');
 }
}
module.exports={media};