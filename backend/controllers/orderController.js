const Order = require('../models/Order');
const Product = require('../models/Product');
const asyncHandler = require('../utils/asyncHandler');

// Champs chargés avec populate() à chaque lecture de commande.
const POPULATE = [
  { path: 'server', select: 'name email' }, // relation 1:N User -> Order
  { path: 'items.product', select: 'name category' }, // relation N:N Order <-> Product
];

// Un serveur ne peut agir que sur ses propres commandes ; l'admin sur toutes.
const canAccess = (user, order) =>
  user.role === 'admin' || order.server._id.toString() === user._id.toString();

// @desc   Liste des commandes (?status=en_cours|payee|annulee)
// @route  GET /api/orders  (privée)
const getOrders = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role !== 'admin') filter.server = req.user._id; // un serveur ne voit que les siennes
  if (req.query.status) filter.status = req.query.status;

  const orders = await Order.find(filter).populate(POPULATE).sort({ createdAt: -1 }).limit(200);
  res.status(200).json(orders);
});

// @desc   Une commande
// @route  GET /api/orders/:id  (privée)
const getOrderById = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id).populate(POPULATE);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!canAccess(req.user, order)) {
    res.status(403);
    throw new Error('Accès refusé à cette commande');
  }
  res.status(200).json(order);
});

// @desc   Créer une commande
// @route  POST /api/orders  (privée)
// Corps attendu : { tableNumber: 4, items: [{ product: "<id>", quantity: 2 }, ...] }
const createOrder = asyncHandler(async (req, res) => {
  const { tableNumber, items } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    res.status(400);
    throw new Error('La commande doit contenir au moins un produit');
  }

  // On récupère les produits en base : le prix vient du serveur, jamais du client
  // (sinon un client malveillant pourrait envoyer un prix de 0 DT).
  const ids = items.map((i) => i.product);
  const products = await Product.find({ _id: { $in: ids }, available: true });

  const orderItems = items.map((item) => {
    const product = products.find((p) => p._id.toString() === item.product);
    if (!product) {
      res.status(400);
      throw new Error(`Produit introuvable ou indisponible : ${item.product}`);
    }
    if (!Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1) {
      res.status(400);
      throw new Error('Quantité minimale : 1');
    }
    return { product: product._id, quantity: Number(item.quantity), unitPrice: product.price };
  });

  const total = orderItems.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);

  const order = await Order.create({
    tableNumber,
    server: req.user._id,
    items: orderItems,
    total: Math.round(total * 1000) / 1000, // le dinar compte 1000 millimes
  });

  await order.populate(POPULATE);
  res.status(201).json(order);
});

// @desc   Encaisser ou annuler une commande
// @route  PUT /api/orders/:id/status  (privée)
// Corps : { status: "payee" } ou { status: "annulee", cancelReason: "..." }
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, cancelReason } = req.body;

  if (!['payee', 'annulee'].includes(status)) {
    res.status(400);
    throw new Error('Statut invalide (payee ou annulee)');
  }

  const order = await Order.findById(req.params.id).populate(POPULATE);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (!canAccess(req.user, order)) {
    res.status(403);
    throw new Error('Accès refusé à cette commande');
  }
  if (order.status !== 'en_cours') {
    res.status(400);
    throw new Error('Seule une commande en cours peut être modifiée');
  }
  if (status === 'annulee' && !cancelReason) {
    res.status(400);
    throw new Error("Le motif d'annulation est obligatoire");
  }

  order.status = status;
  if (status === 'payee') order.paidAt = new Date();
  if (status === 'annulee') order.cancelReason = cancelReason;
  await order.save();

  res.status(200).json(order);
});

// @desc   Supprimer une commande
// @route  DELETE /api/orders/:id  (admin)
const deleteOrder = asyncHandler(async (req, res) => {
  const order = await Order.findByIdAndDelete(req.params.id);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  res.status(200).json({ message: 'Commande supprimée' });
});

module.exports = { getOrders, getOrderById, createOrder, updateOrderStatus, deleteOrder };
