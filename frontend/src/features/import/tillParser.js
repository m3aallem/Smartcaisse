// Lecture d'un export de caisse (CSV ou Excel déjà converti en tableau de lignes).
// Tout se passe dans le navigateur : le fichier ne quitte le poste qu'une fois transformé
// en commandes propres, envoyées par paquets à l'API.
//
// Fonctions pures, sans React : testées avec "npm test" (node --test).

// Champs que SmartCaisse sait lire. "required" : sans eux, l'import est impossible.
export const FIELDS = [
  { key: 'date', label: 'Date', required: true },
  { key: 'time', label: 'Heure' },
  { key: 'ticket', label: 'N° de ticket' },
  { key: 'product', label: 'Produit', required: true },
  { key: 'quantity', label: 'Quantité' },
  { key: 'unitPrice', label: 'Prix unitaire' },
  { key: 'lineTotal', label: 'Montant de la ligne' },
  { key: 'category', label: 'Catégorie' },
  { key: 'server', label: 'Serveur / caissier' },
  { key: 'table', label: 'Table' },
  { key: 'status', label: 'Statut' },
  { key: 'store', label: 'Point de vente' },
];

// Noms de colonnes rencontrés dans les exports (français, anglais, arabe, derja en lettres latines).
// Comparés après passage en minuscules, sans accents ni ponctuation.
const SYNONYMS = {
  date: ['date', 'jour', 'date vente', 'date de vente', 'transaction date', 'sale date', 'datetime', 'date heure',
    'date et heure', 'created at', 'التاريخ', 'تاريخ', 'نهار', 'nhar'],
  time: ['heure', 'time', 'transaction time', 'heure vente', 'hour', 'الوقت', 'الساعة', 'وقت', 'sa3a', 'wa9t'],
  ticket: ['ticket', 'ticket number', 'numero ticket', 'n ticket', 'no ticket', 'num ticket', 'ticket no', 'facture',
    'n facture', 'numero facture', 'invoice', 'receipt', 'receipt number', 'transaction', 'transaction id', 'order',
    'order id', 'commande', 'n commande', 'bon', 'n bon', 'id vente', 'vente', 'رقم التذكرة', 'رقم الفاتورة', 'فاتورة',
    'تذكرة', 'رقم'],
  product: ['produit', 'article', 'designation', 'libelle', 'nom produit', 'nom article', 'libelle article', 'item',
    'item name', 'product', 'product name', 'product detail', 'description', 'menu item', 'المنتج', 'السلعة', 'المادة',
    'الصنف', 'منتوج', 'sel3a', 'montouj'],
  quantity: ['quantite', 'qte', 'qty', 'quantity', 'transaction qty', 'nb', 'nombre', 'qt', 'الكمية', 'كمية', 'العدد',
    'adad', 'kammiya'],
  unitPrice: ['prix unitaire', 'pu', 'p u', 'p u ttc', 'prix', 'unit price', 'price', 'prix vente', 'prix de vente', 'pv', 'tarif',
    'prix ttc', 'pu ttc', 'السعر', 'سعر', 'الثمن', 'soum', 'thaman'],
  lineTotal: ['montant', 'total', 'total ligne', 'montant ligne', 'montant ttc', 'total ttc', 'amount', 'line total',
    'net', 'chiffre', 'ca', 'المبلغ', 'المجموع', 'مبلغ', 'majmou3'],
  category: ['categorie', 'famille', 'rayon', 'groupe', 'category', 'product category', 'type', 'product type',
    'department', 'الصنف الرئيسي', 'الفئة', 'العائلة', 'فئة'],
  server: ['serveur', 'serveuse', 'vendeur', 'caissier', 'caissiere', 'employe', 'utilisateur', 'operateur', 'user',
    'staff', 'cashier', 'waiter', 'server', 'employee', 'الخادم', 'النادل', 'البائع', 'الكاشير', 'المستخدم', 'garcon'],
  table: ['table', 'n table', 'numero table', 'table number', 'طاولة', 'الطاولة', 'tawla'],
  status: ['statut', 'etat', 'status', 'state', 'annule', 'annulation', 'cancelled', 'الحالة', 'حالة'],
  store: ['magasin', 'point de vente', 'boutique', 'store', 'store location', 'shop', 'branch', 'site', 'etablissement',
    'الفرع', 'المحل', 'محل'],
};

// Mots qui trahissent un identifiant ou un code plutôt qu'un nom lisible.
const ID_WORDS = ['id', 'code', 'ref', 'reference', 'sku', 'ean', 'barcode'];

// Minuscules, sans accents, ponctuation remplacée par des espaces ("N° Ticket" -> "n ticket").
export const normalizeHeader = (h) =>
  String(h ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '') // voyelles et tatweel arabes
    .replace(/[_\-./:°#()[\]'"’]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const isBlank = (v) => v === null || v === undefined || String(v).trim() === '';

// Score d'un en-tête pour un champ : 100 = nom exact, 60 = contient le mot, 0 = rien.
function headerScore(field, header) {
  const h = normalizeHeader(header);
  if (!h) return 0;
  const words = h.split(' ');
  let best = 0;
  for (const syn of SYNONYMS[field]) {
    if (h === syn) best = Math.max(best, 100);
    else if (syn.length >= 3 && (` ${h} `.includes(` ${syn} `) || (/[\u0600-\u06FF]/.test(syn) && h.includes(syn))))
      best = Math.max(best, 60 + Math.min(syn.length, 20));
  }
  // "product_id", "code article" : ce n'est pas le nom du produit.
  if (best && ['product', 'category', 'server', 'store'].includes(field) && words.some((w) => ID_WORDS.includes(w)))
    best -= 50;
  // "date" dans "date heure" mais aussi l'inverse : on garde un léger bonus au champ le plus court.
  return best;
}

// ----- Lecture des valeurs ---------------------------------------------------------------

// "3,500 DT" -> 3.5 ; "1 234,50 €" -> 1234.5 ; "1,234.50" -> 1234.5 ; "3.500" -> 3.5 (dinars : 3 décimales).
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (isBlank(value)) return null;
  let s = String(value)
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660)) // chiffres arabes ٠-٩
    .replace(/[^\d,.-]/g, '');
  if (!/\d/.test(s)) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    // Le dernier séparateur est la virgule décimale, l'autre sert aux milliers.
    s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (s.split('.').length > 2) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// Excel compte les jours depuis le 30/12/1899.
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

const pad = (n) => String(n).padStart(2, '0');

function partsFromJsDate(d) {
  return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), h: d.getHours(), mi: d.getMinutes(), hasTime: true };
}

function partsFromSerial(n) {
  const ms = EXCEL_EPOCH + Math.round(n * 86400) * 1000;
  const d = new Date(ms);
  const frac = n % 1;
  return {
    y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(),
    h: d.getUTCHours(), mi: d.getUTCMinutes(), hasTime: frac > 1e-9,
  };
}

// Lit une heure "8:05", "08h05", "20:15:33", "8:05 PM" ou une fraction de jour Excel (0.84).
export function parseTime(value) {
  if (value instanceof Date) return { h: value.getHours(), mi: value.getMinutes() };
  if (typeof value === 'number') {
    if (value >= 0 && value < 1) {
      const minutes = Math.round(value * 1440);
      return { h: Math.floor(minutes / 60) % 24, mi: minutes % 60 };
    }
    return null;
  }
  if (isBlank(value)) return null;
  const m = String(value).trim().match(/(\d{1,2})\s*[:hH]\s*(\d{2})(?:\s*:\s*\d{2}(?:\.\d+)?)?\s*([AaPp][Mm])?/);
  if (!m) return null;
  let h = Number(m[1]);
  const mi = Number(m[2]);
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'pm';
    if (pm && h < 12) h += 12;
    if (!pm && h === 12) h = 0;
  }
  if (h > 23 || mi > 59) return null;
  return { h, mi };
}

// Découpe une date texte en nombres : "14/12/2026 20:15" -> [14, 12, 2026] + heure.
function splitDateText(text) {
  const s = String(text).trim().replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  const iso = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.*))?$/);
  if (iso) return { kind: 'ymd', a: Number(iso[1]), b: Number(iso[2]), c: Number(iso[3]), rest: iso[4] };
  const dmy = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s]+(.*))?$/);
  if (dmy) {
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    return { kind: 'xy', a: Number(dmy[1]), b: Number(dmy[2]), c: year, rest: dmy[4] };
  }
  return null;
}

// Jour/mois ou mois/jour ? On regarde les valeurs : "25/12" ne peut être que jour/mois.
// Par défaut, l'ordre tunisien et français : jour/mois/année.
export function detectDateOrder(values) {
  let dayFirst = 0;
  let monthFirst = 0;
  for (const v of values) {
    if (typeof v !== 'string') continue;
    const p = splitDateText(v);
    if (!p || p.kind !== 'xy') continue;
    if (p.a > 12 && p.b <= 12) dayFirst++;
    if (p.b > 12 && p.a <= 12) monthFirst++;
  }
  return monthFirst > dayFirst ? 'MDY' : 'DMY';
}

const validDay = (y, m, d) => {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

// Lit une date (texte, nombre Excel ou objet Date). Renvoie { y, m, d, h, mi, hasTime } ou null.
export function parseDate(value, order = 'DMY') {
  let p = null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) p = partsFromJsDate(value);
  else if (typeof value === 'number' && value > 20000 && value < 80000) p = partsFromSerial(value);
  else if (typeof value === 'string' && value.trim()) {
    const t = splitDateText(value);
    if (!t) return null;
    const [y, m, d] = t.kind === 'ymd' ? [t.a, t.b, t.c] : order === 'MDY' ? [t.c, t.a, t.b] : [t.c, t.b, t.a];
    const time = t.rest ? parseTime(t.rest) : null;
    p = { y, m, d, h: time?.h ?? 0, mi: time?.mi ?? 0, hasTime: Boolean(time) };
  }
  if (!p || !validDay(p.y, p.m, p.d)) return null;
  return p;
}

// Heure locale de Tunis (UTC+1 toute l'année) -> instant UTC au format ISO.
export const tunisToIso = ({ y, m, d, h, mi }) => new Date(Date.UTC(y, m - 1, d, h - 1, mi)).toISOString();

const dayKey = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;

// ----- Détection des colonnes ------------------------------------------------------------

// Certains exports commencent par un titre ("Rapport des ventes du ..."). On prend comme
// en-tête la ligne, parmi les 15 premières, qui ressemble le plus à des noms de colonnes.
export function findHeaderRow(rows) {
  let best = 0;
  let bestScore = -1;
  rows.slice(0, 15).forEach((row, i) => {
    const cells = row.filter((c) => !isBlank(c));
    if (cells.length < 2) return;
    let score = cells.length;
    for (const c of cells) {
      if (typeof c !== 'string') continue;
      const top = Math.max(...Object.keys(SYNONYMS).map((f) => headerScore(f, c)));
      if (top >= 60) score += 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

// Part des valeurs d'une colonne qui ressemblent à ce que le champ attend.
function contentScore(field, values) {
  const sample = values.filter((v) => !isBlank(v)).slice(0, 200);
  if (!sample.length) return 0;
  const share = (fn) => sample.filter(fn).length / sample.length;
  switch (field) {
    case 'date':
      return share((v) => parseDate(v) !== null || parseDate(v, 'MDY') !== null);
    case 'time':
      return share((v) => parseTime(v) !== null && !(typeof v === 'string' && splitDateText(v)));
    case 'quantity':
    case 'unitPrice':
    case 'lineTotal':
    case 'table':
      return share((v) => parseNumber(v) !== null);
    case 'product':
    case 'server':
    case 'category':
    case 'store':
      return share((v) => typeof v === 'string' && /\p{L}/u.test(v));
    default:
      return 1;
  }
}

// Propose une colonne pour chaque champ. headers : noms des colonnes ; rows : lignes de données.
// Renvoie { mapping: { champ: indexDeColonne | null }, confidence: { champ: 0..1 } }.
export function detectColumns(headers, rows) {
  const columns = headers.map((_, i) => rows.map((r) => r[i]));
  const candidates = [];
  for (const { key } of FIELDS) {
    headers.forEach((h, i) => {
      const hs = headerScore(key, h);
      if (!hs) return;
      const cs = contentScore(key, columns[i]);
      if (cs < 0.6) return; // le nom dit "date" mais les valeurs n'en sont pas
      candidates.push({ key, i, score: hs + cs * 20 });
    });
  }
  // Attribution gloutonne : le meilleur couple (champ, colonne) d'abord, chaque colonne une seule fois.
  candidates.sort((a, b) => b.score - a.score);
  const mapping = Object.fromEntries(FIELDS.map((f) => [f.key, null]));
  const confidence = Object.fromEntries(FIELDS.map((f) => [f.key, 0]));
  const used = new Set();
  for (const c of candidates) {
    if (mapping[c.key] !== null || used.has(c.i)) continue;
    mapping[c.key] = c.i;
    confidence[c.key] = Math.min(1, c.score / 120);
    used.add(c.i);
  }
  // Pas de colonne "date" reconnue par son nom : on prend la première colonne remplie de dates.
  if (mapping.date === null) {
    const i = columns.findIndex((col, idx) => !used.has(idx) && contentScore('date', col) >= 0.9);
    if (i >= 0) {
      mapping.date = i;
      confidence.date = 0.5;
      used.add(i);
    }
  }
  // Une colonne "date" qui contient aussi l'heure n'a pas besoin d'une colonne "heure".
  return { mapping, confidence };
}

// ----- Catégories ------------------------------------------------------------------------

export const CATEGORIES = ['Boissons chaudes', 'Boissons froides', 'Plats', 'Desserts', 'Snacks'];

const CATEGORY_WORDS = [
  ['Boissons chaudes', ['cafe', 'coffee', 'express', 'espresso', 'capucin', 'cappuccino', 'direct', 'creme', 'latte',
    'the', 'tea', 'chocolat chaud', 'drinking chocolate', 'hot', 'infusion', 'qahwa', '9ahwa', 'kahwa', 'chai', 'tay', 'قهوة', 'كابوسان',
    'شاي', 'تاي', 'americano', 'mocha', 'macchiato', 'nescafe']],
  ['Boissons froides', ['jus', 'juice', 'citronnade', 'limonade', 'eau', 'water', 'soda', 'cola', 'coca', 'fanta',
    'boga', 'smoothie', 'milkshake', 'frappe', 'glace', 'iced', 'mojito', 'cocktail', 'boisson', 'drink', 'عصير',
    'ماء', 'قازوز', 'gazouz', '3sir', 'citron']],
  ['Desserts', ['dessert', 'viennoiserie', 'sucre', 'sucree', 'patisseries', 'gateau', 'cake', 'tarte', 'patisserie', 'pastry', 'crepe', 'gaufre', 'glace', 'baklawa',
    'bambalouni', 'makroud', 'croissant', 'pain au chocolat', 'chocolat', 'eclair', 'flan', 'tiramisu', 'cookie',
    'muffin', 'brownie', 'macaron', 'mille feuille', 'fraisier', 'chou', 'scone', 'biscotti', 'حلو', 'مقروض',
    'بمبالوني', 'كريب']],
  ['Plats', ['plat', 'couscous', 'lablabi', 'ojja', 'kafteji', 'brik', 'pizza', 'pates', 'pasta', 'spaghetti',
    'salade', 'salad', 'menu', 'formule', 'poisson', 'poulet', 'viande', 'escalope', 'tajine', 'chakchouka', 'soupe',
    'chorba', 'lasagne', 'burger', 'كسكسي', 'لبلابي', 'عجة', 'بريك', 'شربة']],
  ['Snacks', ['sandwich', 'sale', 'salee', 'casse croute', 'panini', 'baguette', 'pain', 'bread', 'chapati', 'mlawi', 'tabouna', 'fricasse', 'tacos',
    'wrap', 'snack', 'chips', 'quiche', 'croque', 'ملاوي', 'خبز', 'فريكاسي', 'شباتي']],
];

const NORMALIZED_WORDS = CATEGORY_WORDS.map(([category, words]) => [category, words.map(normalizeHeader)]);
const categoryCache = new Map();

// Devine la catégorie SmartCaisse d'un produit à partir de son nom et de la catégorie de la caisse.
export function guessCategory(name, tillCategory = '') {
  const cacheKey = `${tillCategory}|${name}`;
  if (categoryCache.has(cacheKey)) return categoryCache.get(cacheKey);
  const text = ` ${normalizeHeader(`${tillCategory} ${name}`)} `;
  let found = 'Snacks';
  for (const [category, words] of NORMALIZED_WORDS) {
    if (words.some((w) => text.includes(` ${w} `) || (w.length > 4 && text.includes(w)))) {
      found = category;
      break;
    }
  }
  if (categoryCache.size < 5000) categoryCache.set(cacheKey, found);
  return found;
}

// ----- Construction des commandes --------------------------------------------------------

const CANCEL_WORDS = /annul|cancel|void|refund|rembours|supprim|ملغ|الغاء|إلغاء|alg/i;

const cleanName = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// Transforme les lignes de la caisse en commandes SmartCaisse.
// rows : lignes de données (sans l'en-tête) ; mapping : { champ: indexDeColonne | null }.
// options.store : ne garder qu'un point de vente (fichier multi-boutiques).
// Renvoie { orders, issues, stats }.
export function buildOrders(rows, mapping, options = {}) {
  const col = (row, field) => (mapping[field] === null || mapping[field] === undefined ? undefined : row[mapping[field]]);
  const order = detectDateOrder(rows.slice(0, 2000).map((r) => col(r, 'date')));
  const issues = { counts: {}, examples: [] };
  const skip = (reason, rowIndex) => {
    issues.counts[reason] = (issues.counts[reason] || 0) + 1;
    if (issues.examples.length < 8) issues.examples.push({ row: rowIndex, reason });
  };

  const tickets = new Map();
  let autoId = 0;
  rows.forEach((row, idx) => {
    const rowNumber = idx + 1;
    if (row.every(isBlank)) return;
    if (options.store && cleanName(col(row, 'store')) !== options.store) return;

    const when = parseDate(col(row, 'date'), order);
    if (!when) return skip('Date illisible', rowNumber);
    if (!when.hasTime || mapping.time !== null) {
      const t = parseTime(col(row, 'time'));
      if (t) Object.assign(when, t, { hasTime: true });
    }
    if (!when.hasTime) Object.assign(when, { h: 12, mi: 0 }); // pas d'heure : midi par défaut

    const name = cleanName(col(row, 'product'));
    if (!/[\p{L}\p{N}]/u.test(name)) return skip('Produit vide', rowNumber);
    if (/^(total|sous total|subtotal|المجموع)\b/i.test(normalizeHeader(name)))
      return skip('Ligne de total ignorée', rowNumber);

    const qtyRaw = parseNumber(col(row, 'quantity'));
    const quantity = qtyRaw === null ? 1 : qtyRaw;
    if (quantity <= 0) return skip('Quantité nulle ou retour', rowNumber);

    let unitPrice = parseNumber(col(row, 'unitPrice'));
    const lineTotal = parseNumber(col(row, 'lineTotal'));
    if (unitPrice === null && lineTotal !== null) unitPrice = lineTotal / quantity;
    if (unitPrice === null) return skip('Prix manquant', rowNumber);
    if (unitPrice < 0) return skip('Prix négatif (remise ou retour)', rowNumber);

    const ticketRaw = cleanName(col(row, 'ticket'));
    const server = cleanName(col(row, 'server'));
    const day = dayKey(when);
    // Sans n° de ticket : les lignes d'une même minute (et du même serveur) forment une commande.
    let id;
    if (ticketRaw) id = `${day}|${ticketRaw}`;
    else if (mapping.time !== null || when.hasTime) id = `${day}|${pad(when.h)}${pad(when.mi)}|${server}`;
    else id = `${day}|row${autoId++}`;

    let t = tickets.get(id);
    if (!t) {
      t = {
        key: id,
        at: tunisToIso(when),
        server,
        table: Math.max(1, Math.round(parseNumber(col(row, 'table')) || 1)),
        cancelled: false,
        lines: new Map(),
      };
      tickets.set(id, t);
    }
    if (CANCEL_WORDS.test(String(col(row, 'status') ?? ''))) t.cancelled = true;
    const category = cleanName(col(row, 'category'));
    const lineKey = `${name}|${unitPrice}`;
    const line = t.lines.get(lineKey);
    if (line) line.quantity += quantity;
    else t.lines.set(lineKey, { name, quantity, unitPrice: Math.round(unitPrice * 1000) / 1000, tillCategory: category });
  });

  const orders = [...tickets.values()].map((t) => ({
    key: t.key,
    at: t.at,
    server: t.server,
    table: t.table,
    status: t.cancelled ? 'annulee' : 'payee',
    lines: [...t.lines.values()].map((l) => ({
      name: l.name,
      quantity: Math.round(l.quantity * 1000) / 1000,
      unitPrice: l.unitPrice,
      category: guessCategory(l.name, l.tillCategory),
    })),
  }));
  orders.sort((a, b) => a.at.localeCompare(b.at));

  // Option de test / démonstration : un historique ancien (ex. jeu de données public) est décalé
  // pour finir hier. Le modèle apprend les jours de la semaine sur les dates décalées, donc la
  // cohérence est gardée ; seules les fêtes ne tombent plus aux bonnes dates.
  let shiftedDays = 0;
  if (options.shiftToRecent && orders.length) {
    const now = options.now ? new Date(options.now) : new Date();
    const lastDay = Date.parse(orders.at(-1).at.slice(0, 10));
    const yesterday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 86400000;
    shiftedDays = Math.max(0, Math.round((yesterday - lastDay) / 86400000));
    const shiftMs = shiftedDays * 86400000;
    if (shiftMs) for (const o of orders) o.at = new Date(Date.parse(o.at) + shiftMs).toISOString();
  }

  // Résumé affiché avant l'import.
  const products = new Map();
  const servers = new Set();
  let revenue = 0;
  let cancelled = 0;
  for (const o of orders) {
    if (o.server) servers.add(o.server);
    if (o.status === 'annulee') cancelled++;
    for (const l of o.lines) {
      if (o.status === 'payee') revenue += l.quantity * l.unitPrice;
      const p = products.get(l.name) || { name: l.name, quantity: 0, category: l.category, prices: [] };
      p.quantity += l.quantity;
      if (p.prices.length < 500) p.prices.push(l.unitPrice);
      products.set(l.name, p);
    }
  }
  const days = new Set(orders.map((o) => o.at.slice(0, 10)));
  const stats = {
    rows: rows.length,
    orders: orders.length,
    cancelled,
    revenue: Math.round(revenue * 1000) / 1000,
    from: orders[0]?.at ?? null,
    to: orders.at(-1)?.at ?? null,
    days: days.size,
    products: [...products.values()]
      .map(({ prices, ...p }) => ({ ...p, price: median(prices) }))
      .sort((a, b) => b.quantity - a.quantity),
    servers: [...servers],
    skipped: Object.values(issues.counts).reduce((s, n) => s + n, 0),
    dateOrder: order,
    shiftedDays,
  };
  return { orders, issues, stats };
}

function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Valeurs distinctes d'une colonne (pour choisir un point de vente).
export function distinctValues(rows, index, limit = 50) {
  if (index === null || index === undefined) return [];
  const seen = new Map();
  for (const r of rows) {
    const v = cleanName(r[index]);
    if (v) seen.set(v, (seen.get(v) || 0) + 1);
  }
  return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([v]) => v);
}

// ----- Lecture d'un fichier CSV ----------------------------------------------------------

// Devine le séparateur : celui qui donne le même nombre de colonnes (> 1) sur les premières lignes.
export function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ',';
  let bestScore = 0;
  for (const d of [';', ',', '\t', '|']) {
    const counts = lines.map((l) => splitCsvLine(l, d).length);
    const common = mode(counts);
    if (common < 2) continue;
    const score = counts.filter((c) => c === common).length * 10 + common;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

function mode(values) {
  const c = new Map();
  values.forEach((v) => c.set(v, (c.get(v) || 0) + 1));
  return [...c.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

function splitCsvLine(line, d) {
  return parseCsv(line, d)[0] || [];
}

// Lecteur CSV complet : guillemets, guillemets doublés, retours à la ligne dans un champ.
export function parseCsv(text, delimiter) {
  const d = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === '') inQuotes = true;
    else if (ch === d) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// Décode un fichier texte : UTF-8 si possible, sinon Windows-1252 (vieux logiciels de caisse).
export function decodeText(buffer) {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// Point d'entrée commun : un tableau de lignes brutes -> en-têtes + données + colonnes proposées.
export function prepareTable(table) {
  const headerRow = findHeaderRow(table);
  const width = Math.max(...table.slice(headerRow, headerRow + 50).map((r) => r.length));
  const headers = Array.from({ length: width }, (_, i) => {
    const h = table[headerRow][i];
    return isBlank(h) ? `Colonne ${i + 1}` : String(h).trim();
  });
  const rows = table.slice(headerRow + 1).filter((r) => r.some((c) => !isBlank(c)));
  const { mapping, confidence } = detectColumns(headers, rows.slice(0, 500));
  return { headers, rows, mapping, confidence, headerRow };
}

// Modèle à proposer aux gérants dont la caisse n'exporte rien d'utilisable.
export const TEMPLATE_CSV =
  'Date;Heure;Ticket;Produit;Quantité;Prix unitaire;Serveur;Statut\n' +
  '14/12/2026;08:05;1001;Café express;2;1,500;Sarra;\n' +
  '14/12/2026;08:05;1001;Croissant;1;1,200;Sarra;\n' +
  '14/12/2026;08:12;1002;Capucin;1;2,000;Sami;\n' +
  '14/12/2026;08:20;1003;Citronnade;2;3,500;Sami;Annulé\n';
