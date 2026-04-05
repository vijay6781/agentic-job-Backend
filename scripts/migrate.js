require('dotenv').config();
const { query } = require('../src/config/db');
const logger = require('../src/utils/logger');

async function migrate() {
  logger.info('Running migrations...');

  // ─── USERS ────────────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name        VARCHAR(255) NOT NULL,
      email       VARCHAR(255) UNIQUE NOT NULL,
      password    VARCHAR(255) NOT NULL,
      is_verified BOOLEAN DEFAULT false,
      created_at  TIMESTAMP DEFAULT NOW(),
      updated_at  TIMESTAMP DEFAULT NOW()
    );
  `);

  // ─── USER PROFILES ─────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id             UUID REFERENCES users(id) ON DELETE CASCADE,
      skills              TEXT[],           -- ['Node.js', 'AWS', 'React']
      experience_years    FLOAT DEFAULT 0,
      current_position    VARCHAR(255),
      preferred_roles     TEXT[],           -- ['Backend Engineer', 'Full Stack']
      preferred_locations TEXT[],           -- ['Remote', 'Delhi', 'Bangalore']
      min_salary          INTEGER,          -- in INR/year
      max_salary          INTEGER,
      employment_type     TEXT[],           -- ['full-time', 'contract', 'remote']
      notice_period_days  INTEGER DEFAULT 0,
      resume_url          TEXT,
      linkedin_url        TEXT,
      github_url          TEXT,
      notify_email        BOOLEAN DEFAULT true,
      notify_frequency    VARCHAR(20) DEFAULT 'daily', -- 'instant','daily','weekly'
      created_at          TIMESTAMP DEFAULT NOW(),
      updated_at          TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id)
    );
  `);

  // ─── COMPANIES ─────────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS companies (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name        VARCHAR(255) NOT NULL,
      slug        VARCHAR(255) UNIQUE NOT NULL,
      website     TEXT,
      logo_url    TEXT,
      ats_type    VARCHAR(50),    -- 'greenhouse','lever','workday','custom'
      ats_board   VARCHAR(255),   -- e.g., greenhouse board slug
      scrape_url  TEXT,           -- fallback scrape URL
      is_active   BOOLEAN DEFAULT true,
      created_at  TIMESTAMP DEFAULT NOW()
    );
  `);

  // ─── JOBS ──────────────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS jobs (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      company_id       UUID REFERENCES companies(id) ON DELETE CASCADE,
      external_id      VARCHAR(500),        -- ID from source (greenhouse job id etc.)
      title            VARCHAR(500) NOT NULL,
      description      TEXT,
      requirements     TEXT,
      location         VARCHAR(255),
      is_remote        BOOLEAN DEFAULT false,
      employment_type  VARCHAR(50),         -- 'full-time','part-time','contract'
      experience_min   FLOAT,
      experience_max   FLOAT,
      salary_min       INTEGER,
      salary_max       INTEGER,
      salary_currency  VARCHAR(10) DEFAULT 'INR',
      skills_required  TEXT[],
      apply_url        TEXT NOT NULL,
      source           VARCHAR(100),        -- 'greenhouse','lever','scraped'
      is_active        BOOLEAN DEFAULT true,
      posted_at        TIMESTAMP,
      expires_at       TIMESTAMP,
      created_at       TIMESTAMP DEFAULT NOW(),
      updated_at       TIMESTAMP DEFAULT NOW(),
      UNIQUE(company_id, external_id)
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS idx_jobs_active ON jobs(is_active, created_at DESC);`);
  await query(`CREATE INDEX IF NOT EXISTS idx_jobs_skills ON jobs USING GIN(skills_required);`);

  // ─── JOB MATCHES ───────────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS job_matches (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
      job_id          UUID REFERENCES jobs(id) ON DELETE CASCADE,
      score           INTEGER NOT NULL,      -- 0-100 AI match score
      reasons         TEXT[],               -- why it matched
      missing_skills  TEXT[],               -- skills gap
      is_notified     BOOLEAN DEFAULT false,
      is_saved        BOOLEAN DEFAULT false,
      is_applied      BOOLEAN DEFAULT false,
      created_at      TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, job_id)
    );
  `);

  await query(`CREATE INDEX IF NOT EXISTS idx_matches_user ON job_matches(user_id, score DESC);`);

  // ─── NOTIFICATIONS LOG ─────────────────────────────────────────────────────
  await query(`
    CREATE TABLE IF NOT EXISTS notification_logs (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
      type       VARCHAR(50),    -- 'email','push'
      subject    TEXT,
      job_ids    UUID[],
      sent_at    TIMESTAMP DEFAULT NOW(),
      status     VARCHAR(20) DEFAULT 'sent'
    );
  `);

  logger.info('✅ All migrations completed successfully');
  process.exit(0);
}

migrate().catch((err) => {
  logger.error('Migration failed:', err);
  process.exit(1);
});
