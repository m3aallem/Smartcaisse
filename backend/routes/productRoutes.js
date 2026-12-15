const express = require('express');
const {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
} = require('../controllers/productController');
const { protect, authorize } = require('../middlewares/authMiddleware');
const { getSuggestions } = require('../controllers/insightsController');

const router = express.Router();

// Suggestions pour la caisse : déclarée AVANT '/:id', sinon "suggestions" serait pris pour un identifiant.
router.get('/suggestions', protect, getSuggestions);

// Lecture : tout utilisateur connecté. Écriture : admin seulement.
router.route('/').get(protect, getProducts).post(protect, authorize('admin'), createProduct);
router
  .route('/:id')
  .get(protect, getProductById)
  .put(protect, authorize('admin'), updateProduct)
  .delete(protect, authorize('admin'), deleteProduct);

module.exports = router;
