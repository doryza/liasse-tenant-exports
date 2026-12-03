module.exports = async function(db,services={}) {
  const config=services.config||{};
  for(const [key,value] of Object.entries({business_name:config.businessName||config.displayName,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress})) {
    if(value) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO NOTHING',[key,value]);
  }
  for(const [key,value] of [['_p_hero_image_url','https://media.liasse.tech/upload/v1796273715/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_0bebee59-71fb-42ee-9297-ae6dc865c083.png'],['_p_nav_logo_url','https://media.liasse.tech/upload/v1796273715/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_7b4defdc-03b0-4408-b095-cbc3b126a033.png']]) await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()',[key,value]);
  await db.run('INSERT INTO inventory_clock(id) VALUES(1) ON CONFLICT(id) DO NOTHING');
  if(await db.get("SELECT key FROM admin_settings WHERE key='_p_book_seeded'")) return;
  const clothes=[
    [1,'Justaucorps de cour','Court coat','Des rameaux d’or courent sur le drap cobalt, jusqu’aux revers de dentelle.','Gold sprigs trace the cobalt wool down to its lace cuffs.','court',1,2,1,'https://media.liasse.tech/upload/v1796273714/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_610ab1e7-e23b-43cd-9b02-73a6d22eb6c7.png'],
    [2,'Robe à paniers','Pannier gown','La soie garance se déploie sur de larges paniers latéraux.','Madder silk opens over generous side hoops.','court',1,1,2,'https://media.liasse.tech/upload/v1796273717/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_2126feed-5916-491c-9320-b2a35861cf03.png'],
    [3,'Redingote de ville','Town frock coat','Un col de velours noir tranche sur la laine anthracite.','A black velvet collar meets the dense charcoal wool.','town',2,2,1,'https://media.liasse.tech/upload/v1796273715/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_ae1c951b-4fea-4ac5-9002-8c5b8566aed3.png'],
    [4,'Robe de promenade','Walking dress','De profonds plis de sergé sauge dessinent la tournure.','Deep folds of sage twill gather into the bustle.','town',1,2,2,'https://media.liasse.tech/upload/v1796273714/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_5c8c9ef2-5861-4781-8b82-59bdc19753fe.png'],
    [5,'Veste de canotier','Boating blazer','Les rayures ocre et crème se répondent de part et d’autre du revers.','Ochre and cream stripes meet at the turned lapel.','jazz',1,3,1,'https://media.liasse.tech/upload/v1796273714/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_b72403df-e528-48e7-a378-96c7782610f0.png'],
    [6,'Robe à franges','Fringe dress','Sous les perles en gradins, trois rangs de franges rouge brique dansent.','Three tiers of brick-red fringe swing beneath stepped beadwork.','jazz',2,1,1,'https://media.liasse.tech/upload/v1796273714/tapavis_tenant_costumerie-du-merle/build_costumerie-du-merle_a814a354-031b-4a5a-ac05-8c4683fecad7.png']
  ];
  for(const row of clothes) await db.run('INSERT INTO costumes(plate,title_fr,title_en,detail_fr,detail_en,era,s,m,l,image_url) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(plate) DO NOTHING',row);
  const notes=[['Préparer une housse','Glisser le bordereau dans la poche de la housse avant le retrait.'],['Compter au retour','Séparer les pièces en bon état des pièces endommagées avant de valider la réception.'],['Lire une disponibilité','Les jours de retrait et de retour font tous deux partie du prêt.'],['Suivre une pièce','Ouvrir la taille dans le stock du jour pour retrouver les références qui la mobilisent.']];
  for(const [title,content] of notes) await db.run("INSERT INTO posts(title,content,category) SELECT $1,$2,'Régie' WHERE NOT EXISTS(SELECT 1 FROM posts WHERE title=$1)",[title,content]);
  const rows=await db.all('SELECT id,plate FROM costumes');
  const id=n=>rows.find(r=>r.plate===n).id;
  const a=[{costume_id:id(1),size:'M',qty:1},{costume_id:id(4),size:'L',qty:1}];
  const b=[{costume_id:id(5),size:'M',qty:3}];
  await db.run("INSERT INTO reservations(request_key,troupe,pickup,due,lines) SELECT 'sample-lucioles','Les Lucioles',CURRENT_DATE,CURRENT_DATE+1,$1::jsonb WHERE NOT EXISTS(SELECT 1 FROM reservations WHERE request_key='sample-lucioles')",[JSON.stringify(a)]);
  await db.run("INSERT INTO reservations(request_key,troupe,pickup,due,issued,lines,status,receipts,created_at) SELECT 'sample-ormes','Théâtre des Ormes',CURRENT_DATE-2,CURRENT_DATE+1,CURRENT_DATE-2,$1::jsonb,'partial',jsonb_build_array(jsonb_build_object('day',(CURRENT_DATE-1)::text,'lines',$2::jsonb)),NOW()-INTERVAL '2 days' WHERE NOT EXISTS(SELECT 1 FROM reservations WHERE request_key='sample-ormes')",[JSON.stringify(b),JSON.stringify([{costume_id:id(5),size:'M',sound:1,damaged:1}])]);
  await db.run("INSERT INTO admin_settings(key,value) VALUES('_p_book_seeded','1') ON CONFLICT(key) DO NOTHING");
};