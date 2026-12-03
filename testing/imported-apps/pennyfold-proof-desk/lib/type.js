const files = {'fraunces-semibold.woff2':['fraunces','files/fraunces-latin-600-normal.woff2'],'fraunces-italic.woff2':['fraunces','files/fraunces-latin-600-italic.woff2'],'plex-regular.woff2':['ibm-plex-sans','files/ibm-plex-sans-latin-400-normal.woff2'],'plex-medium.woff2':['ibm-plex-sans','files/ibm-plex-sans-latin-500-normal.woff2'],'fraunces-license.txt':['fraunces','LICENSE'],'plex-license.txt':['ibm-plex-sans','LICENSE']};
module.exports = function(services) {
  const pending = new Map();
  const pause = new Map();
  async function acquire(name) {
    const saved = await services.db.get('SELECT bytes FROM type_assets WHERE name=$1',[name]);
    if (saved) return Buffer.from(saved.bytes,'base64');
    if ((pause.get(name) || 0)>Date.now()) throw new Error('Try later');
    const [family,path] = files[name];
    const response = await services.fetch('https://cdn.jsdelivr.net/npm/@fontsource/'+family+'@5/'+path,{signal:AbortSignal.timeout(6000)});
    if (!response.ok) throw new Error('Font unavailable');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length>350000 || (name.endsWith('.woff2') && bytes.toString('ascii',0,4)!=='wOF2')) throw new Error('Invalid font asset');
    await services.db.run('INSERT INTO type_assets (name,bytes) VALUES ($1,$2) ON CONFLICT (name) DO NOTHING',[name,bytes.toString('base64')]);
    return bytes;
  }
  return async function(req,res) {
    const name = req.params.name;
    if (!Object.prototype.hasOwnProperty.call(files,name)) return res.status(404).end();
    try {
      if (!pending.has(name)) pending.set(name,acquire(name));
      const bytes = await pending.get(name);
      res.set('Cache-Control','public,max-age=31536000,immutable');
      res.type(name.endsWith('.txt') ? 'text/plain' : 'font/woff2').send(bytes);
    } catch {
      pause.set(name,Date.now()+60000);
      res.set('Retry-After','60').status(503).end();
    } finally { pending.delete(name); }
  };
};