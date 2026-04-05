const OpenAI = require('openai');
const { query } = require('../../config/db');
const logger = require('../../utils/logger');

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const MATCH_THRESHOLD = parseInt(process.env.JOB_MATCH_SCORE_THRESHOLD) || 65;

/**
 * Score a single job against a user profile using OpenAI GPT
 */
async function scoreJobForUser(job, profile) {
  const prompt = `You are a job matching expert. Analyze how well this job fits the candidate profile.

CANDIDATE PROFILE:
- Skills: ${(profile.skills || []).join(', ') || 'Not specified'}
- Years of Experience: ${profile.experience_years || 0}
- Current Role: ${profile.current_position || 'Not specified'}
- Preferred Roles: ${(profile.preferred_roles || []).join(', ') || 'Any'}
- Preferred Locations: ${(profile.preferred_locations || []).join(', ') || 'Any'}
- Employment Type: ${(profile.employment_type || []).join(', ') || 'Any'}

JOB DETAILS:
- Title: ${job.title}
- Company: ${job.company_name}
- Location: ${job.location} ${job.is_remote ? '(Remote available)' : ''}
- Employment Type: ${job.employment_type}
- Experience Required: ${job.experience_min || 0} - ${job.experience_max || '∞'} years
- Skills Required: ${(job.skills_required || []).join(', ') || 'Not specified'}
- Description: ${(job.description || '').substring(0, 800)}

Respond ONLY with a valid JSON object (no markdown, no explanation):
{
  "score": <integer 0-100>,
  "reasons": [<up to 3 short strings explaining why it matches>],
  "missing_skills": [<skills the candidate lacks for this job>]
}`;

  try {
    const response = await openai.chat.completions.create({
      model: 'gpt-4',
      max_tokens: 300,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = response.choices[0].message.content.trim();
    return JSON.parse(text);
  } catch (err) {
    logger.error(`AI scoring error for job ${job.id}: ${err.message}`, { status: err.status, type: err.constructor.name });
    // Fallback to keyword matching
    return fallbackKeywordScore(job, profile);
  }
}

/**
 * Fallback: simple keyword-based matching if AI fails
 */
function fallbackKeywordScore(job, profile) {
  const userSkills = (profile.skills || []).map((s) => s.toLowerCase());
  const jobSkills = (job.skills_required || []).map((s) => s.toLowerCase());

  const matched = jobSkills.filter((s) => userSkills.includes(s));
  const score = jobSkills.length > 0 ? Math.round((matched.length / jobSkills.length) * 100) : 30;
  const missing = jobSkills.filter((s) => !userSkills.includes(s));

  return {
    score: Math.min(score, 95),
    reasons: matched.length > 0 ? [`Matches ${matched.length} required skills`] : ['Basic role match'],
    missing_skills: missing,
  };
}

/**
 * Run AI matching for a specific user against all recent active jobs
 */
async function matchJobsForUser(userId) {
  logger.info(`Starting job matching for user ${userId}`);

  // Get user profile
  const profileResult = await query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]);
  if (!profileResult.rows.length) {
    logger.warn(`No profile found for user ${userId}`);
    return { matched: 0 };
  }

  const profile = profileResult.rows[0];

  // Skip if profile is incomplete
  if (!profile.skills || profile.skills.length === 0) {
    logger.warn(`User ${userId} has no skills set, skipping match`);
    return { matched: 0, reason: 'no_skills' };
  }

  // Get jobs not yet matched for this user (last 30 days)
  const jobsResult = await query(
    `SELECT j.*, c.name AS company_name
     FROM jobs j
     JOIN companies c ON c.id = j.company_id
     WHERE j.is_active = true
       AND j.created_at > NOW() - INTERVAL '30 days'
       AND NOT EXISTS (
         SELECT 1 FROM job_matches m
         WHERE m.job_id = j.id AND m.user_id = $1
       )
     ORDER BY j.created_at DESC
     LIMIT 100`,
    [userId]
  );

  const jobs = jobsResult.rows;
  logger.info(`Scoring ${jobs.length} new jobs for user ${userId}`);

  let highMatchCount = 0;
  const newHighMatches = [];

  for (const job of jobs) {
    const result = await scoreJobForUser(job, profile);

    await query(
      `INSERT INTO job_matches (user_id, job_id, score, reasons, missing_skills)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, job_id) DO UPDATE
       SET score = $3, reasons = $4, missing_skills = $5`,
      [userId, job.id, result.score, result.reasons, result.missing_skills]
    );

    if (result.score >= MATCH_THRESHOLD) {
      highMatchCount++;
      newHighMatches.push({ job, score: result.score });
    }

    // Small delay to avoid OpenAI API rate limits
    await new Promise((r) => setTimeout(r, 200));
  }

  logger.info(`User ${userId}: ${highMatchCount} high-quality matches found`);
  return { matched: highMatchCount, newHighMatches };
}

/**
 * Run matching for ALL users (called by cron/scheduler)
 */
async function matchJobsForAllUsers() {
  const users = await query(
    `SELECT DISTINCT u.id FROM users u
     JOIN user_profiles p ON p.user_id = u.id
     WHERE p.skills IS NOT NULL AND array_length(p.skills, 1) > 0`
  );

  logger.info(`Running batch matching for ${users.rows.length} users`);

  for (const user of users.rows) {
    await matchJobsForUser(user.id);
    await new Promise((r) => setTimeout(r, 500)); // space out per-user processing
  }
}

module.exports = { matchJobsForUser, matchJobsForAllUsers, scoreJobForUser };