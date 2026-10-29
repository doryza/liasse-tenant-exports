/**
 * The page's editable words. Each key exists as <key>_fr and <key>_en in
 * admin_settings once the owner edits it; until then the defaults below show.
 * The inline editor finds them through data-setting-key on the page.
 */
const DEFAULTS = {
  status_fr: 'Le registre s’ouvre bientôt',
  status_en: 'The ledger opens soon',
  motto_fr: 'Gagnés ailleurs. Dépensés chez vous.',
  motto_en: 'Earned elsewhere. Spent with you.',
  aside_fr: 'Tout s’inscrit au registre.',
  aside_en: 'It’s all in the ledger.',
};

const LIMIT = 200;
const KEYS = Object.keys(DEFAULTS);
const FIELDS = [...new Set(KEYS.map((k) => k.replace(/_(fr|en)$/, '')))];

function error(code, status = 400) { const e = new Error(code); e.code = code; e.status = status; return e; }

module.exports = function (services) {
  const db = services.db;
  async function load() {
    const out = { ...DEFAULTS };
    for (const row of await db.all('SELECT key, value FROM admin_settings')) {
      if (KEYS.includes(row.key) && row.value != null && String(row.value).trim()) out[row.key] = row.value;
    }
    return out;
  }
  async function save(values) {
    const cleaned = {};
    for (const [key, raw] of Object.entries(values || {})) {
      if (!KEYS.includes(key)) throw error('invalid');
      const value = String(raw == null ? '' : raw).trim();
      if (value.length > LIMIT) throw error('invalid');
      cleaned[key] = value;
    }
    for (const [key, value] of Object.entries(cleaned)) {
      // An emptied field goes back to its default rather than leaving a hole.
      if (!value) { await db.run('DELETE FROM admin_settings WHERE key=$1', [key]); continue; }
      await db.run('INSERT INTO admin_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=NOW()', [key, value]);
    }
    return cleaned;
  }
  return { load, save };
};

module.exports.DEFAULTS = DEFAULTS;
module.exports.KEYS = KEYS;
module.exports.FIELDS = FIELDS;
module.exports.LIMIT = LIMIT;
