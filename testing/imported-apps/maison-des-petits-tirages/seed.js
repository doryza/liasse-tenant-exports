module.exports = async function(db, context) {
  const config = context && (context.config || context) || {};
  const settings = {hero_title:'Catalogue',tagline:'Le fonds de la maison, tirages épuisés compris.',footer_text:'Microédition indépendante',personnel_ids:'',business_name:config.businessName || config.displayName,contact_email:config.contactEmail,contact_phone:config.contactPhone,business_address:config.businessAddress};
  for (const [key,value] of Object.entries(settings)) {
    if (value !== undefined && value !== null) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
  await db.run("INSERT INTO admin_settings (key,value) VALUES ('_p_nav_logo_url',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()",['https://media.liasse.tech/upload/v1796280010/tapavis_tenant_maison-des-petits-tirages/build_maison-des-petits-tirages_7a45b868-6699-4745-9869-6a39bff8fdcb.png']);
  if (await db.get("SELECT key FROM admin_settings WHERE key='_p_fonds_initial'")) return;
  const editions = [
    ['mpt-01','Passages','Un escalier monte à travers la feuille. À chaque marche, le bleu change de face ; le blanc du papier laisse entrer la lumière.','https://media.liasse.tech/upload/v1796280011/tapavis_tenant_maison-des-petits-tirages/build_maison-des-petits-tirages_98fe4d44-6c39-401e-a5f6-dbbd78b5d89f.png',12],
    ['mpt-02','Herbier de trottoir','Trois herbes poussées entre les dalles, ramenées à leur silhouette. Sur le papier anis, une tige pliée prend autant de place qu’un épi.','https://media.liasse.tech/upload/v1796280012/tapavis_tenant_maison-des-petits-tirages/build_maison-des-petits-tirages_6c36fbc7-e5ec-4d6b-929c-645c2b5eea9d.png',6],
    ['mpt-03','Fenêtres tardives','La nuit tient dans un quadrillage de fenêtres. Une seule reste allumée : une petite réserve de papier dans la façade corail.','https://media.liasse.tech/upload/v1796280011/tapavis_tenant_maison-des-petits-tirages/build_maison-des-petits-tirages_9eaffd1e-42e5-45b8-a7b5-dbd2eb8f63be.png',0],
    ['mpt-04','Contretemps','Deux disques tracés à intervalles réguliers glissent l’un sur l’autre. Là où les lignes se rencontrent, le rose se met à vibrer.','https://media.liasse.tech/upload/v1796280011/tapavis_tenant_maison-des-petits-tirages/build_maison-des-petits-tirages_adae132b-e757-40ae-bdf4-c8461994a2a2.png',9]
  ];
  for (const [ref,title,notice,image,stock] of editions) await db.run('INSERT INTO zines (reference,title,imprint,notice,image_url,stock) VALUES ($1,$2,$2,$3,$4,$5) ON CONFLICT (reference) DO NOTHING',[ref,title,notice,image,stock]);
  const notes = [['Le papier en réserve','Dans Passages, les surfaces claires ne sont pas une encre supplémentaire : ce sont les endroits laissés au papier.'],['Une tige sur la feuille','Pour l’Herbier de trottoir, la silhouette compte davantage que le nom de la plante.'],['La fenêtre allumée','Une seule ouverture claire interrompt la répétition de la façade de Fenêtres tardives.'],['Le dessin des intervalles','Dans Contretemps, le motif naît de la distance entre deux lignes autant que des lignes elles-mêmes.']];
  for (const [title,content] of notes) await db.run("INSERT INTO posts (title,content,category,published) SELECT $1,$2,'Note d’atelier',0 WHERE NOT EXISTS (SELECT 1 FROM posts WHERE title=$1)",[title,content]);
  await db.run("INSERT INTO admin_settings (key,value) VALUES ('_p_fonds_initial','1') ON CONFLICT (key) DO NOTHING");
};