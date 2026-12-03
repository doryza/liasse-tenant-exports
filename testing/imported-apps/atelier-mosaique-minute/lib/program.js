const select=`SELECT w.*,to_char(w.session_date,'YYYY-MM-DD') AS session_date,(row_number() OVER (ORDER BY w.session_date,w.start_time,w.id))::int AS position,ARRAY(SELECT r.seat_no FROM registrations r WHERE r.workshop_id=w.id AND r.cancelled_at IS NULL ORDER BY r.seat_no) AS occupied FROM workshops w`;
async function workshops(db){const rows=await db.all(select+' ORDER BY w.session_date,w.start_time,w.id');
return rows.map(w=>({...w,free:9-w.occupied.length}));
}
async function registrations(db){return await db.all('SELECT r.id,r.workshop_id,r.pseudonym,r.reference,r.seat_no,r.image_url,r.created_at,r.updated_at,w.title AS workshop_title FROM registrations r JOIN workshops w ON w.id=r.workshop_id WHERE r.cancelled_at IS NULL ORDER BY r.created_at DESC,r.id DESC');}
function dateText(value,long=false){return new Intl.DateTimeFormat('fr-FR',{weekday:long?'long':'short',day:'numeric',month:long?'long':'short',...(long?{year:'numeric'}:{}),timeZone:'UTC'}).format(new Date(String(value).slice(0,10)+'T12:00:00Z'));}
function hourText(value){const [h,m]=String(value).split(':');
return Number(h)+' h'+(Number(m)?' '+m:'');
}
function fail(status,message,code){const e=new Error(message);
e.status=status;
e.publicMessage=message;
e.reason=code;
throw e;
}
function idOf(value){const n=Number(value);
return Number.isInteger(n)&&n>0&&n<=2147483647?n:0;
}
module.exports={workshops,registrations,dateText,hourText,fail,idOf};