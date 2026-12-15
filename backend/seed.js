// Script de données de démonstration : npm run seed
// ATTENTION : il vide la base avant de la remplir.
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');
const User = require('./models/User');
const Profile = require('./models/Profile');
const Product = require('./models/Product');
const Order = require('./models/Order');
const Review = require('./models/Review');

// Générateur pseudo-aléatoire avec graine : les mêmes données à chaque exécution.
let seed = 42;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};
const pick = (arr) => arr[Math.floor(random() * arr.length)];

const PRODUCTS = [
  { name: 'Express', category: 'Boissons chaudes', price: 2.5, cost: 0.6 },
  { name: 'Capucin', category: 'Boissons chaudes', price: 3, cost: 0.8 },
  { name: 'Cappuccino', category: 'Boissons chaudes', price: 4.5, cost: 1.2 },
  { name: 'Thé à la menthe', category: 'Boissons chaudes', price: 2.5, cost: 0.4 },
  { name: 'Citronnade', category: 'Boissons froides', price: 4, cost: 1 },
  { name: 'Jus de fraise', category: 'Boissons froides', price: 4.5, cost: 4.8 }, // marge négative (alerte)
  { name: 'Eau minérale', category: 'Boissons froides', price: 1.5, cost: 0.6 },
  { name: 'Ojja merguez', category: 'Plats', price: 14, cost: 5 },
  { name: 'Couscous poisson', category: 'Plats', price: 22, cost: 9 },
  { name: 'Lablabi', category: 'Plats', price: 6, cost: 1.8 },
  { name: 'Bambalouni', category: 'Desserts', price: 2, cost: 0.5 },
  { name: 'Crêpe chocolat', category: 'Desserts', price: 7, cost: 2 },
  { name: 'Fondant au chocolat', category: 'Desserts', price: 9, cost: 3 }, // jamais vendu (alerte)
  { name: 'Chapati thon', category: 'Snacks', price: 5, cost: 2 },
];

// Heures d'ouverture avec un poids : plus le poids est élevé, plus il y a de clients.
const HOURS = [
  [8, 3], [9, 4], [10, 3], [11, 1], [12, 3], [13, 4], [14, 2], [15, 1],
  [16, 2], [17, 2], [18, 3], [19, 4], [20, 5], [21, 5], [22, 3],
];
const weightedHour = () => {
  const total = HOURS.reduce((s, [, w]) => s + w, 0);
  let r = random() * total;
  for (const [h, w] of HOURS) {
    if ((r -= w) <= 0) return h;
  }
  return 20;
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connecté, nettoyage de la base...');
  await Promise.all([
    User.deleteMany(),
    Profile.deleteMany(),
    Product.deleteMany(),
    Order.deleteMany(),
    Review.deleteMany(),
  ]);

  // User.create (et non insertMany) pour déclencher le hachage des mots de passe.
  const admin = await User.create({ name: 'Mehdi Gérant', email: 'admin@smartcaisse.tn', password: 'admin123', role: 'admin' });
  const sarra = await User.create({ name: 'Sarra Ben Ali', email: 'sarra@smartcaisse.tn', password: 'serveur123' });
  const sami = await User.create({ name: 'Sami Trabelsi', email: 'sami@smartcaisse.tn', password: 'serveur123' });

  await Profile.create([
    { user: admin._id, phone: '+216 20 000 001', position: 'Gérant', bio: 'Gérant du café', hireDate: new Date('2022-03-01') },
    { user: sarra._id, phone: '+216 20 000 002', position: 'Serveur', hireDate: new Date('2024-06-15') },
    { user: sami._id, phone: '+216 20 000 003', position: 'Serveur', hireDate: new Date('2025-09-01') },
  ]);

  const products = await Product.create(PRODUCTS);
  const sellable = products.filter((p) => p.name !== 'Fondant au chocolat');
  const drinks = sellable.filter((p) => p.category.startsWith('Boissons'));
  const byName = Object.fromEntries(products.map((p) => [p.name, p]));
  const platIds = new Set(products.filter((p) => p.category === 'Plats').map((p) => p._id.toString()));

  // 120 jours de commandes (assez pour que le modèle IA puisse apprendre), plus nombreuses le week-end.
  const DAYS = 120;
  const orders = [];
  const now = Date.now();
  for (let d = DAYS - 1; d >= 0; d--) {
    const day = new Date(now - d * 24 * 3600 * 1000);
    const weekend = [0, 5, 6].includes(day.getUTCDay()); // vendredi, samedi, dimanche
    let count = (weekend ? 28 : 18) + Math.floor(random() * 6);
    // Anomalie volontaire n° 1 : il y a 6 jours, une journée très faible (panne, fermeture anticipée...).
    if (d === 6) count = Math.floor(count * 0.3);

    for (let i = 0; i < count; i++) {
      const at = new Date(day);
      at.setUTCHours(weightedHour() - 1, Math.floor(random() * 60), 0, 0); // heure de Tunis = UTC+1
      if (at.getTime() > now) continue; // pas de commandes dans le futur

      const lines = 1 + Math.floor(random() * 3);
      const items = [];
      const add = (p) => {
        if (!items.find((it) => it.product.equals(p._id))) {
          items.push({ product: p._id, quantity: 1 + Math.floor(random() * 3), unitPrice: p.price });
        }
      };
      // Anomalie volontaire n° 2 : la citronnade ne se vend plus depuis 9 jours (rupture de stock).
      const choose = () => {
        const p = random() < 0.6 ? pick(drinks) : pick(sellable);
        return d < 9 && p.name === 'Citronnade' ? byName['Eau minérale'] : p;
      };
      for (let l = 0; l < lines; l++) add(choose());

      // Habitudes réalistes, que l'analyse des paniers doit retrouver :
      // un plat est souvent accompagné d'une eau, un dessert d'un café, le lablabi d'un thé.
      const has = (name) => items.some((it) => it.product.equals(byName[name]._id));
      if (items.some((it) => platIds.has(it.product.toString())) && random() < 0.55) add(byName['Eau minérale']);
      if ((has('Crêpe chocolat') || has('Bambalouni')) && random() < 0.45) add(byName['Capucin']);
      if (has('Lablabi') && random() < 0.4) add(byName['Thé à la menthe']);
      const total = Math.round(items.reduce((s, it) => s + it.quantity * it.unitPrice, 0) * 1000) / 1000;

      const server = random() < 0.5 ? sarra : sami;
      // Sami annule beaucoup plus de commandes : le tableau de bord doit le détecter.
      const cancelled = random() < (server === sami ? 0.2 : 0.03);
      orders.push({
        tableNumber: 1 + Math.floor(random() * 12),
        server: server._id,
        items,
        total,
        status: cancelled ? 'annulee' : 'payee',
        paidAt: cancelled ? undefined : at,
        cancelReason: cancelled ? pick(['Erreur de saisie', 'Client parti', 'Produit indisponible']) : undefined,
        createdAt: at,
        updatedAt: at,
      });
    }
  }
  // timestamps: false pour garder nos dates passées au lieu de "maintenant".
  const created = await Order.insertMany(orders, { timestamps: false });

  // Deux commandes en cours (pour tester l'encaissement dans l'interface).
  await Order.create([
    { tableNumber: 3, server: sarra._id, items: [{ product: products[0]._id, quantity: 2, unitPrice: products[0].price }], total: 5 },
    { tableNumber: 7, server: sami._id, items: [{ product: products[7]._id, quantity: 1, unitPrice: products[7].price }], total: 14 },
  ]);

  // Avis sur environ 15 % des commandes payées.
  const comments = {
    5: ['Excellent, merci !', 'Service rapide et souriant', 'Le meilleur capucin de Sousse'],
    4: ['Très bien', 'Bon rapport qualité-prix'],
    3: ['Correct', 'Un peu bruyant'],
    2: ['Attente trop longue', 'Plat arrivé froid'],
    1: ['Très déçu, une heure d\'attente'],
  };
  const reviews = created
    .filter((o) => o.status === 'payee' && random() < 0.15)
    .map((o) => {
      const r = random();
      const rating = r < 0.45 ? 5 : r < 0.75 ? 4 : r < 0.88 ? 3 : r < 0.96 ? 2 : 1;
      const at = new Date(o.paidAt.getTime() + 30 * 60 * 1000);
      return { order: o._id, rating, comment: pick(comments[rating]), createdAt: at, updatedAt: at };
    });
  await Review.insertMany(reviews, { timestamps: false });

  console.log(`OK : 3 utilisateurs, ${products.length} produits, ${created.length + 2} commandes, ${reviews.length} avis.`);
  console.log('Admin : admin@smartcaisse.tn / admin123 — Serveurs : sarra@ / sami@smartcaisse.tn / serveur123');
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
