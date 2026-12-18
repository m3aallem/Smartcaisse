const Order = require('../models/Order');
const Product = require('../models/Product');
const asyncHandler = require('../utils/asyncHandler');
const { getAiMenuInsights } = require('../services/aiService');

const ANALYSIS_DAYS = 60; // période analysée pour le menu et les paniers
const DAY_MS = 24 * 60 * 60 * 1000;

// Prépare les données pour le service IA : commandes payées récentes et catalogue des produits.
const loadMenuData = async () => {
  const since = new Date(Date.now() - ANALYSIS_DAYS * DAY_MS);
  const [orders, products] = await Promise.all([
    // .lean() : objets JavaScript simples, plus rapides que des documents Mongoose (lecture seule).
    Order.find({ status: 'payee', paidAt: { $gte: since } }, 'items paidAt').sort({ paidAt: 1 }).lean(),
    Product.find({}, 'name category price cost available').lean(),
  ]);
  const productIds = new Set(products.map((p) => p._id.toString()));
  return {
    orders: orders
      .map((o) => ({
        lines: o.items
          .filter((i) => productIds.has(i.product.toString())) // on ignore les produits supprimés
          .map((i) => ({ product_id: i.product.toString(), quantity: i.quantity, unit_price: i.unitPrice })),
      }))
      .filter((o) => o.lines.length > 0),
    products: products.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      category: p.category,
      price: p.price,
      cost: p.cost || 0,
      available: p.available,
    })),
    fingerprint: `${orders.length}|${orders.at(-1)?.paidAt?.toISOString()}|${products.length}|${products
      .map((p) => `${p.price}/${p.cost}/${p.available}`)
      .join(',')}`,
  };
};

const fetchInsights = async () => {
  const { orders, products, fingerprint } = await loadMenuData();
  if (orders.length === 0) return { insights: null, reason: 'Aucune commande payée sur la période.' };
  const insights = await getAiMenuInsights(orders, products, fingerprint);
  return { insights, reason: insights ? null : 'Service IA indisponible pour le moment.' };
};

// @desc   Analyse du menu (Kasavana et Smith) et des paniers (produits achetés ensemble)
// @route  GET /api/stats/menu  (admin)
const getMenuInsights = asyncHandler(async (req, res) => {
  const { insights, reason } = await fetchInsights();
  if (!insights) {
    return res.status(200).json({ available: false, message: reason, periodDays: ANALYSIS_DAYS });
  }
  res.status(200).json({ available: true, periodDays: ANALYSIS_DAYS, ...insights });
});

// @desc   Suggestions pour la caisse : produits souvent pris avec ceux du panier
// @route  GET /api/products/suggestions?ids=<id1>,<id2>  (privée)
const getSuggestions = asyncHandler(async (req, res) => {
  const cartIds = String(req.query.ids || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  if (cartIds.length === 0) return res.status(200).json([]);

  const { insights } = await fetchInsights();
  if (!insights) return res.status(200).json([]); // sans IA, la caisse fonctionne simplement sans suggestion

  // On réunit les suggestions de chaque produit du panier, sans proposer ce qui y est déjà.
  const best = new Map();
  for (const id of cartIds) {
    for (const s of insights.baskets.suggestions[id] || []) {
      if (cartIds.includes(s.product_id)) continue;
      const current = best.get(s.product_id);
      if (!current || s.lift > current.lift) best.set(s.product_id, { ...s, because: id });
    }
  }
  const top = [...best.values()].sort((a, b) => b.lift - a.lift).slice(0, 3);
  const products = await Product.find({ _id: { $in: top.map((s) => s.product_id) }, available: true }).lean();
  const names = Object.fromEntries(insights.menu.map((m) => [m.product_id, m.name]));

  res.status(200).json(
    top
      .map((s) => {
        const product = products.find((p) => p._id.toString() === s.product_id);
        if (!product) return null;
        return {
          _id: product._id,
          name: product.name,
          price: product.price,
          confidencePct: s.confidence_pct,
          lift: s.lift,
          becauseName: names[s.because] || null,
          reason: `${Math.round(s.confidence_pct)} % des clients qui prennent « ${names[s.because] || 'ce produit'} » le prennent aussi`,
        };
      })
      .filter(Boolean)
  );
});

module.exports = { getMenuInsights, getSuggestions, fetchInsights };
