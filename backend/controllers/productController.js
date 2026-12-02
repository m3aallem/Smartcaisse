const Product = require('../models/Product');
const asyncHandler = require('../utils/asyncHandler');

// @desc   Liste des produits (filtres optionnels ?category=...&available=true)
// @route  GET /api/products  (privée)
const getProducts = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.category) filter.category = req.query.category;
  if (req.query.available !== undefined) filter.available = req.query.available === 'true';

  const products = await Product.find(filter).sort({ category: 1, name: 1 });
  res.status(200).json(products);
});

// @desc   Un produit
// @route  GET /api/products/:id  (privée)
const getProductById = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    res.status(404);
    throw new Error('Produit introuvable');
  }
  res.status(200).json(product);
});

// @desc   Créer un produit
// @route  POST /api/products  (admin)
const createProduct = asyncHandler(async (req, res) => {
  const { name, category, price, cost, available } = req.body;
  const product = await Product.create({ name, category, price, cost, available });
  res.status(201).json(product); // 201 Created
});

// @desc   Modifier un produit
// @route  PUT /api/products/:id  (admin)
const updateProduct = asyncHandler(async (req, res) => {
  const { name, category, price, cost, available } = req.body;
  const product = await Product.findByIdAndUpdate(
    req.params.id,
    { name, category, price, cost, available },
    { returnDocument: 'after', runValidators: true }
  );
  if (!product) {
    res.status(404);
    throw new Error('Produit introuvable');
  }
  res.status(200).json(product);
});

// @desc   Supprimer un produit
// @route  DELETE /api/products/:id  (admin)
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findByIdAndDelete(req.params.id);
  if (!product) {
    res.status(404);
    throw new Error('Produit introuvable');
  }
  res.status(200).json({ message: 'Produit supprimé' });
});

module.exports = { getProducts, getProductById, createProduct, updateProduct, deleteProduct };
