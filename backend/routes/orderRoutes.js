const express = require('express');
const {
  getOrders,
  getOrderById,
  createOrder,
  updateOrderStatus,
  deleteOrder,
} = require('../controllers/orderController');
const { protect, authorize } = require('../middlewares/authMiddleware');

const router = express.Router();

router.use(protect); // toutes les routes de commandes sont privées

router.route('/').get(getOrders).post(createOrder);
router.route('/:id').get(getOrderById).delete(authorize('admin'), deleteOrder);
router.put('/:id/status', updateOrderStatus);

module.exports = router;
