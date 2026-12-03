const root='https://raw.githubusercontent.com/google/fonts/main/ofl/';
const assets={'barlow.ttf':'barlowcondensed/BarlowCondensed-Bold.ttf','plex.ttf':'ibmplexsans/IBMPlexSans%5Bwdth,wght%5D.ttf','barlow-license.txt':'barlowcondensed/OFL.txt','plex-license.txt':'ibmplexsans/OFL.txt'};
module.exports=function(services) {
  const cache=new Map();
  return async function(req,res) {
    const key=req.params.file;
    if (!Object.hasOwn(assets,key)) return res.sendStatus(404);
    try {
      if (!cache.has(key)) cache.set(key,(async()=>{
        const response=await services.fetch(root+assets[key],{signal:AbortSignal.timeout(7000)});
        if (!response.ok) throw new Error('Font source unavailable');
        return new Uint8Array(await response.arrayBuffer());
      })());
      const bytes=await cache.get(key);
      res.set('Cache-Control','public, max-age=604800');
      res.type(key.endsWith('.txt')?'text/plain':'font/ttf');
      res.end(bytes);
    } catch {
      cache.delete(key);
      res.set('Retry-After','60').status(503).end();
    }
  };
};