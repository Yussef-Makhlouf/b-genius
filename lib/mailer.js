const path = require('path');
const nodemailer = require('nodemailer');
const config = require('./config');
const store = require('./store');
const templates = require('./email-templates');

const { mail } = config;
const configured = Boolean(mail.host && mail.user && mail.pass && mail.fromEmail);

const transporter = configured && nodemailer.createTransport({
  host: mail.host,
  port: mail.port,
  secure: mail.port === 465, // Hostinger: 465 = SSL, 587 = STARTTLS
  requireTLS: mail.port !== 465 && mail.host !== '127.0.0.1',
  auth: { user: mail.user, pass: mail.pass },
  connectionTimeout: 15000,
  greetingTimeout: 15000,
  socketTimeout: 30000,
});

async function verify() {
  if (!configured) {
    console.warn('Email is off: set SMTP_HOST, SMTP_USER, SMTP_PASS and FROM_EMAIL in .env.local.');
    return;
  }
  try {
    await transporter.verify();
    console.log(`Email ready: ${mail.user} via ${mail.host}:${mail.port}`);
  } catch (error) {
    console.warn(`Email login failed (${mail.host}:${mail.port}): ${error.message}`);
  }
}

async function send(to, message, replyTo = mail.replyTo) {
  if (!configured) throw new Error('SMTP is not configured');
  await transporter.sendMail({
    from: { name: mail.fromName, address: mail.fromEmail },
    to,
    replyTo,
    ...message,
    attachments: [{ filename: 'bgenius.png', path: path.join(config.root, 'images', 'logo-white-sm.png'), cid: 'bgenius-logo', contentDisposition: 'inline' }],
  });
}

async function attempt(name, task) {
  try {
    await task();
    return 'sent';
  } catch (error) {
    console.error(`${name} email failed: ${error.message}`);
    return 'failed';
  }
}

// A mail problem never loses a registration: it is saved already, and the
// result is recorded so the dashboard can show it and offer a resend.
async function sendRequestEmails(request, { customer = true, admin = true } = {}) {
  const [customerResult, adminResult] = await Promise.all([
    customer && attempt('Customer', () => send(request.email, templates.customerEmail(request))),
    admin && mail.adminEmail && attempt('Admin', () => send(
      mail.adminEmail, templates.adminEmail(request, `${config.appUrl}/admin/#request=${request.id}`), request.email,
    )),
  ]);
  return store.update('requests', (all) => {
    const saved = all.find((r) => r.id === request.id);
    if (!saved) return null;
    saved.mail = { ...saved.mail, ...(customerResult && { customer: customerResult }), ...(adminResult && { admin: adminResult }) };
    return saved;
  });
}

const sendReset = (user, link) => send(user.email, templates.resetEmail(user, link));

module.exports = { verify, sendRequestEmails, sendReset };
