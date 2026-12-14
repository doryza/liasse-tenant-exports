'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const root=require('node:path').resolve(__dirname,'../testing/imported-apps/promodollars');
const attach=require(root+'/lib/shop');
const command='https://order.command.restaurant/promo-partners';
const v='a'.repeat(64), token='b'.repeat(64),code='c'.repeat(64);
const loginCookie='__Host-pd-login',sessionCookie='__Host-pd-shop';
const uuid=crypto.randomUUID();
function setup(extra={}) {
  const methods={},calls=[],queue=[];
  const router={get:(k,v)=>methods['GET '+k]=v,post:(k,v)=>methods['POST '+k]=v};
  const services={
    crypto:{randomBytes:n=>{assert.equal(n,32);return v},sha256:t=>crypto.createHash('sha256').update(t).digest('hex')},
    fetch:async (url,opts)=>{
      calls.push({url,...opts});
      const next=queue.shift();
      if(!next || next instanceof Error) throw next||new Error('Unexpected request');
      return { status:next[0],json:async()=>next[1] };
    },...extra
  };
  attach({router,services,tenantPath:(req,target)=>(req.prefix||'')+target});
  async function run(path,{method=path==='/api/shop/catalog'||path==='/shop/login'?'GET':'POST',
    body={},query={},cookies={},prefix='',headers={},json=true}={}) {
    const h={Host:'promodollars.ca',Origin:'https://promodollars.ca','Sec-Fetch-Site':'same-origin','X-Promo-Shop':'1',...headers};
    const req={method,body,query,cookies,prefix,get:key=>h[key],is:()=>json};
    const out={cookies:{},cleared:{},status:200};
    const res={set:h=>out.headers=h,redirect:(s,u)=>{out.status=s;out.url=u;},status:s=>{out.status=s;return res;},
      json:d=>out.data=d,clearCookie:(name,options)=>out.cleared[name]=options,cookie:(name,value,options)=>out.cookies[name]={value,...options}};
    await methods[method+' '+path](req,res);
    assert.equal(out.headers['Cache-Control'],'private, no-store');
    return out;
  }
  return {run,calls,queue};
}
test('production host and login challenge pin audience and language; no cookies on shared hosts',async()=>{
  const {run}=setup();
  const login=await run('/shop/login',{query:{lang:'en',return:'https://elsewhere.invalid'}});
  assert.deepEqual(login.cookies[loginCookie],{value:v,path:'/',httpOnly:true,secure:true,sameSite:'lax',maxAge:1320000});
  assert.equal(login.url,command+'/connect?challenge='+crypto.createHash('sha256').update(v).digest('hex')+'&lng=en');
  for(const extra of [{headers:{Host:'liasse.tech'}},{prefix:'/pwa/promodollars'},{headers:{Host:'promodollars.ca.evil'}}]){
    const r=await run('/shop/login',extra);
    assert.equal(r.url,'https://promodollars.ca/shop/login?lang=fr');
    assert.deepEqual(r.cookies,{});
  }
});
test('require trusted origin, dedicated header, JSON writes, browser proof, valid callback code',async()=>{
  const {run,calls}=setup();
  for(const extra of [{headers:{Host:'liasse.tech'}},{prefix:'/pwa/promodollars'},{headers:{Origin:'https://other.promodollars.ca'}},
    {headers:{'X-Promo-Shop':undefined}},{headers:{Origin:undefined}},{headers:{'Sec-Fetch-Site':'same-site'}},{json:false}]){
    assert.equal((await run('/api/shop/token',{body:{code},cookies:{[loginCookie]:v},...extra})).status,403);
  }
  assert.equal((await run('/api/shop/token',{body:{code,verifier:v}})).status,400);
  assert.equal((await run('/api/shop/token',{body:{code:'bad'},cookies:{[loginCookie]:v}})).status,400);
  assert.equal((await run('/api/shop/pass',{body:{passId:uuid,provider:'qr'},headers:{Authorization:'Bearer '+token}})).status,401);
  assert.equal(calls.length,0);
});
test('only verifier + code reach Command, bearer stays in HttpOnly cookie, malformed token rejected',async()=>{
  const {run,calls,queue}=setup();
  queue.push([200,{token,extra:'private'}],[200,{token:'bogus'}]);
  const input={body:{code,consumerId:77},cookies:{[loginCookie]:v,[sessionCookie]:token,crConsumer:'invalid'}};
  const result=await run('/api/shop/token',input);
  assert.deepEqual(result.data,{ok:true});
  assert.equal(result.cleared[loginCookie].secure,true);
  assert.deepEqual(result.cookies[sessionCookie],{value:token,path:'/',httpOnly:true,secure:true,sameSite:'lax',maxAge:43200000});
  assert.equal(calls[0].url,command+'/token');
  assert.deepEqual(JSON.parse(calls[0].body),{code,verifier:v});
  assert.deepEqual(calls[0].headers,{Accept:'application/json','Content-Type':'application/json'});
  assert.equal(calls[0].redirect,'error');
  const bad=await run('/api/shop/token',input);
  assert.equal(bad.status,503);
  assert.deepEqual(bad.cookies,{});
});
test('catalog supports public use, private balance and expiry fallback without leaking stale cookies',async()=>{
  const {run,calls,queue}=setup();
  const cookies={[sessionCookie]:token};
  queue.push([200,{offers:[]}],[200,{availableCents:5500}],[401,{error:'account_required'}],[200,{offers:[]}]);
  assert.deepEqual((await run('/api/shop/catalog',{headers:{Origin:undefined}})).data,{offers:[]});
  assert.equal(calls[0].url,command+'/shop/catalog?lng=fr');
  assert.equal(calls[0].headers.Authorization,undefined);
  assert.equal(calls[0].method,'GET');
  assert.equal((await run('/api/shop/catalog',{cookies})).data.availableCents,5500);
  assert.equal(calls[1].headers.Authorization,'Bearer '+token);
  const expired=await run('/api/shop/catalog',{cookies});
  assert.deepEqual(expired.data,{offers:[]});
  assert.equal(expired.cleared[sessionCookie].path,'/');
  assert.equal(calls[3].headers.Authorization,undefined);
});
test('exchange and pass bodies are scoped to a member from a host-only cookie; no caller-owned price/identity',async()=>{
  const {run,calls,queue}=setup();
  const cookies={[sessionCookie]:token,crConsumer:'unknown'};
  queue.push([200,{id:uuid}],[200,{url:'data:...'}],[409,{error:'insufficient_balance',token}]);
  const body={requestId:uuid,offerId:uuid,passId:uuid,provider:'qr',consumerId:4,amount:42};
  await run('/api/shop/exchange',{cookies,body,query:{lang:'en'}});
  assert.equal(calls[0].url,command+'/shop/exchange?lng=en');
  assert.deepEqual(JSON.parse(calls[0].body),{requestId:uuid,offerId:uuid});
  assert.deepEqual(calls[0].headers,{Accept:'application/json','Content-Type':'application/json',Authorization:'Bearer '+token});
  await run('/api/shop/pass',{cookies,body});
  assert.deepEqual(JSON.parse(calls[1].body),{passId:uuid,provider:'qr'});
  assert.equal((await run('/api/shop/pass',{cookies,body:{...body,provider:'unknown'}})).status,400);
  const failure=await run('/api/shop/exchange',{cookies,body});
  assert.equal(failure.status,409);
  assert.deepEqual(failure.data,{error:'insufficient_balance'});
  assert.equal(calls.length,3);
});
test('logout forgets both secrets even on upstream outage, never relays server details',async()=>{
  const {run,calls,queue}=setup();
  const cookies={[sessionCookie]:token};
  queue.push([204],new Error('sensitive'));
  assert.deepEqual((await run('/api/shop/logout',{cookies})).data,{ok:true});
  assert.equal(calls[0].url,command+'/disconnect');
  assert.equal(calls[0].headers.Authorization,'Bearer '+token);
  const failed=await run('/api/shop/logout',{cookies});
  assert.equal(failed.status,503);
  assert.deepEqual(failed.data,{error:'unavailable'});
  assert.equal(failed.cleared[sessionCookie].secure,true);
  assert.equal(failed.cleared[loginCookie].secure,true);
});
test('local test dependency injection requires BOTH loopback origins',async()=>{
  const test=setup({shopOrigin:'http://127.0.0.1:4782',shopCommandOrigin:'http://127.0.0.1:4783'});
  const login=await test.run('/shop/login',{headers:{Host:'127.0.0.1:4782'}});
  assert.equal(login.cookies['local-pd-login'].secure,false);
  assert.ok(login.url.startsWith('http://127.0.0.1:4783/promo-partners/connect?'));
  const denied=setup({shopOrigin:'http://127.0.0.1:4782',shopCommandOrigin:'https://elsewhere.test'});
  assert.equal((await denied.run('/shop/login',{headers:{Host:'127.0.0.1:4782'}})).url,'https://promodollars.ca/shop/login?lang=fr');
});
