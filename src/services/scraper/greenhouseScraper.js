const axios = require('axios');
const { query } = require('../../config/db');
const logger = require('../../utils/logger');

// Verified working Greenhouse boards (checked April 2026)
const GREENHOUSE_COMPANIES = [
  { name: 'Anthropic',   slug: 'anthropic',   board: 'anthropic' },
  { name: 'Figma',       slug: 'figma',        board: 'figma' },
  { name: 'Stripe',      slug: 'stripe',       board: 'stripe' },
  { name: 'Coinbase',    slug: 'coinbase',     board: 'coinbase' },
  { name: 'Twilio',      slug: 'twilio',       board: 'twilio' },
  { name: 'Hubspot',     slug: 'hubspot',      board: 'hubspot' },
  { name: 'Datadog',     slug: 'datadog',      board: 'datadog' },
  { name: 'MongoDB',     slug: 'mongodb',      board: 'mongodb' },
  { name: 'Cloudflare',  slug: 'cloudflare',   board: 'cloudflare' },
  { name: 'Okta',        slug: 'okta',         board: 'okta' },
  { name: 'Asana',       slug: 'asana',        board: 'asana' },
  { name: 'Reddit',      slug: 'reddit',       board: 'reddit' },
  { name: 'Lyft',        slug: 'lyft',         board: 'lyft' },
  { name: 'Discord',     slug: 'discord',      board: 'discord' },
  { name: 'Airbnb',      slug: 'airbnb',       board: 'airbnb' },
];

function extractSkills(text = '') {
  const knownSkills = [
    'Node.js', 'Python', 'Java', 'Go', 'Rust', 'TypeScript', 'JavaScript',
    'React', 'Vue', 'Angular', 'Next.js', 'AWS', 'GCP', 'Azure',
    'Docker', 'Kubernetes', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis',
    'GraphQL', 'REST', 'gRPC', 'Kafka', 'RabbitMQ', 'Terraform',
    'CI/CD', 'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow',
    'Express', 'Django', 'Spring', 'FastAPI', 'Linux', 'Git',
  ];
  const lowerText = text.toLowerCase();
  return knownSkills.filter((skill) => lowerText.includes(skill.toLowerCase()));
}

async function fetchGreenhouseBoard(company) {
  const url = `https://boards-api.greenhouse.io/v1/boards/${company.board}/jobs?content=true`;
  try {
    const { data } = await axios.get(url, { timeout: 15000 });
    const jobs = data.jobs || [];
    logger.info(`Greenhouse [${company.name}]: found ${jobs.length} jobs`);
    return jobs.map((job) => ({
      external_id: String(job.id),
      title: job.title,
      description: job.content || '',
      location: job.location?.name || 'Remote',
      is_remote: (job.location?.name || '').toLowerCase().includes('remote'),
      employment_type: 'full-time',
      apply_url: job.absolute_url,
      source: 'greenhouse',
      posted_at: job.updated_at ? new Date(job.updated_at) : new Date(),
      skills_required: extractSkills(job.title + ' ' + (job.content || '')),
      company_slug: company.slug,
      company_name: company.name,
    }));
  } catch (err) {
    logger.error(`Failed to fetch Greenhouse board [${company.board}]: ${err.message}`);
    return [];
  }
}

async function saveJobsToDB(jobs) {
  let saved = 0;
  for (const job of jobs) {
    try {
      const companyResult = await query('SELECT id FROM companies WHERE slug = $1', [job.company_slug]);
      if (!companyResult.rows.length) continue;
      const companyId = companyResult.rows[0].id;
      await query(
        `INSERT INTO jobs
           (company_id, external_id, title, description, location, is_remote,
            employment_type, apply_url, source, posted_at, skills_required)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (company_id, external_id)
         DO UPDATE SET
           title = EXCLUDED.title,
           description = EXCLUDED.description,
           skills_required = EXCLUDED.skills_required,
           is_active = true,
           updated_at = NOW()`,
        [
          companyId, job.external_id, job.title, job.description,
          job.location, job.is_remote, job.employment_type,
          job.apply_url, job.source, job.posted_at, job.skills_required,
        ]
      );
      saved++;
    } catch (err) {
      logger.error(`Failed to save job "${job.title}": ${err.message}`);
    }
  }
  return saved;
}

async function seedCompanies() {
  for (const company of GREENHOUSE_COMPANIES) {
    await query(
      `INSERT INTO companies (name, slug, ats_type, ats_board)
       VALUES ($1, $2, 'greenhouse', $3)
       ON CONFLICT (slug) DO NOTHING`,
      [company.name, company.slug, company.board]
    );
  }
}

async function scrapeGreenhouseAll() {
  logger.info('Starting Greenhouse scrape...');
  await seedCompanies();
  let totalSaved = 0;
  for (const company of GREENHOUSE_COMPANIES) {
    const jobs = await fetchGreenhouseBoard(company);
    const saved = await saveJobsToDB(jobs);
    totalSaved += saved;
    await new Promise((r) => setTimeout(r, 1000));
  }
  logger.info(`Greenhouse scrape complete. Total jobs saved/updated: ${totalSaved}`);
  return totalSaved;
}

module.exports = { scrapeGreenhouseAll, fetchGreenhouseBoard };
