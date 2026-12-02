const fields='r.id,r.reference,r.equipment_id,r.borrower_alias,r.status,r.image_url,r.created_at,r.updated_at,e.name_fr,e.name_en,e.kind';
const joined=' FROM requests r JOIN equipment e ON e.id=r.equipment_id';
function fault(status,reason,errors){
 const err=new Error(reason);
 err.http=status;
 err.reason=reason;
 err.fields=errors||{};
 return err;
}
function clean(value){return typeof value==='string'?value.trim():'';}
function validId(value){return /^\d{1,10}$/.test(String(value))&&Number(value)>0&&Number(value)<=2147483647;}
function validate(body){
 const reference=clean(body.reference);
 const borrower_alias=clean(body.borrower_alias);
 const equipment_id=Number(body.equipment_id);
 const errors={};
 if(!validId(body.equipment_id)) errors.equipment_id='item_missing';
 if(!borrower_alias) errors.borrower_alias='alias_missing';
 else if(borrower_alias.length>60||/[\u0000-\u001f\u007f]/.test(borrower_alias)) errors.borrower_alias='alias_invalid';
 if(!reference) errors.reference='ref_missing';
 else if(reference.length>40||/[\u0000-\u001f\u007f]/.test(reference)) errors.reference='ref_invalid';
 if(Object.keys(errors).length) throw fault(422,'invalid',errors);
 return {reference,borrower_alias,equipment_id};
}
async function save(services,body){
 const a=validate(body);
 const db=services.db;
 const row=await db.get('INSERT INTO requests (reference,borrower_alias,equipment_id,receipt_key) SELECT $1,$2,id,$4 FROM equipment WHERE id=$3 ON CONFLICT (reference) DO NOTHING RETURNING id,reference,borrower_alias,equipment_id,status,receipt_key',[a.reference,a.borrower_alias,a.equipment_id,services.crypto.randomBytes(32)]);
 const saved=row||await db.get('SELECT id,reference,borrower_alias,equipment_id,status,receipt_key FROM requests WHERE reference=$1',[a.reference]);
 if(!saved) throw fault(422,'item_missing',{equipment_id:'item_missing'});
 if(saved.borrower_alias!==a.borrower_alias||Number(saved.equipment_id)!==a.equipment_id) throw fault(409,'conflict',{reference:'conflict'});
 const {receipt_key,...request}=saved;
 return {request,duplicate:!row,next:'ticket/'+receipt_key+(row?'':'?again=1')};
}
async function receipt(db,key){
 if(!/^[a-f0-9]{64}$/i.test(key)) return null;
 return await db.get('SELECT '+fields+joined+' WHERE r.receipt_key=$1',[key]);
}
async function list(db,limit){return await db.all('SELECT '+fields+joined+' ORDER BY r.created_at DESC,r.id DESC'+(limit?' LIMIT $1':''),limit?[limit]:[]);}
async function ready(db,id,body){
 if(body.status!=='ready') throw fault(422,'one_way');
 if(Object.keys(body).some(k=>k!=='status')) throw fault(422,'immutable');
 const row=await db.get("UPDATE requests SET status='ready',updated_at=CASE WHEN status='received' THEN NOW() ELSE updated_at END WHERE id=$1 RETURNING id,reference,borrower_alias,equipment_id,status,updated_at",[id]);
 if(!row) throw fault(404,'not_found');
 return row;
}
module.exports={fault,clean,validId,save,receipt,list,ready};