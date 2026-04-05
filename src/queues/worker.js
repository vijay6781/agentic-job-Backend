require('dotenv').config();
const { Worker } = require('bullmq');
const { getBullMQConnection } = require('../config/redis');
const { matchJobsForUser, matchJobsForAllUsers } = require('../services/matching/matchingService');
const { scrapeGreenhouseAll } = require('../services/scraper/greenhouseScraper');
const { scrapeLeverAll } = require('../services/scraper/leverScraper');
const { sendPendingNotifications } = require('../services/notification/emailService');
const logger = require('../utils/logger');

// ─── Matching Worker ───────────────────────────────────────────────────────────
const matchingWorker = new Worker(
  'job-matching',
  async (job) => {
    logger.info(`[matching] Processing job: ${job.name}`, job.data);

    if (job.name === 'match-user') {
      return await matchJobsForUser(job.data.userId);
    }

    if (job.name === 'match-all') {
      return await matchJobsForAllUsers();
    }
  },
  {
    connection: getBullMQConnection(),
    concurrency: 3, // process 3 users at once
  }
);

// ─── Scraper Worker ────────────────────────────────────────────────────────────
const scraperWorker = new Worker(
  'job-scraper',
  async (job) => {
    logger.info(`[scraper] Processing: ${job.name}`);

    if (job.name === 'scrape-all') {
      const [g, l] = await Promise.all([scrapeGreenhouseAll(), scrapeLeverAll()]);
      return { greenhouse: g, lever: l };
    }

    if (job.name === 'scrape-greenhouse') return await scrapeGreenhouseAll();
    if (job.name === 'scrape-lever') return await scrapeLeverAll();
  },
  {
    connection: getBullMQConnection(),
    concurrency: 1, // scrapers should run one at a time
  }
);

// ─── Notification Worker ───────────────────────────────────────────────────────
const notificationWorker = new Worker(
  'notifications',
  async (job) => {
    logger.info(`[notification] Processing: ${job.name}`);
    if (job.name === 'send-pending') {
      return await sendPendingNotifications();
    }
  },
  {
    connection: getBullMQConnection(),
    concurrency: 1,
  }
);

// ─── Event Listeners ───────────────────────────────────────────────────────────
[matchingWorker, scraperWorker, notificationWorker].forEach((worker) => {
  worker.on('completed', (job, result) =>
    logger.info(`✅ [${worker.name}] Job ${job.id} completed`, result)
  );
  worker.on('failed', (job, err) =>
    logger.error(`❌ [${worker.name}] Job ${job?.id} failed: ${err.message}`)
  );
  worker.on('error', (err) =>
    logger.error(`Worker error [${worker.name}]:`, err)
  );
});

logger.info('🚀 All workers started and listening...');

// Graceful shutdown
process.on('SIGTERM', async () => {
  await Promise.all([
    matchingWorker.close(),
    scraperWorker.close(),
    notificationWorker.close(),
  ]);
  process.exit(0);
});
