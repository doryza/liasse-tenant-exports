/**
 * The page's editable words. Each key exists as <key>_fr and <key>_en in
 * admin_settings once the owner edits it; until then the defaults below show.
 * The inline editor finds them through data-setting-key on the page.
 */
const DEFAULTS = {
  status_fr: 'Bientôt',
  status_en: 'Coming soon',
  motto_a_fr: 'Gagnés ailleurs.',
  motto_a_en: 'Earned elsewhere.',
  motto_b_fr: 'Dépensés chez vous.',
  motto_b_en: 'Spent with you.',
  lede_fr: 'Le registre promo partagé qui fait rouler les commerces. Tout commerce peut y adhérer.',
  lede_en: 'The shared promo ledger that drives business. Any business can opt in.',
  how_title_fr: 'Comment ça marche',
  how_title_en: 'How it works',
  step1_title_fr: 'Vos clients accumulent',
  step1_title_en: 'Customers earn',
  step1_body_fr: 'Chaque achat chez un commerce participant rapporte des dollars promo à son client.',
  step1_body_en: 'Every purchase at a participating business earns its customer promo dollars.',
  step2_title_fr: 'Un seul solde',
  step2_title_en: 'One balance',
  step2_body_fr: 'Tout est inscrit dans un registre commun et une carte dans le Wallet du téléphone. Le solde suit le client d’un commerce à l’autre.',
  step2_body_en: 'Everything is recorded in one shared ledger and a card in the phone’s Wallet. The balance follows the customer from one business to the next.',
  step3_title_fr: 'Vous fixez la part',
  step3_title_en: 'You set the share',
  step3_body_fr: 'Vous choisissez quelle part d’un achat vous acceptez en dollars promo, et vous la changez quand vous voulez.',
  step3_body_en: 'You choose how much of a purchase you accept in promo dollars, and you can change it whenever you like.',
  network_fr: 'Les dollars gagnés au café du coin se dépensent à votre comptoir. Chaque commerce qui adhère amène ses clients aux autres.',
  network_en: 'Dollars earned at the café down the street get spent at your counter. Every business that joins brings its customers to the others.',
  origin_fr: 'Déjà en service auprès des restaurants de Command.Restaurant.',
  origin_en: 'Already running with the restaurants on Command.Restaurant.',
};

const LIMIT = 400;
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
