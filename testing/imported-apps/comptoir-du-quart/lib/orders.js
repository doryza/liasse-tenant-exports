const {fault,validId}=require('./catalogue');
const {reference}=require('./site');
const uuid=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
function normalize(body){
  if(!uuid.test(body.requestKey||'')||!Array.isArray(body.lines)||!body.lines.length||body.lines.length>60) throw fault('Vérifiez le contenu du panier avant de confirmer.');
  const seen=new Set();
  const result=body.lines.map(row=>{
    if(!row||typeof row!=='object') throw fault('Une ligne du panier est illisible.');
    const {product_id,size,boxes,quoted}=row;
    if(!Number.isInteger(product_id)||!validId(product_id)||![4,6].includes(size)||!Number.isInteger(boxes)||boxes<1||boxes>999||!Number.isInteger(quoted)||quoted<1||quoted>1000000) throw fault('Choisissez un format de quatre ou six et un nombre entier de boîtes, de 1 à 999.');
    const key=product_id+':'+size;
    if(seen.has(key)) throw fault('Un même format figure deux fois. Regroupez les boîtes dans une seule ligne.');
    seen.add(key);
    return {product_id,size,boxes,quoted};
  });
  return result.sort((a,b)=>a.product_id-b.product_id||a.size-b.size);
}
const reserve=`WITH basket AS (SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(product_id integer,size integer,boxes integer,quoted integer)),
needs AS (SELECT product_id,SUM(size*boxes)::int AS wanted FROM basket GROUP BY product_id),
locked AS MATERIALIZED (SELECT p.* FROM products p JOIN needs n ON n.product_id=p.id ORDER BY p.id FOR UPDATE OF p),
prices AS (SELECT b.*,p.name,n.wanted,COALESCE(p.stock,0) AS stock,COALESCE(p.active=1 AND p.archived=0,false) AS live,CASE WHEN b.size=4 THEN p.price4_cents ELSE p.price6_cents END AS price FROM basket b JOIN needs n USING(product_id) LEFT JOIN locked p ON p.id=b.product_id),
packed AS (SELECT jsonb_agg(jsonb_build_object('product_id',product_id,'name',name,'size',size,'boxes',boxes,'price',price,'amount',price::bigint*boxes) ORDER BY product_id,size) AS lines,SUM(boxes*price::bigint) AS total,SUM(boxes)::int AS boxes,SUM(size*boxes)::int AS pieces FROM prices HAVING bool_and(live AND stock>=wanted AND price=quoted)),
placed AS (INSERT INTO orders(request_key,fingerprint,receipt_key,user_id,lines,total_cents,box_count,piece_count) SELECT $2,$3,$4,$5,lines,total,boxes,pieces FROM packed ON CONFLICT(request_key) DO NOTHING RETURNING receipt_key,id),
debited AS (UPDATE products p SET stock=p.stock-n.wanted,updated_at=NOW(),version=p.version+1 FROM needs n,placed WHERE p.id=n.product_id RETURNING p.id)
SELECT (SELECT receipt_key FROM placed) AS receipt,(SELECT id FROM placed) AS id,(SELECT count(*) FROM debited) AS changed,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',product_id,'size',size,'stock',stock,'wanted',wanted,'live',live,'price',price,'quoted',quoted)) FROM prices WHERE NOT live OR stock<wanted OR price IS DISTINCT FROM quoted),'[]'::jsonb) AS issues`;
async function place(services,body,user){
  const lines=normalize(body);
  const payload=JSON.stringify(lines);
  const fingerprint=services.crypto.sha256(payload);
  const uid=user?String(user.id):null;
  const row=await services.db.get(reserve,[payload,body.requestKey,fingerprint,services.crypto.randomUUID(),uid]);
  if(row.receipt) return {success:true,token:row.receipt,reference:reference(row.id),guest:!uid};
  const prior=await services.db.get('SELECT id,receipt_key,user_id,fingerprint FROM orders WHERE request_key=$1',[body.requestKey]);
  if(prior){
    if(prior.user_id!==uid||prior.fingerprint!==fingerprint) throw fault('Cette confirmation correspond à un autre panier. Vérifiez vos bons avant de recommencer.',409);
    return {success:true,token:prior.receipt_key,reference:reference(prior.id),guest:!uid};
  }
  return {success:false,error:'Précommande non enregistrée',issues:row.issues};
}
const restore=`WITH taken AS (UPDATE orders SET status='cancelled',cancelled_at=NOW(),updated_at=NOW() WHERE id=$1 AND status='confirmed' RETURNING id,lines),
quantities AS (SELECT x.product_id,SUM(x.size*x.boxes)::int AS qty FROM taken CROSS JOIN LATERAL jsonb_to_recordset(taken.lines) AS x(product_id int,size int,boxes int) GROUP BY x.product_id),
locked AS MATERIALIZED (SELECT p.id FROM products p JOIN quantities q ON p.id=q.product_id ORDER BY p.id FOR UPDATE OF p),
restored AS (UPDATE products p SET stock=p.stock+q.qty,version=p.version+1,updated_at=NOW() FROM quantities q JOIN locked l ON l.id=q.product_id WHERE p.id=l.id RETURNING p.id)
SELECT (SELECT id FROM taken) AS changed,(SELECT count(*) FROM restored) AS products`;
async function cancel(db,id){
  if(!validId(id)) throw fault('Précommande introuvable.',404);
  const result=await db.get(restore,[id]);
  if(!result.changed&&!await db.get('SELECT id FROM orders WHERE id=$1',[id])) throw fault('Précommande introuvable.',404);
  return {success:true,status:'cancelled',restored:!!result.changed};
}
function pageNumber(value){return Math.min(1000000,Math.max(1,Math.floor(Number(value)||1)));}
async function register(db,requested){
  const count=Number((await db.get('SELECT COUNT(*) AS n FROM orders')).n);
  const pages=Math.max(1,Math.ceil(count/10));
  const page=Math.min(pageNumber(requested),pages);
  const items=await db.all('SELECT id,lines,total_cents,box_count,piece_count,status,created_at,cancelled_at FROM orders ORDER BY created_at DESC,id DESC LIMIT 10 OFFSET $1',[(page-1)*10]);
  const stocks=await db.all('SELECT id,name,stock,active FROM products WHERE archived=0 ORDER BY id');
  return {items,stocks,page,pages,count};
}
function restitution(lines){
  const map=new Map();
  for(const l of lines){
    const row=map.get(l.product_id)||{name:l.name,pieces:0};
    row.pieces+=l.boxes*l.size;
    map.set(l.product_id,row);
  }
  return Array.from(map.values());
}
module.exports={place,cancel,register,restitution,uuid,pageNumber};