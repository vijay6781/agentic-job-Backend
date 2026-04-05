const { Queue } = require('bullmq');
const { getBullMQConnection } = require('../config/redis');

// Queue: AI matching per user
const matchingQueue = new Queue('job-matching', {
  connection: getBullMQConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 50,
  },
});

// Queue: scraping jobs
const scraperQueue = new Queue('job-scraper', {
  connection: getBullMQConnection(),
  defaultJobOptions: {
    attempts: 2,
    backoff: { type: 'fixed', delay: 10000 },
    removeOnComplete: 20,
    removeOnFail: 20,
  },
});

// Queue: email notifications
const notificationQueue = new Queue('notifications', {
  connection: getBullMQConnection(),
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 3000 },
    removeOnComplete: 50,
    removeOnFail: 20,
  },
});

module.exports = matchingQueue;
module.exports.matchingQueue = matchingQueue;
module.exports.scraperQueue = scraperQueue;
module.exports.notificationQueue = notificationQueue;
