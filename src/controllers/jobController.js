const { query } = require('../config/db');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const { redis } = require('../config/redis');

// ─── Get Matched Jobs for User ────────────────────────────────────────────────
const getMatchedJobs = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, min_score = 50 } = req.query;
  const offset = (page - 1) * limit;

  const result = await query(
    `SELECT j.*, c.name AS company_name, c.logo_url, c.website,
            m.score, m.reasons, m.missing_skills, m.is_saved, m.is_applied
     FROM job_matches m
     JOIN jobs j ON j.id = m.job_id
     JOIN companies c ON c.id = j.company_id
     WHERE m.user_id = $1
       AND m.score >= $2
       AND j.is_active = true
     ORDER BY m.score DESC, j.created_at DESC
     LIMIT $3 OFFSET $4`,
    [req.user.id, min_score, limit, offset]
  );

  const countResult = await query(
    'SELECT COUNT(*) FROM job_matches WHERE user_id = $1 AND score >= $2',
    [req.user.id, min_score]
  );

  res.json({
    success: true,
    jobs: result.rows,
    pagination: {
      total: parseInt(countResult.rows[0].count),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(countResult.rows[0].count / limit),
    },
  });
});

// ─── Search All Active Jobs ───────────────────────────────────────────────────
const searchJobs = asyncHandler(async (req, res) => {
  const {
    q = '',
    location = '',
    employment_type,
    experience_min,
    experience_max,
    page = 1,
    limit = 20,
  } = req.query;
  const offset = (page - 1) * limit;

  const conditions = ['j.is_active = true'];
  const params = [];
  let idx = 1;

  if (q) {
    conditions.push(`(j.title ILIKE $${idx} OR j.description ILIKE $${idx})`);
    params.push(`%${q}%`);
    idx++;
  }
  if (location) {
    conditions.push(`j.location ILIKE $${idx}`);
    params.push(`%${location}%`);
    idx++;
  }
  if (employment_type) {
    conditions.push(`j.employment_type = $${idx}`);
    params.push(employment_type);
    idx++;
  }
  if (experience_min) {
    conditions.push(`j.experience_min >= $${idx}`);
    params.push(experience_min);
    idx++;
  }
  if (experience_max) {
    conditions.push(`j.experience_max <= $${idx}`);
    params.push(experience_max);
    idx++;
  }

  params.push(limit, offset);

  const result = await query(
    `SELECT j.*, c.name AS company_name, c.logo_url
     FROM jobs j
     JOIN companies c ON c.id = j.company_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY j.created_at DESC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    params
  );

  res.json({ success: true, jobs: result.rows });
});

// ─── Get Single Job ───────────────────────────────────────────────────────────
const getJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;

  // Try cache first
  const cached = await redis.get(`job:${jobId}`);
  if (cached) return res.json({ success: true, job: JSON.parse(cached), cached: true });

  const result = await query(
    `SELECT j.*, c.name AS company_name, c.logo_url, c.website
     FROM jobs j JOIN companies c ON c.id = j.company_id
     WHERE j.id = $1 AND j.is_active = true`,
    [jobId]
  );

  if (!result.rows.length) throw new AppError('Job not found', 404);

  await redis.setex(`job:${jobId}`, 3600, JSON.stringify(result.rows[0])); // cache 1hr
  res.json({ success: true, job: result.rows[0] });
});

// ─── Save / Unsave Job ────────────────────────────────────────────────────────
const toggleSaveJob = asyncHandler(async (req, res) => {
  const { jobId } = req.params;

  // Ensure match record exists (user may not have been auto-matched yet)
  await query(
    `INSERT INTO job_matches (user_id, job_id, score)
     VALUES ($1, $2, 0)
     ON CONFLICT (user_id, job_id) DO NOTHING`,
    [req.user.id, jobId]
  );

  const result = await query(
    `UPDATE job_matches
     SET is_saved = NOT is_saved
     WHERE user_id = $1 AND job_id = $2
     RETURNING is_saved`,
    [req.user.id, jobId]
  );

  res.json({ success: true, is_saved: result.rows[0].is_saved });
});

// ─── Mark as Applied ──────────────────────────────────────────────────────────
const markApplied = asyncHandler(async (req, res) => {
  await query(
    `INSERT INTO job_matches (user_id, job_id, score, is_applied)
     VALUES ($1, $2, 0, true)
     ON CONFLICT (user_id, job_id) DO UPDATE SET is_applied = true`,
    [req.user.id, req.params.jobId]
  );
  res.json({ success: true, message: 'Marked as applied' });
});

// ─── Get Saved Jobs ───────────────────────────────────────────────────────────
const getSavedJobs = asyncHandler(async (req, res) => {
  const result = await query(
    `SELECT j.*, c.name AS company_name, c.logo_url, m.score
     FROM job_matches m
     JOIN jobs j ON j.id = m.job_id
     JOIN companies c ON c.id = j.company_id
     WHERE m.user_id = $1 AND m.is_saved = true AND j.is_active = true
     ORDER BY m.created_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, jobs: result.rows });
});

module.exports = { getMatchedJobs, searchJobs, getJob, toggleSaveJob, markApplied, getSavedJobs };
