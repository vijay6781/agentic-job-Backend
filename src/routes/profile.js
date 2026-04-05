const express = require('express');
const { getProfile, updateProfile } = require('../controllers/profileController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// All profile routes require auth
router.use(authenticate);

// ─── GET  /api/profile ─────────────────────────────────────────────────────────
router.get('/', getProfile);

// ─── PUT  /api/profile ─────────────────────────────────────────────────────────
router.put('/', updateProfile);

module.exports = router;
