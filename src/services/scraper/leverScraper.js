const axios = require('axios');
const { query } = require('../../config/db');
const logger = require('../../utils/logger');

// Companies using Lever ATS
const LEVER_COMPANIES = [
  { name: 'Netflix', slug: 'netflix', board: 'netflix' },
  { name: 'Spotify', slug: 'spotify', board: 'spotify' },
  { name: 'Atlassian', slug: 'atlassian', board: 'atlassian' },
];

function extractSkills(text = '') {
  const knownSkills = [
    'Node.js', 'Python', 'Java', 'Go', 'Rust', 'TypeScript', 'JavaScript',
    'React', 'Vue', 'Angular', 'AWS', 'GCP', 'Docker', 'Kubernetes',
    'PostgreSQL', 'MongoDB', 'Redis', 'GraphQL', 'Kafka', 'Terraform',
  ];
  const lower = text.toLowerCase();
  return knownSkills.filter((s) => lower.includes(s.toLowerCase()));
}

async function fetchLeverBoard(company) {
  const url = `https://api.lever.co/v0/postings/${company.board}?mode=json`;
  try {
    const { data } = await axios.get(url, { timeout: 10000 });
    logger.info(`Lever [${company.name}]: found ${data.length} jobs`);

    return data.map((job) => ({
      external_id: job.id,
      title: job.text,
      description: job.descriptionPlain || job.description || '',
      location: job.categories?.location || 'Remote',
      is_remote: (job.categories?.location || '').toLowerCase().includes('remote'),
      employment_type: job.categories?.commitment?.toLowerCase().includes('full') ? 'full-time' : 'full-time',
      apply_url: job.applyUrl || job.hostedUrl,
      source: 'lever',
      posted_at: job.createdAt ? new Date(job.createdAt) : new Date(),
      skills_required: extractSkills(job.text + ' ' + (job.descriptionPlain || '')),
      company_slug: company.slug,
    }));
  } catch (err) {
    if (err.response?.status === 404) {
      logger.warn(`Lever board not found [${company.board}] - skipping`);
      return [];
    }
    logger.error(`Failed to fetch Lever board [${company.board}]: ${err.message}`);
    return [];
  }
}

async function saveJobsToDB(jobs) {
  let saved = 0;
  for (const job of jobs) {
    try {
      const companyResult = await query('SELECT id FROM companies WHERE slug = $1', [job.company_slug]);
      if (!companyResult.rows.length) continue;

      await query(
        `INSERT INTO jobs
           (company_id, external_id, title, description, location, is_remote,
            employment_type, apply_url, source, posted_at, skills_required)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (company_id, external_id)
         DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description,
           skills_required = EXCLUDED.skills_required, is_active = true, updated_at = NOW()`,
        [
          companyResult.rows[0].id, job.external_id, job.title, job.description,
          job.location, job.is_remote, job.employment_type,
          job.apply_url, job.source, job.posted_at, job.skills_required,
        ]
      );
      saved++;
    } catch (err) {
      logger.error(`Failed to save Lever job: ${err.message}`);
    }
  }
  return saved;
}

async function seedCompanies() {
  for (const company of LEVER_COMPANIES) {
    await query(
      `INSERT INTO companies (name, slug, ats_type, ats_board)
       VALUES ($1, $2, 'lever', $3)
       ON CONFLICT (slug) DO NOTHING`,
      [company.name, company.slug, company.board]
    );
  }
}

async function scrapeLeverAll() {
  logger.info('Starting Lever scrape...');
  await seedCompanies();

  let totalSaved = 0;
  for (const company of LEVER_COMPANIES) {
    const jobs = await fetchLeverBoard(company);
    const saved = await saveJobsToDB(jobs);
    totalSaved += saved;
    await new Promise((r) => setTimeout(r, 1000));
  }

  logger.info(`Lever scrape complete. Total saved: ${totalSaved}`);
  return totalSaved;
}

module.exports = { scrapeLeverAll };
