const express = require('express');
const {
  getMatchedJobs,
  searchJobs,
  getJob,
  toggleSaveJob,
  markApplied,
  getSavedJobs,
} = require('../controllers/jobController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// ─── GET /api/jobs/search  (public) ───────────────────────────────────────────
router.get('/search', searchJobs);

// ─── GET /api/jobs/:jobId  (public) ───────────────────────────────────────────
router.get('/:jobId', getJob);

// ─── All routes below require auth ────────────────────────────────────────────
router.use(authenticate);

// ─── GET  /api/jobs              — matched jobs for user ─────────────────────
router.get('/', getMatchedJobs);

// ─── GET  /api/jobs/saved        — saved jobs ────────────────────────────────
router.get('/saved/list', getSavedJobs);

// ─── POST /api/jobs/:jobId/save  — toggle save ───────────────────────────────
router.post('/:jobId/save', toggleSaveJob);

// ─── POST /api/jobs/:jobId/apply — mark as applied ───────────────────────────
router.post('/:jobId/apply', markApplied);

module.exports = router;
