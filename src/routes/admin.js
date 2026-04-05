const express = require('express');
const { asyncHandler } = require('../middleware/errorHandler');
const { authenticate } = require('../middleware/auth');
const { scraperQueue, matchingQueue, notificationQueue } = require('../queues/matchingQueue');
const { query } = require('../config/db');

const router = express.Router();

// Simple admin guard — in production, replace with a role check
const adminOnly = (req, res, next) => {
  const adminKey = req.headers['x-admin-key'];
  if (adminKey !== process.env.ADMIN_SECRET_KEY) {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  next();
};

router.use(adminOnly);

// ─── GET /api/admin/stats ──────────────────────────────────────────────────────
router.get('/stats', asyncHandler(async (req, res) => {
  const [users, jobs, companies, matches] = await Promise.all([
    query('SELECT COUNT(*) FROM users'),
    query('SELECT COUNT(*) FROM jobs WHERE is_active = true'),
    query('SELECT COUNT(*) FROM companies WHERE is_active = true'),
    query('SELECT COUNT(*) FROM job_matches WHERE score >= 65'),
  ]);

  res.json({
    success: true,
    stats: {
      total_users: parseInt(users.rows[0].count),
      active_jobs: parseInt(jobs.rows[0].count),
      active_companies: parseInt(companies.rows[0].count),
      high_quality_matches: parseInt(matches.rows[0].count),
    },
  });
}));

// ─── POST /api/admin/scrape ────────────────────────────────────────────────────
router.post('/scrape', asyncHandler(async (req, res) => {
  const { source = 'all' } = req.body;
  const jobName = source === 'greenhouse' ? 'scrape-greenhouse'
    : source === 'lever' ? 'scrape-lever'
    : 'scrape-all';

  const job = await scraperQueue.add(jobName, { triggeredBy: 'admin' });
  res.json({ success: true, message: `Scrape job queued`, jobId: job.id });
}));

// ─── POST /api/admin/match ─────────────────────────────────────────────────────
router.post('/match', asyncHandler(async (req, res) => {
  const { userId } = req.body;

  if (userId) {
    const job = await matchingQueue.add('match-user', { userId }, { priority: 1 });
    return res.json({ success: true, message: `Matching queued for user ${userId}`, jobId: job.id });
  }

  const job = await matchingQueue.add('match-all', {});
  res.json({ success: true, message: 'Matching queued for all users', jobId: job.id });
}));

// ─── POST /api/admin/notify ────────────────────────────────────────────────────
router.post('/notify', asyncHandler(async (req, res) => {
  const job = await notificationQueue.add('send-pending', {});
  res.json({ success: true, message: 'Notification job queued', jobId: job.id });
}));

// ─── GET /api/admin/queue-stats ───────────────────────────────────────────────
router.get('/queue-stats', asyncHandler(async (req, res) => {
  const [mCounts, sCounts, nCounts] = await Promise.all([
    matchingQueue.getJobCounts(),
    scraperQueue.getJobCounts(),
    notificationQueue.getJobCounts(),
  ]);

  res.json({
    success: true,
    queues: {
      matching: mCounts,
      scraper: sCounts,
      notifications: nCounts,
    },
  });
}));

module.exports = router;
