const {receive} = require('./leads');
const {translations} = require('./strings');
module.exports = async function smoke() {
  const stored=new Map();
  const notices=[];
  const db={get:async(sql,args)=>{
    if(sql.startsWith('INSERT')) {
      if(stored.has(args[5])) return null;
      const row={id:stored.size+1,full_name:args[0],phone:args[1],address:args[2],language:args[4]};
      stored.set(args[5],row);
      return row;
    }
    return stored.get(args[0]);
  },run:async()=>({changes:1})};
  const services={db,config:{contactEmail:'test-recipient'},email:{send:async msg=>{notices.push(msg);}}};
  const body={full_name:'Test local',address:'12 rue Essai, Ville test',phone:'(000) 000-0000',address_mode:'manual',confirmed_qc:true,request_key:'00000000-0000-4000-8000-000000000001'};
  await receive(services,body,'fr',translations.fr);
  await receive(services,body,'fr',translations.fr);
  if(stored.size!==1 || notices.length!==1) throw new Error('Duplicate callback');
  let rejected=false;
  try { await receive(services,{...body,phone:'x'},'fr',translations.fr); } catch(err) {rejected=err.status===422;}
  if(!rejected) throw new Error('Phone validation');
  services.email.send=async()=>{throw new Error('Stub offline');};
  await receive(services,{...body,request_key:'00000000-0000-4000-8000-000000000002'},'fr',translations.fr);
  if(stored.size!==2) throw new Error('Lost request');
  return {stored:stored.size,stubNotices:notices.length};
};