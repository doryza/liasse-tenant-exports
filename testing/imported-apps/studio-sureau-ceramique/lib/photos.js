const {invalide,verifierImage} = require('./modules');
module.exports = function(services) {
  let generation = false;
  async function limiter(promise,ms) {
    let timer;
    try {
      return await Promise.race([promise,new Promise((_,reject)=>{ timer=setTimeout(()=>reject(invalide('Le service de photographie tarde à répondre. Réessayez plus tard.',504)),ms); })]);
    } finally { clearTimeout(timer); }
  }
  function erreur(e) {
    if (e.status === 429 || e.statusCode === 429) return invalide('Le service reçoit trop de demandes. Patientez avant de réessayer.',429);
    if (e.status === 504) return e;
    return invalide('Le service de photographie n’a pas abouti. Réessayez ou utilisez une adresse d’image HTTPS.',502);
  }
  async function televerser(body) {
    const data = body.data;
    if (typeof data !== 'string' || data.length>3000000 || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data)) throw invalide('Choisissez une image JPEG, PNG ou WebP de moins de 2 Mo.');
    if (!services.media?.uploader || typeof services.media.uploader.upload !== 'function') throw invalide('L’hébergement des images est indisponible. Utilisez une adresse HTTPS.',503);
    try {
      const r = await limiter(services.media.uploader.upload(data,{folder:'portfolio-ceramique',resource_type:'image',allowed_formats:['jpg','jpeg','png','webp']}),45000);
      if (!r?.secure_url) throw new Error();
      return verifierImage(r.secure_url);
    } catch (e) { throw erreur(e); }
  }
  async function generer(body) {
    const prompt = String(body.prompt || '').trim();
    if (prompt.length<8 || prompt.length>1600) throw invalide('Décrivez la photographie en 8 à 1 600 caractères.');
    if (!services.ai || typeof services.ai.generateImage !== 'function') throw invalide('La génération est indisponible. Importez plutôt une photo.',503);
    if (generation) throw invalide('Une photographie est déjà en cours de génération. Attendez sa fin.',429);
    generation = true;
    try {
      const job = Promise.resolve(services.ai.generateImage(prompt+' Photographie de céramique fictive, lumière latérale diffuse, plâtre grège, couleurs naturelles, sans texte ni logo.',{aspectRatio:'4:3'})).finally(()=>{generation=false;});
      const url = await limiter(job,120000);
      if (!url) throw new Error();
      return verifierImage(url);
    } catch (e) {
      if (e.status !== 504) generation=false;
      throw erreur(e);
    }
  }
  return {televerser,generer};
};