require('dotenv').config();
const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const path = require('path');
const { existsSync } = require('fs');
const { mkdir, readFile, writeFile } = require('fs/promises');

const app = express();
const PORT = process.env.PORT || 3000;
const SITE_NAME = process.env.SITE_NAME || 'B-Genius Academy';
const FROM_EMAIL = process.env.FROM_EMAIL;
const FROM_NAME = process.env.FROM_NAME || SITE_NAME;
const REPLY_TO = process.env.REPLY_TO || FROM_EMAIL;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = process.env.SMTP_SECURE === 'true';
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;

if (!FROM_EMAIL || !ADMIN_EMAIL || !SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
  console.warn('Missing required environment variables. Please copy .env.example to .env and set your SMTP and email values.');
}

function getSmtpConfig() {
  const smtpConfig = {
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  };

  if (SMTP_PORT === 587 || SMTP_PORT === 25 || SMTP_PORT === 2525) {
    smtpConfig.secure = false;
    smtpConfig.requireTLS = true;
  }

  if (SMTP_HOST?.includes('gmail.com') && SMTP_PORT === 587) {
    smtpConfig.secure = false;
    smtpConfig.requireTLS = true;
    smtpConfig.tls = { rejectUnauthorized: false };
  }

  if (SMTP_SECURE && SMTP_PORT !== 465) {
    console.warn(`SMTP_SECURE=true is usually only valid for port 465. Using secure=false for port ${SMTP_PORT}.`);
  }

  return smtpConfig;
}

const transporter = nodemailer.createTransport(getSmtpConfig());

transporter.verify().then(() => {
  console.log('SMTP transporter is configured and ready.');
}).catch(err => {
  console.warn('SMTP transporter verification failed. Check SMTP configuration.');
  console.warn(err?.message || err);
});

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname)));

app.post('/api/register', async (req, res) => {
  try {
    const payload = sanitizePayload(req.body);
    validatePayload(payload);

    const submission = {
      ...payload,
      interests: Array.isArray(payload.interests) ? payload.interests : [payload.interests].filter(Boolean),
      createdAt: new Date().toISOString(),
    };

    await storeSubmission(submission);
    await Promise.all([
      sendAdminNotification(submission),
      sendUserConfirmation(submission),
    ]);

    res.json({ success: true, message: 'Registration received.' });
  } catch (error) {
    console.error('Registration error:', error);
    const clientMessage = error.status === 400 ? error.message : buildFriendlyErrorMessage(error);
    res.status(error.status || 500).json({ success: false, message: clientMessage });
  }
});

app.get('/api/submissions', async (req, res) => {
  try {
    const filePath = path.join(__dirname, 'data', 'submissions.json');
    if (!existsSync(filePath)) {
      return res.json([]);
    }

    const raw = await readFile(filePath, 'utf8');
    const submissions = raw ? JSON.parse(raw) : [];
    res.json(submissions);
  } catch (error) {
    console.error('Submissions load error:', error);
    res.status(500).json({ success: false, message: 'Unable to load submissions.' });
  }
});

function buildFriendlyErrorMessage(error) {
  const msg = String(error.message || '').toLowerCase();

  if (msg.includes('wrong version number')) {
    return 'Unable to connect to the email server. For Gmail SMTP on port 587, set SMTP_SECURE=false and use an app password.';
  }
  if (msg.includes('invalid login') || msg.includes('authentication failed')) {
    return 'Email authentication failed. Please check SMTP_USER and SMTP_PASS.';
  }
  if (msg.includes('connection timed out') || msg.includes('connect ECONNREFUSED')) {
    return 'Cannot reach the email server. Check SMTP_HOST and SMTP_PORT.';
  }
  if (msg.includes('self signed certificate') || msg.includes('unable to verify the first certificate')) {
    return 'Email server certificate verification failed. Check your TLS settings.';
  }
  return 'Registration could not be completed due to an email server problem. Please try again later.';
}

app.listen(PORT, () => {
  console.log(`B-Genius backend running on http://localhost:${PORT}`);
});

function sanitizePayload(body) {
  const interests = body.interests || body.interested || [];
  return {
    fullname: String(body.fullname || '').trim(),
    gender: String(body.gender || '').trim(),
    dob: String(body.dob || '').trim(),
    nationality: String(body.nationality || '').trim(),
    contact_no: String(body.contact_no || '').trim(),
    email: String(body.email || '').trim(),
    message: String(body.message || '').trim(),
    interests,
    terms: Boolean(body.terms),
  };
}

function validatePayload(data) {
  if (!data.fullname) throw createValidationError('fullname is required');
  if (!data.gender) throw createValidationError('gender is required');
  if (!data.dob || Number.isNaN(Date.parse(data.dob)) || new Date(data.dob) > new Date()) {
    throw createValidationError('dob is required and must be a valid date in the past');
  }
  if (!data.nationality) throw createValidationError('nationality is required');
  if (!data.contact_no) throw createValidationError('contact_no is required');
  if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    throw createValidationError('email is required and must be valid');
  }
  if (!data.interests || data.interests.length === 0) {
    throw createValidationError('Please select at least one interest');
  }
  if (!data.terms) {
    throw createValidationError('User must accept terms and conditions');
  }
}

function createValidationError(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

async function storeSubmission(submission) {
  const dataDir = path.join(__dirname, 'data');
  if (!existsSync(dataDir)) {
    await mkdir(dataDir, { recursive: true });
  }

  const filePath = path.join(dataDir, 'submissions.json');
  let existing = [];

  if (existsSync(filePath)) {
    const raw = await readFile(filePath, 'utf8');
    existing = raw ? JSON.parse(raw) : [];
  }

  existing.push(submission);
  await writeFile(filePath, JSON.stringify(existing, null, 2), 'utf8');
}

function buildDetailRow(label, value) {
  return `
    <tr>
      <td style="padding:10px 15px; border-bottom:1px solid #e5e7eb; font-weight:600; color:#0f172a;">${label}</td>
      <td style="padding:10px 15px; border-bottom:1px solid #e5e7eb; color:#334155;">${value || '—'}</td>
    </tr>`;
}

function getAdminHtml(submission) {
  const interestList = Array.isArray(submission.interests) ? submission.interests.join(', ') : submission.interests;
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>New Registration - ${SITE_NAME}</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f7fb;font-family:Segoe UI, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:28px;overflow:hidden;box-shadow:0 20px 60px rgba(15,23,42,0.12);">
            <tr>
              <td style="background:linear-gradient(135deg,#226fb4,#1a5490);padding:30px 32px;text-align:center;color:#ffffff;">
                <h1 style="margin:0;font-size:26px;font-weight:800;letter-spacing:0.02em;">New Registration Received</h1>
                <p style="margin:.75rem 0 0;font-size:15px;opacity:.85;">A visitor completed the B-Genius Academy registration form.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 32px;">
                <p style="margin:0 0 18px;color:#334155;font-size:15px;line-height:1.7;">Review the registration details below and contact the family as needed.</p>
                <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border-radius:18px;overflow:hidden;">
                  ${buildDetailRow('Full Name', submission.fullname)}
                  ${buildDetailRow('Gender', submission.gender)}
                  ${buildDetailRow('Date of Birth', submission.dob)}
                  ${buildDetailRow('Nationality', submission.nationality)}
                  ${buildDetailRow('Contact Number', submission.contact_no)}
                  ${buildDetailRow('Email', submission.email)}
                  ${buildDetailRow('Interests', interestList)}
                  ${buildDetailRow('Message', submission.message || 'No message provided.')}
                  ${buildDetailRow('Submitted At', submission.createdAt)}
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 32px;">
                <p style="margin:0;font-size:13px;color:#64748b;">${SITE_NAME} registration system.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function getUserHtml(fullname, submission) {
  const interestList = Array.isArray(submission.interests) ? submission.interests.join(', ') : submission.interests;
  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>Your Registration Receipt</title>
  </head>
  <body style="margin:0;padding:0;background:#f3f7fb;font-family:Segoe UI, system-ui, -apple-system, BlinkMacSystemFont, sans-serif;">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation">
      <tr>
        <td align="center" style="padding:40px 16px;">
          <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:28px;overflow:hidden;box-shadow:0 20px 60px rgba(15,23,42,0.08);">
            <tr>
              <td style="background:#ffffff;padding:28px 32px;text-align:center;">
                <img src="https://bgenius-centerkw.com/images/b-genius-1.png" alt="${SITE_NAME}" width="120" style="display:block;margin:0 auto 18px;" />
                <h1 style="margin:0;font-size:28px;font-weight:800;color:#0f172a;">Thank you for registering!</h1>
                <p style="margin:10px 0 0;color:#64748b;font-size:15px;line-height:1.7;">Hi ${fullname}, we received your registration and our admissions team will contact you within 24 hours.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:0 32px 32px;">
                <div style="margin:24px 0;padding:22px;border-radius:22px;background:#f8fafc;">
                  <h2 style="margin:0 0 14px;font-size:18px;color:#226fb4;">Registration Summary</h2>
                  <p style="margin:0 0 10px;color:#334155;font-size:15px;"><strong>Contact</strong>: ${submission.contact_no}</p>
                  <p style="margin:0 0 10px;color:#334155;font-size:15px;"><strong>Email</strong>: ${submission.email}</p>
                  <p style="margin:0 0 10px;color:#334155;font-size:15px;"><strong>Interests</strong>: ${interestList}</p>
               <p style="margin:0 0 10px;color:#334155;font-size:15px;"><strong>Message</strong>: ${submission.message || 'No message provided.'}</p>
                </div>
                <div style="padding:22px;border-radius:22px;background:linear-gradient(135deg,#226fb4,#1a5490);color:#ffffff;">
                  <h2 style="margin:0 0 12px;font-size:18px;">What happens next?</h2>
                  <p style="margin:0;font-size:15px;line-height:1.8;">Our team is preparing your custom enrollment plan. We will contact you on the phone number above to confirm the best program and next steps.</p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="background:#f8fafc;padding:24px 32px;text-align:center;">
                <p style="margin:0;font-size:14px;color:#64748b;">If you need urgent support, please reply to this email or contact us through WhatsApp.</p>
                <p style="margin:10px 0 0;font-size:14px;color:#64748b;">${SITE_NAME}</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function sendAdminNotification(submission) {
  if (!ADMIN_EMAIL) return;
  return transporter.sendMail({
    from: `"${FROM_NAME}" <${FROM_EMAIL}>`,
    to: ADMIN_EMAIL,
    replyTo: REPLY_TO,
    subject: `New registration received — ${submission.fullname}`,
    html: getAdminHtml(submission),
    text: `New registration received from ${submission.fullname}. Contact: ${submission.contact_no}, ${submission.email}. Interests: ${submission.interests.join(', ')}.`,
  });
}

async function sendUserConfirmation(submission) {
  if (!submission.email) return;
  return transporter.sendMail({
    from: `"${FROM_NAME}" <${FROM_EMAIL}>`,
    to: submission.email,
    replyTo: REPLY_TO,
    subject: `Thank you for registering with ${SITE_NAME}`,
    html: getUserHtml(submission.fullname, submission),
    text: `Hi ${submission.fullname}, thank you for registering with ${SITE_NAME}. We received your registration and will contact you within 24 hours. You submitted: ${submission.interests.join(', ')}.`,
  });
}
