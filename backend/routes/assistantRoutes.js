const express = require('express');
const { ask } = require('../controllers/assistantController');
const { protect, authorize } = require('../middlewares/authMiddleware');

const router = express.Router();

// Réservé au gérant : l'assistant donne accès à toutes les données du café.
router.post('/ask', protect, authorize('admin'), ask);

module.exports = router;
