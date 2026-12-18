const crypto = require('crypto');
const Order = require('../models/Order');
const Product = require('../models/Product');
const User = require('../models/User');
const asyncHandler = require('../utils/asyncHandler');

// Import de l'historique d'une autre caisse.
// Le navigateur lit le fichier (CSV / Excel), reconnaît les colonnes et regroupe les lignes en
// tickets ; il envoie ici des paquets de commandes déjà propres :
//   { batch: "imp_...", orders: [{ key, at, server, table, status, lines: [{ name, quantity, unitPrice, category }] }] }
// Le serveur crée les produits et les serveurs manquants, ignore les tickets déjà importés
// (même clé "jour|ticket") et enregistre les commandes avec leur vraie date.

const MAX_ORDERS_PER_REQUEST = 2000;
const CASE_INSENSITIVE = { locale: 'fr', strength: 2 }; // "Café" = "café" = "CAFE"
const lower = (s) => String(s).trim().toLocaleLowerCase('fr');
const round3 = (n) => Math.round(n * 1000) / 1000;

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// Vérifie un paquet envoyé par le navigateur ; renvoie un message d'erreur ou null.
function validate(body) {
  const { batch, orders } = body || {};
  if (typeof batch !== 'string' || !/^imp_[\w-]{4,60}$/.test(batch)) return "Identifiant d'import invalide";
  if (!Array.isArray(orders) || orders.length === 0) return 'Aucune commande à importer';
  if (orders.length > MAX_ORDERS_PER_REQUEST) return `Au plus ${MAX_ORDERS_PER_REQUEST} commandes par envoi`;
  for (const o of orders) {
    if (typeof o.key !== 'string' || !o.key || o.key.length > 200) return 'Commande sans identifiant';
    const at = new Date(o.at);
    if (Number.isNaN(at.getTime()) || at.getTime() > Date.now() + 86400000) return `Date invalide : ${o.at}`;
    if (!Array.isArray(o.lines) || o.lines.length === 0) return `Ticket ${o.key} sans produit`;
    for (const l of o.lines) {
      if (typeof l.name !== 'string' || !l.name.trim() || l.name.length > 120) return `Nom de produit invalide (${o.key})`;
      if (!(Number(l.quantity) > 0)) return `Quantité invalide (${o.key})`;
      if (!(Number(l.unitPrice) >= 0)) return `Prix invalide (${o.key})`;
    }
  }
  return null;
}

// Retrouve (ou crée) les produits du paquet. Renvoie { byName: Map(nom minuscule -> _id), created }.
async function resolveProducts(orders) {
  const seen = new Map(); // nom minuscule -> { name, category, prices }
  for (const o of orders) {
    for (const l of o.lines) {
      const k = lower(l.name);
      const p = seen.get(k) || { name: l.name.trim(), category: l.category, prices: [] };
      p.prices.push(Number(l.unitPrice));
      seen.set(k, p);
    }
  }
  const names = [...seen.values()].map((p) => p.name);
  const existing = await Product.find({ name: { $in: names } }, 'name').collation(CASE_INSENSITIVE);
  const byName = new Map(existing.map((p) => [lower(p.name), p._id]));

  const missing = [...seen.entries()].filter(([k]) => !byName.has(k));
  let created = 0;
  for (const [k, p] of missing) {
    const category = Product.CATEGORIES.includes(p.category) ? p.category : 'Snacks';
    try {
      // cost: 0 -> le gérant le renseignera dans "Produits" pour avoir les marges.
      const doc = await Product.create({ name: p.name, category, price: round3(median(p.prices)), cost: 0 });
      byName.set(k, doc._id);
      created++;
    } catch (err) {
      if (err.code !== 11000) throw err; // créé entre-temps par un autre envoi : on le relit
      const doc = await Product.findOne({ name: p.name }).collation(CASE_INSENSITIVE);
      byName.set(k, doc._id);
    }
  }
  return { byName, created };
}

// Retrouve (ou crée) les serveurs nommés dans l'export. Sans nom : le gérant qui importe.
// Les comptes créés reçoivent un mot de passe aléatoire : ils servent aux statistiques,
// le gérant peut ensuite les supprimer ou leur donner un vrai accès.
async function resolveServers(orders, fallbackId) {
  const names = [...new Set(orders.map((o) => String(o.server || '').trim()).filter(Boolean))];
  const byName = new Map();
  if (!names.length) return { byName, created: 0, fallbackId };
  const existing = await User.find({ name: { $in: names } }, 'name').collation(CASE_INSENSITIVE);
  existing.forEach((u) => byName.set(lower(u.name), u._id));
  let created = 0;
  for (const name of names) {
    if (byName.has(lower(name))) continue;
    const slug = name.normalize('NFD').replace(/[^\w]+/g, '.').replace(/^\.+|\.+$/g, '').toLowerCase() || 'serveur';
    const user = await User.create({
      name: name.slice(0, 60),
      email: `${slug}.${crypto.randomBytes(3).toString('hex')}@import.smartcaisse.local`,
      password: crypto.randomBytes(18).toString('base64'),
      role: 'serveur',
    });
    byName.set(lower(name), user._id);
    created++;
  }
  return { byName, created, fallbackId };
}

// @desc   Importer un paquet de commandes venant de l'export d'une caisse
// @route  POST /api/import/orders  (admin)
const importOrders = asyncHandler(async (req, res) => {
  const error = validate(req.body);
  if (error) {
    res.status(400);
    throw new Error(error);
  }
  const { batch, orders } = req.body;

  // Tickets déjà importés (même fichier envoyé deux fois, ou exports qui se chevauchent).
  const keys = orders.map((o) => o.key);
  const already = new Set(await Order.distinct('importKey', { importKey: { $in: keys } }));
  const fresh = [];
  const seenInBatch = new Set();
  for (const o of orders) {
    if (already.has(o.key) || seenInBatch.has(o.key)) continue;
    seenInBatch.add(o.key);
    fresh.push(o);
  }

  const products = fresh.length ? await resolveProducts(fresh) : { byName: new Map(), created: 0 };
  const servers = fresh.length ? await resolveServers(fresh, req.user._id) : { byName: new Map(), created: 0 };

  const docs = fresh.map((o) => {
    const at = new Date(o.at);
    const items = o.lines.map((l) => ({
      product: products.byName.get(lower(l.name)),
      quantity: round3(Number(l.quantity)),
      unitPrice: round3(Number(l.unitPrice)),
    }));
    const cancelled = o.status === 'annulee';
    return {
      tableNumber: Math.min(999, Math.max(1, Math.round(Number(o.table) || 1))),
      server: servers.byName.get(lower(o.server || '')) || req.user._id,
      items,
      total: round3(items.reduce((s, i) => s + i.quantity * i.unitPrice, 0)),
      status: cancelled ? 'annulee' : 'payee',
      paidAt: cancelled ? undefined : at,
      cancelReason: cancelled ? 'Annulée dans la caisse' : undefined,
      importKey: o.key,
      importBatch: batch,
      createdAt: at,
      updatedAt: at,
    };
  });

  let inserted = 0;
  if (docs.length) {
    try {
      // timestamps: false pour garder la vraie date de la vente ; ordered: false pour continuer
      // si un ticket a été importé entre-temps par un autre envoi (doublon refusé par l'index).
      const result = await Order.insertMany(docs, { timestamps: false, ordered: false });
      inserted = result.length;
    } catch (err) {
      if (!err.writeErrors && err.code !== 11000) throw err;
      inserted = err.insertedDocs?.length ?? docs.length - (err.writeErrors?.length || 1);
    }
  }

  res.status(201).json({
    received: orders.length,
    inserted,
    skipped: orders.length - inserted, // déjà importées (ou refusées)
    productsCreated: products.created,
    serversCreated: servers.created,
  });
});

// @desc   Liste des imports déjà faits
// @route  GET /api/import/batches  (admin)
const getBatches = asyncHandler(async (req, res) => {
  const batches = await Order.aggregate([
    { $match: { importBatch: { $type: 'string' } } },
    {
      $group: {
        _id: '$importBatch',
        orders: { $sum: 1 },
        revenue: { $sum: { $cond: [{ $eq: ['$status', 'payee'] }, '$total', 0] } },
        from: { $min: '$createdAt' },
        to: { $max: '$createdAt' },
      },
    },
    { $sort: { _id: -1 } },
    { $limit: 50 },
  ]);
  res.status(200).json(
    batches.map((b) => ({ batch: b._id, orders: b.orders, revenue: round3(b.revenue), from: b.from, to: b.to }))
  );
});

// @desc   Annuler un import : supprime ses commandes (les produits créés restent au menu)
// @route  DELETE /api/import/batches/:batch  (admin)
const deleteBatch = asyncHandler(async (req, res) => {
  const { batch } = req.params;
  if (!/^imp_[\w-]{4,60}$/.test(batch)) {
    res.status(400);
    throw new Error("Identifiant d'import invalide");
  }
  const { deletedCount } = await Order.deleteMany({ importBatch: batch });
  if (!deletedCount) {
    res.status(404);
    throw new Error('Import introuvable');
  }
  res.status(200).json({ deleted: deletedCount });
});

module.exports = { importOrders, getBatches, deleteBatch };
