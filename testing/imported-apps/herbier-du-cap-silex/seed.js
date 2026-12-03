const {copy,contactDefaults} = require('./lib/words');
module.exports = async function(db, services) {
  const config = services && services.config ? services.config : {};
  for (const [key,value] of Object.entries(Object.assign({},copy,contactDefaults(config)))) {
    if (value) await db.run('INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING',[key,value]);
  }
  for (const [key,value] of [['_p_hero_image_url','https://media.liasse.tech/upload/v1796332825/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_86c06d4d-f4c2-4bcc-abf6-e97befec381e.png'],['_p_nav_logo_url','https://media.liasse.tech/upload/v1796332825/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_dc5c6d13-b244-445a-a168-6daa3863550b.png']]) {
    await db.run("INSERT INTO admin_settings (key,value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW() WHERE admin_settings.value IS NULL OR admin_settings.value = '' OR left(admin_settings.value,1) = '{'",[key,value]);
  }
  const initialized = await db.get("SELECT key FROM admin_settings WHERE key='_p_seed_planches_v1'");
  if (initialized) return;
  const plants = [
    ['Épilobe à feuilles étroites','Prairie','Chamaenerion angustifolium','Les fleurs roses s’ouvrent de bas en haut le long de la grappe.','epilobe'],
    ['Asclépiade commune','Prairie','Asclepias syriaca','De petites fleurs roses forment des bouquets arrondis entre les larges feuilles.','asclepiade'],
    ['Verge d’or du Canada','Prairie','Solidago canadensis','Les rameaux fleuris se courbent sous une multitude de petits capitules jaunes.','verge-or'],
    ['Trille blanc','Forêt','Trillium grandiflorum','Trois pétales blancs se dressent au-dessus de trois larges feuilles.','trille'],
    ['Maïanthème du Canada','Forêt','Maianthemum canadense','Une courte grappe de fleurs blanches surmonte les feuilles en cœur.','maiantheme'],
    ['Cornouiller du Canada','Forêt','Cornus canadensis','Quatre bractées blanches entourent le bouquet de fleurs minuscules.','cornouiller']
  ];
  for (const p of plants) {
    await db.run('INSERT INTO plants (name,habitat,scientific_name,observation,image_url) SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS (SELECT 1 FROM plants WHERE scientific_name=$3)',[p[0],p[1],p[2],p[3],'public/art/'+p[4]+'.svg']);
  }
  const notes = [
    ['Suivre la grappe','Sur la planche de l’épilobe, partir des fleurs ouvertes et remonter jusqu’aux boutons. Le dessin garde ensemble ces deux états de la grappe.','Lecture de planche','https://media.liasse.tech/upload/v1796332825/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_86c06d4d-f4c2-4bcc-abf6-e97befec381e.png'],
    ['Regarder entre les feuilles','Chez l’asclépiade, les bouquets occupent les intervalles entre les grandes feuilles. Dans le carnet, laisser du papier libre autour de chaque bouquet.','Dessin','https://media.liasse.tech/upload/v1796332827/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_a037a856-4200-447f-9844-7c29d4d270e3.png'],
    ['Dessiner le port avant le détail','Commencer la verge d’or par la courbe de ses rameaux. Ajouter ensuite les petits capitules, sans perdre la silhouette de la branche.','Dessin','https://media.liasse.tech/upload/v1796332824/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_729845b2-da2b-4a09-a723-d0abac1a4559.png'],
    ['Compter autour du centre','Comparer les trois pétales du trille aux quatre bractées du cornouiller. Noter la différence avec les mots de chaque fiche.','Lecture de planche','https://media.liasse.tech/upload/v1796332823/tapavis_tenant_herbier-du-cap-silex/build_herbier-du-cap-silex_cb140289-fb86-4abf-81da-1f59a5048be8.png']
  ];
  for (const n of notes) await db.run('INSERT INTO posts (title,content,category,image_url,published) SELECT $1,$2,$3,$4,0 WHERE NOT EXISTS (SELECT 1 FROM posts WHERE title=$1)',n);
  await db.run("INSERT INTO admin_settings (key,value) VALUES ('_p_seed_planches_v1','1') ON CONFLICT (key) DO NOTHING");
};