const express = require('express');
const { getDashboard } = require('../controllers/statsController');
const { getMenuInsights } = require('../controllers/insightsController');
const { protect, authorize } = require('../middlewares/authMiddleware');

const router = express.Router();

router.get('/dashboard', protect, authorize('admin'), getDashboard);
router.get('/menu', protect, authorize('admin'), getMenuInsights);

module.exports = router;
