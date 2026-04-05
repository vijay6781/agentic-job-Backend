const cron = require('node-cron');
const { scraperQueue, matchingQueue, notificationQueue } = require('../queues/matchingQueue');
const logger = require('../utils/logger');

function startScheduler() {
  const SCRAPER_HOURS = parseInt(process.env.SCRAPER_INTERVAL_HOURS) || 6;

  // ── Scrape jobs every 6 hours ──────────────────────────────────────────────
  cron.schedule(`0 */${SCRAPER_HOURS} * * *`, async () => {
    logger.info('⏰ Cron: Triggering job scrape');
    await scraperQueue.add('scrape-all', {}, { jobId: 'scrape-all-periodic' });
  });

  // ── Run AI matching for all users — 30 min after scraping ─────────────────
  cron.schedule(`30 */${SCRAPER_HOURS} * * *`, async () => {
    logger.info('⏰ Cron: Triggering match-all');
    await matchingQueue.add('match-all', {});
  });

  // ── Send daily digest notifications at 9am IST (3:30 UTC) ─────────────────
  cron.schedule('30 3 * * *', async () => {
    logger.info('⏰ Cron: Sending daily notifications');
    await notificationQueue.add('send-pending', {});
  });

  logger.info('✅ Scheduler started');
}

module.exports = { startScheduler };
