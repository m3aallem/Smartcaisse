const Review = require('../models/Review');
const Order = require('../models/Order');
const asyncHandler = require('../utils/asyncHandler');

// @desc   Un client laisse un avis sur sa commande (lien ou QR code, sans compte)
// @route  POST /api/reviews  (publique)
const createReview = asyncHandler(async (req, res) => {
  const { order: orderId, rating, comment, customerName } = req.body;

  const order = await Order.findById(orderId);
  if (!order) {
    res.status(404);
    throw new Error('Commande introuvable');
  }
  if (order.status !== 'payee') {
    res.status(400);
    throw new Error('On ne peut noter qu\'une commande payée');
  }
  const already = await Review.findOne({ order: orderId });
  if (already) {
    res.status(409);
    throw new Error('Un avis a déjà été laissé pour cette commande');
  }

  const review = await Review.create({ order: orderId, rating, comment, customerName });
  res.status(201).json(review);
});

// @desc   Liste des avis avec la commande et son serveur
// @route  GET /api/reviews  (admin)
const getReviews = asyncHandler(async (req, res) => {
  // populate imbriqué : Review -> Order -> User (le serveur)
  const reviews = await Review.find()
    .populate({
      path: 'order',
      select: 'tableNumber total paidAt server',
      populate: { path: 'server', select: 'name' },
    })
    .sort({ createdAt: -1 });
  res.status(200).json(reviews);
});

// @desc   Supprimer un avis
// @route  DELETE /api/reviews/:id  (admin)
const deleteReview = asyncHandler(async (req, res) => {
  const review = await Review.findByIdAndDelete(req.params.id);
  if (!review) {
    res.status(404);
    throw new Error('Avis introuvable');
  }
  res.status(200).json({ message: 'Avis supprimé' });
});

module.exports = { createReview, getReviews, deleteReview };
