const {fail,idOf}=require('./program');
const {french}=require('./copy');
function nickname(value){if(typeof value!=='string') fail(400,french.invalid_nick,'name');
const name=value.normalize('NFC').trim();
if(!name||[...name].length>32||/[\u0000-\u001f\u007f]/.test(name)) fail(400,french.invalid_nick,'name');
return name;
}
function reference(services){const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let str='MM-';
for(let i=0;i<5;i++) str+=chars[services.crypto.randomInt(0,chars.length)];
return str;
}
async function book(services,workshopId,pseudo,key,image=''){
const db=services.db;
const wid=idOf(workshopId);
const name=nickname(pseudo);
if(typeof key!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) fail(400,french.invalid_key,'key');
if(!await db.get('SELECT id FROM workshops WHERE id=$1',[wid])) fail(404,french.not_found,'missing');
const existing=async()=>{const saved=await db.get('SELECT id,workshop_id,pseudonym,receipt_token FROM registrations WHERE request_key=$1',[key]);
if(saved&&(saved.workshop_id!==wid||saved.pseudonym!==name)) fail(409,french.conflict,'key');
return saved;
};
for(let i=0;i<16;i++){
const previous=await existing();
if(previous) return previous;
const saved=await db.get('INSERT INTO registrations (workshop_id,pseudonym,request_key,reference,receipt_token,seat_no,image_url) SELECT $1,$2,$3,$4,$5,s,$6 FROM generate_series(1,9) AS s WHERE NOT EXISTS (SELECT 1 FROM registrations r WHERE r.workshop_id=$1 AND r.seat_no=s) ORDER BY s LIMIT 1 ON CONFLICT DO NOTHING RETURNING id,receipt_token',[wid,name,key,reference(services),services.crypto.randomBytes(24),image]);
if(saved) return saved;
const count=await db.get('SELECT COUNT(*)::int AS n FROM registrations WHERE workshop_id=$1 AND cancelled_at IS NULL',[wid]);
if(count.n>=9){const duplicate=await existing();
if(duplicate) return duplicate;
fail(409,french.just_full,'full');
}
}
fail(409,french.busy,'busy');
}
async function cancel(db,id){const row=await db.get('UPDATE registrations SET seat_no=NULL,cancelled_at=NOW(),updated_at=NOW() WHERE id=$1 AND cancelled_at IS NULL RETURNING id',[id]);
if(!row) fail(404,'Cette inscription ne figure plus dans le registre.');
return row;
}
module.exports={book,cancel,nickname};