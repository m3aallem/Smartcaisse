const express = require('express');
const { importOrders, getBatches, deleteBatch } = require('../controllers/importController');
const { protect, authorize } = require('../middlewares/authMiddleware');

const router = express.Router();

router.use(protect, authorize('admin')); // seul le gérant importe l'historique de sa caisse

// Un paquet de 2 000 commandes pèse quelques centaines de Ko : on relève la limite pour cette route.
router.post('/orders', express.json({ limit: '10mb' }), importOrders);
router.get('/batches', getBatches);
router.delete('/batches/:batch', deleteBatch);

module.exports = router;
