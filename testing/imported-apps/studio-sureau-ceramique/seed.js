const identite = require('./lib/identite');
module.exports = async function(db,services) {
  if (services && services.config) await identite.infosEntreprise(db,services.config);
  for (const [key,value] of Object.entries(identite.textes)) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  const photos = [['_p_hero_image_url','https://media.liasse.tech/upload/v1796273734/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_73a35956-e6c4-4204-a428-1f1431dbd914.png'],['_p_atelier_image_url','https://media.liasse.tech/upload/v1796273735/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_aef469f5-4b6d-4e93-83c2-b990dd47c542.png']];
  for (const [key,value] of photos) {
    const ancienne = await db.get('SELECT value FROM admin_settings WHERE key=$1',[key]);
    if (!ancienne || !ancienne.value || ancienne.value.startsWith('{{IMG_')) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()',[key,value]);
  }
  if (await db.get('SELECT key FROM admin_settings WHERE key=$1',['_s_accrochage_initial'])) return;
  const pieces = [
    ['estran','Vase Estran','Batture','Grès tourné, émail satiné à mi-hauteur.','https://media.liasse.tech/upload/v1796273734/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_73a35956-e6c4-4204-a428-1f1431dbd914.png','Vase à panse large et col court, gris de brume au-dessus d’une bande de terre nue.',53,65],
    ['herse','Bol Herse','Sillons','Grès roux tourné, cannelures taillées à la main.','https://media.liasse.tech/upload/v1796273733/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_bf6a8400-a592-48b4-bcbe-d9d7ed117530.png','Bol ouvert en terre rousse dont les cannelures verticales retiennent la lumière.',48,60],
    ['ressac','Coupe Ressac','Batture','Grès pincé, intérieur émaillé bleu de brume.','https://media.liasse.tech/upload/v1796273733/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_96d30dc6-8d2c-432c-84e0-0959504dfcd4.png','Coupe basse au bord souple et à l’intérieur bleu pâle; le pouce a laissé sa trace sur le flanc.',49,61],
    ['butte','Soliflore Butte','Sillons','Grès roux monté au colombin, surface lissée à la cuillère.','https://media.liasse.tech/upload/v1796273735/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_bdbd40a1-6d06-45cd-98c3-eb95b01e5fff.png','Petit soliflore roux à ouverture étroite, marqué par le passage d’une cuillère.',54,54],
    ['greve','Pichet de grève','Batture','Grès tourné, anse tirée et engobe gris perle.','https://media.liasse.tech/upload/v1796273734/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_6dae56dd-5ab1-4a3d-bce9-3042b17d2b76.png','Pichet gris perle à bec pincé, avec une anse arrondie sur la droite.',65,51],
    ['parcelle','Plat Parcelle','Sillons','Grès à la plaque, sillons gravés dans la terre fraîche.','https://media.liasse.tech/upload/v1796273735/tapavis_tenant_studio-sureau-ceramique/build_studio-sureau-ceramique_819b3d0b-5308-4b84-883e-5e705f07fabd.png','Plat oblong en terre rousse traversé de sillons parallèles légèrement irréguliers.',49,52]
  ];
  for (const [i,p] of pieces.entries()) await db.run('INSERT INTO pieces (seed_key,nom,collection,technique,image_url,description_image,temoin_x,temoin_y,ordre) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (seed_key) DO NOTHING',[...p,i+1]);
  const notes = [
    ['levre','Le bord de la coupe','Pincée entre le pouce et l’index, la lèvre de Ressac garde une légère ondulation. La photographie de trois quarts en conserve le dessin.','Modelage'],
    ['arret','L’arrêt d’émail','Sur Estran, la limite entre les deux surfaces se lit mieux de côté. Le carré du cartel prélève un peu d’émail et un peu de terre nue.','Surface'],
    ['outil','La trace de la cuillère','Sur Butte, la cuillère comprime la terre par petites touches. Une lumière rasante fait apparaître leur chevauchement.','Outil'],
    ['voisins','Deux terres côte à côte','Dans l’accrochage complet, le gris de Batture alterne avec le roux de Sillons. Chaque collection peut aussi se regarder seule.','Accrochage']
  ];
  for (const n of notes) await db.run('INSERT INTO posts (seed_key,title,content,category,published) VALUES ($1,$2,$3,$4,0) ON CONFLICT (seed_key) DO NOTHING',n);
  await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',['_s_accrochage_initial','1']);
};