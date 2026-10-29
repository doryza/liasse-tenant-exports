/**
 * First install only. The page's words have defaults in lib/copy.js; rows
 * appear in admin_settings only when the owner edits them.
 */
module.exports = async function seed(db) {
  await db.run("INSERT INTO admin_settings(key,value) VALUES('_seed_version','1') ON CONFLICT(key) DO NOTHING");
};
