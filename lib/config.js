const path = require('path');
const dotenv = require('dotenv');

const ROOT = path.join(__dirname, '..');
// .env.local is git-ignored and wins over .env, so real credentials belong there.
dotenv.config({ path: path.join(ROOT, '.env.local') });
dotenv.config({ path: path.join(ROOT, '.env') });

const env = process.env;
const port = Number(env.PORT || 3000);
const smtpPort = Number(env.SMTP_PORT || 465);

module.exports = {
  root: ROOT,
  port,
  // Used in password-reset links. Never derived from the request's Host header.
  appUrl: (env.APP_URL || `http://localhost:${port}`).replace(/\/+$/, ''),
  isProduction: (env.APP_URL || '').startsWith('https://'),
  storageDir: env.STORAGE_DIR ? path.resolve(ROOT, env.STORAGE_DIR) : path.join(ROOT, 'storage'),
  legacySubmissions: path.join(ROOT, 'data', 'submissions.json'),
  mail: {
    host: env.SMTP_HOST,
    port: smtpPort,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    fromName: env.FROM_NAME || 'BGenius Center',
    fromEmail: env.FROM_EMAIL || env.SMTP_USER,
    replyTo: env.REPLY_TO || env.FROM_EMAIL || env.SMTP_USER,
    adminEmail: env.ADMIN_EMAIL,
  },
};
