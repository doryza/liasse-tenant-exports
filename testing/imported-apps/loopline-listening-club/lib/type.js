const root = 'https://raw.githubusercontent.com/google/fonts/main/ofl/';
const sources = {'archivo.ttf':'archivoblack/ArchivoBlack-Regular.ttf','plex.ttf':'ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf','archivo-license.txt':'archivoblack/OFL.txt','plex-license.txt':'ibmplexsans/OFL.txt'};
module.exports = function typeService(services) {
  const waiting = new Map();
  async function obtain(name) {
    const saved = await services.db.get('SELECT encoded FROM type_assets WHERE name=$1',[name]);
    if (saved) return Buffer.from(saved.encoded,'base64');
    const response = await services.fetch(root+sources[name],{signal:AbortSignal.timeout(9000)});
    if (!response.ok) throw new Error('Font source temporarily unavailable');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length>5000000) throw new Error('Unexpected font size');
    await services.db.run('INSERT INTO type_assets (name,encoded) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING',[name,bytes.toString('base64')]);
    return bytes;
  }
  return async function(req,res) {
    const name = req.params.name;
    if (!Object.hasOwn(sources,name)) return res.sendStatus(404);
    try {
      if (!waiting.has(name)) waiting.set(name,obtain(name));
      const data = await waiting.get(name);
      return res.set('Cache-Control','public,max-age=2592000').type(name.endsWith('.ttf') ? 'font/ttf' : 'text/plain').send(data);
    } catch {
      return res.status(503).set('Retry-After','60').send('Typeface unavailable. The page uses its local fallback.');
    } finally {
      waiting.delete(name);
    }
  };
};