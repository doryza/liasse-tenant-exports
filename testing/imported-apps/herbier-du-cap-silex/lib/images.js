const {problem,validImage} = require('./modules');
function providerFailure(error,action) {
  const code = Number(error && (error.status || error.statusCode));
  if (code===429) return problem('Trop de demandes. Attendez un moment avant de réessayer.',429);
  if (code===408 || code===504 || (error && error.name==='TimeoutError')) return problem('Le service a mis trop de temps à répondre. Revenez au dessin avant de réessayer.',504);
  return problem(action+' sans résultat. Réessayez ou indiquez l’adresse HTTPS d’une illustration.',502);
}
async function upload(services,body) {
  const value = body && body.data;
  if (typeof value!=='string' || value.length>2200000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value)) throw problem('Choisissez une image JPEG, PNG ou WebP de moins de 1,5 Mo.');
  if (!services.media || !services.media.uploader || typeof services.media.uploader.upload!=='function') throw problem('Le dépôt d’images est indisponible. Utilisez une adresse HTTPS.',503);
  try {
    const result = await services.media.uploader.upload(value,{folder:'planches',allowed_formats:['png','jpg','jpeg','webp']});
    if (!result || !result.secure_url || !validImage(result.secure_url)) throw new Error();
    return result.secure_url;
  } catch (e) { throw providerFailure(e,'Dépôt'); }
}
async function generate(services,body) {
  const prompt = typeof body?.prompt==='string' ? body.prompt.trim() : '';
  if (prompt.length<5 || prompt.length>1500) throw problem('Décrivez le spécimen en 5 à 1 500 caractères.');
  if (!services.ai || typeof services.ai.generateImage!=='function') throw problem('La génération est indisponible. Déposez plutôt un dessin.',503);
  try {
    const image = await services.ai.generateImage(prompt+' — Planche botanique sur fond uni blanc, tige isolée, trait fin à l’encre vert sombre et lavis légers. Sans texte, sans numéro, sans bride, sans personne.',{aspectRatio:body.aspectRatio==='3:2'?'3:2':'4:3'});
    if (typeof image!=='string' || !image || !validImage(image)) throw new Error();
    return image;
  } catch (e) { throw providerFailure(e,'Génération'); }
}
module.exports = {upload,generate};