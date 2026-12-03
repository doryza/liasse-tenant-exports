const stock=require('./stock');
function modules(t,lang) {
  const field=(name,type,label,description,placeholder='',more={})=>({name,type,label,description,placeholder,...more});
  const image=field('image_url','image',t.image,t.optionalImage,'https://…');
  const required={required:true,maxLength:200};
  return [
    {key:'costumes',label:t.costumes,icon:'list',fields:[field('plate','number',t.plate,t.plateHelp,'7',{required:true,min:1,max:9999,step:1}),...['fr','en'].flatMap(l=>[field('title_'+l,'text',t.name+' · '+l.toUpperCase(),t.nameHelp,l==='fr'?'Cape de voyage':'Travelling cape',required),field('detail_'+l,'textarea',t.desc+' · '+l.toUpperCase(),t.detailHelp,l==='fr'?'Un lainage à chevrons.':'Soft herringbone wool.',{required:true,maxLength:500})]),field('era','select',t.era,t.eraHelp,'',{options:['court','town','jazz'],required:true}),...['s','m','l'].map(k=>field(k,'number',t.holdings+' · '+k.toUpperCase(),t.numberHelp,'2',{required:true,min:0,max:9999,step:1})),image,field('published','boolean',t.pub,t.visHelp,'',{default:true})]},
    {key:'reservations',label:t.ledger,icon:'calendar',fields:[field('troupe','text',t.troupe,t.nameHelp,t.example,{required:true,maxLength:120}),field('pickup','date',t.pickup,t.dateHelp,'',{required:true}),field('due','date',t.due,t.dateHelp,'',{required:true}),field('lines','json',t.pieces,t.lineHelp,'[{"costume_id":1,"size":"M","qty":1}]',{required:true}),image]},
    {key:'posts',label:t.posts,icon:'edit',fields:[field('title','text',t.title,t.postHelp,lang==='fr'?'Préparer les housses':'Prepare garment bags',required),field('content','textarea',t.body,t.postHelp,lang==='fr'?'Glisser le bordereau dans la housse.':'Put the slip in the garment bag.',{maxLength:12000}),field('category','text',t.category,t.postHelp,t.desk,{maxLength:100}),image,field('published','boolean',t.pub,t.postHelp,'',{default:false})]}
  ];
}
function values(mod,body) {
  return mod.fields.map(f=>{
    const v=body[f.name];
    if(f.type==='boolean') return v===true||v===1||v==='1'?1:0;
    if(f.type==='number') {if(!stock.positive(v,f.min,f.max)) stock.fail('fieldError');return Number(v);}
    const text=typeof v==='string'?v.trim():'';
    if((f.required&&!text)||text.length>(f.maxLength||2500)||(f.type==='select'&&!f.options.includes(text))||(f.type==='image'&&text&&!/^https:\/\/[^\s]+$/.test(text))) stock.fail('fieldError');
    return text;
  });
}
async function save(db,mod,body,id) {
  const names=mod.fields.map(f=>f.name),args=values(mod,body);
  if(mod.key==='costumes') return await stock.write(db,state=>{
    const current=state.clothes.find(c=>c.id===id);
    if(id&&!current) stock.fail('missing',404);
    const row=Object.fromEntries(names.map((n,i)=>[n,args[i]]));
    if(state.clothes.some(c=>c.plate===row.plate&&c.id!==id)) stock.fail('fieldError',409);
    if(current) for(const day of stock.boundaries(state,state.today,'9998-12-31')) {
      const ledger=stock.ledger(state,day);
      for(const s of stock.sizes) {
        const v=ledger[stock.key(id,s)],k=s.toLowerCase();
        if(row[k]<current[k]&&row[k]<v.out+v.damaged+v.held) stock.fail('stockLimit',409);
      }
    }
    const params=names.map((n,i)=>'$'+(i+2));
    return id?{sql:'UPDATE costumes SET '+names.map((k,i)=>k+'='+params[i]).join(',')+',updated_at=NOW() FROM gate WHERE costumes.id=$'+(args.length+2)+' RETURNING costumes.*',args:[...args,id]}:{sql:'INSERT INTO costumes('+names.join(',')+') SELECT '+params.join(',')+' FROM gate RETURNING *',args};
  });
  const params=names.map((_,i)=>'$'+(i+1));
  const row=id?await db.get('UPDATE posts SET '+names.map((k,i)=>k+'='+params[i]).join(',')+',updated_at=NOW() WHERE id=$'+(args.length+1)+' RETURNING *',[...args,id]):await db.get('INSERT INTO posts('+names.join(',')+') VALUES('+params.join(',')+') RETURNING *',args);
  if(!row) stock.fail('missing',404);
  return row;
}
async function remove(db,name,id) {
  if(name==='reservations') return await stock.transition(db,id,'delete',{});
  if(name==='costumes') return await stock.write(db,state=>{
    if(!state.clothes.some(c=>c.id===id)) stock.fail('missing',404);
    if(state.loans.some(r=>r.lines.some(l=>l.costume_id===id))) stock.fail('protect',409);
    return {sql:'DELETE FROM costumes USING gate WHERE costumes.id=$2 RETURNING costumes.id',args:[id]};
  });
  const row=await db.get('DELETE FROM posts WHERE id=$1 RETURNING id',[id]);
  if(!row) stock.fail('missing',404);
  return row;
}
module.exports={modules,save,remove};