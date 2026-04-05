const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const { query } = require('../../config/db');
const logger = require('../../utils/logger');

const ses = new SESClient({ region: process.env.AWS_REGION || 'ap-south-1' });

/**
 * Build HTML email for job matches
 */
function buildJobMatchEmail(userName, jobs) {
  const jobRows = jobs
    .map(
      (j) => `
    <tr style="border-bottom:1px solid #eee">
      <td style="padding:16px 8px">
        <strong style="font-size:15px">${j.title}</strong><br/>
        <span style="color:#555">${j.company_name} · ${j.location}</span><br/>
        <span style="color:#2563eb;font-size:13px">Match Score: ${j.score}%</span><br/>
        ${j.reasons ? `<span style="color:#555;font-size:12px">${j.reasons.join(' · ')}</span>` : ''}
      </td>
      <td style="padding:16px 8px;vertical-align:middle">
        <a href="${j.apply_url}" style="background:#2563eb;color:#fff;padding:8px 16px;border-radius:6px;text-decoration:none;font-size:13px">Apply Now</a>
      </td>
    </tr>`
    )
    .join('');

  return `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#222">
  <div style="background:#2563eb;padding:24px;border-radius:8px 8px 0 0;text-align:center">
    <h1 style="color:#fff;margin:0;font-size:22px">🎯 Your Matched Jobs</h1>
  </div>
  <div style="background:#fff;padding:24px;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 8px 8px">
    <p>Hi <strong>${userName}</strong>,</p>
    <p>We found <strong>${jobs.length} new job${jobs.length > 1 ? 's' : ''}</strong> matching your profile:</p>
    <table width="100%" cellspacing="0">
      ${jobRows}
    </table>
    <p style="margin-top:24px;color:#888;font-size:12px">
      You are receiving this because you enabled job match notifications.<br/>
      <a href="${process.env.APP_URL}/settings" style="color:#2563eb">Manage Preferences</a>
    </p>
  </div>
</body>
</html>`;
}

/**
 * Send match notification email to a user
 */
async function sendMatchEmail(user, jobs) {
  if (!jobs || jobs.length === 0) return;

  const htmlBody = buildJobMatchEmail(user.name, jobs);

  const command = new SendEmailCommand({
    Source: `${process.env.SES_FROM_NAME} <${process.env.SES_FROM_EMAIL}>`,
    Destination: { ToAddresses: [user.email] },
    Message: {
      Subject: {
        Data: `🎯 ${jobs.length} New Job${jobs.length > 1 ? 's' : ''} Match Your Profile`,
      },
      Body: {
        Html: { Data: htmlBody },
        Text: {
          Data: `Hi ${user.name},\n\nWe found ${jobs.length} new jobs matching your profile.\n\nVisit your dashboard to view them: ${process.env.APP_URL}/dashboard`,
        },
      },
    },
  });

  try {
    await ses.send(command);
    logger.info(`Email sent to ${user.email} for ${jobs.length} jobs`);

    // Log notification
    await query(
      `INSERT INTO notification_logs (user_id, type, subject, job_ids)
       VALUES ($1, 'email', $2, $3)`,
      [user.id, `${jobs.length} new job matches`, jobs.map((j) => j.id)]
    );
  } catch (err) {
    logger.error(`Failed to send email to ${user.email}:`, err.message);
    throw err;
  }
}

/**
 * Send notifications to all users with unnotified high-score matches
 */
async function sendPendingNotifications() {
  const usersResult = await query(
    `SELECT DISTINCT u.id, u.name, u.email, p.notify_frequency
     FROM job_matches m
     JOIN users u ON u.id = m.user_id
     JOIN user_profiles p ON p.user_id = u.id
     WHERE m.is_notified = false
       AND m.score >= $1
       AND p.notify_email = true
     GROUP BY u.id, u.name, u.email, p.notify_frequency`,
    [parseInt(process.env.JOB_MATCH_SCORE_THRESHOLD) || 65]
  );

  for (const user of usersResult.rows) {
    const matchesResult = await query(
      `SELECT m.*, j.title, j.location, j.apply_url, c.name AS company_name
       FROM job_matches m
       JOIN jobs j ON j.id = m.job_id
       JOIN companies c ON c.id = j.company_id
       WHERE m.user_id = $1 AND m.is_notified = false AND m.score >= $2
       ORDER BY m.score DESC
       LIMIT 10`,
      [user.id, parseInt(process.env.JOB_MATCH_SCORE_THRESHOLD) || 65]
    );

    const jobs = matchesResult.rows;
    if (!jobs.length) continue;

    await sendMatchEmail(user, jobs);

    // Mark as notified
    await query(
      `UPDATE job_matches SET is_notified = true
       WHERE user_id = $1 AND is_notified = false AND score >= $2`,
      [user.id, parseInt(process.env.JOB_MATCH_SCORE_THRESHOLD) || 65]
    );
  }

  logger.info(`Notifications sent to ${usersResult.rows.length} users`);
}

module.exports = { sendMatchEmail, sendPendingNotifications };
