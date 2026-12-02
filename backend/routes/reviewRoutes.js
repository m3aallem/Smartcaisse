const express = require('express');
const { createReview, getReviews, deleteReview } = require('../controllers/reviewController');
const { protect, authorize } = require('../middlewares/authMiddleware');

const router = express.Router();

// POST est publique : le client laisse son avis sans compte (lien / QR code).
router.route('/').post(createReview).get(protect, authorize('admin'), getReviews);
router.delete('/:id', protect, authorize('admin'), deleteReview);

module.exports = router;
