const { query } = require('../config/db');
const { asyncHandler, AppError } = require('../middleware/errorHandler');
const matchingQueue = require('../queues/matchingQueue');

// ─── Get Profile ──────────────────────────────────────────────────────────────
const getProfile = asyncHandler(async (req, res) => {
  const result = await query(
    'SELECT * FROM user_profiles WHERE user_id = $1',
    [req.user.id]
  );
  if (!result.rows.length) throw new AppError('Profile not found', 404);
  res.json({ success: true, profile: result.rows[0] });
});

// ─── Update Profile ───────────────────────────────────────────────────────────
const updateProfile = asyncHandler(async (req, res) => {
  const {
    skills,
    experience_years,
    current_position,
    preferred_roles,
    preferred_locations,
    min_salary,
    max_salary,
    employment_type,
    notice_period_days,
    resume_url,
    linkedin_url,
    github_url,
    notify_email,
    notify_frequency,
  } = req.body;

  const result = await query(
    `UPDATE user_profiles SET
      skills              = COALESCE($1, skills),
      experience_years    = COALESCE($2, experience_years),
      current_position        = COALESCE($3, current_position),
      preferred_roles     = COALESCE($4, preferred_roles),
      preferred_locations = COALESCE($5, preferred_locations),
      min_salary          = COALESCE($6, min_salary),
      max_salary          = COALESCE($7, max_salary),
      employment_type     = COALESCE($8, employment_type),
      notice_period_days  = COALESCE($9, notice_period_days),
      resume_url          = COALESCE($10, resume_url),
      linkedin_url        = COALESCE($11, linkedin_url),
      github_url          = COALESCE($12, github_url),
      notify_email        = COALESCE($13, notify_email),
      notify_frequency    = COALESCE($14, notify_frequency),
      updated_at          = NOW()
    WHERE user_id = $15
    RETURNING *`,
    [
      skills, experience_years, current_position, preferred_roles,
      preferred_locations, min_salary, max_salary, employment_type,
      notice_period_days, resume_url, linkedin_url, github_url,
      notify_email, notify_frequency, req.user.id
    ]
  );

  // Re-run AI matching with updated profile
  await matchingQueue.add('match-user', { userId: req.user.id }, { priority: 1 });

  res.json({ success: true, profile: result.rows[0], message: 'Profile updated. Re-matching jobs...' });
});

module.exports = { getProfile, updateProfile };
