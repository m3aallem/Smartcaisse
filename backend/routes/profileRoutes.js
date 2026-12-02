const express = require('express');
const { getMyProfile, upsertMyProfile } = require('../controllers/profileController');
const { protect } = require('../middlewares/authMiddleware');

const router = express.Router();

router.route('/me').get(protect, getMyProfile).put(protect, upsertMyProfile);

module.exports = router;
