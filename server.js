const path = require('path');
const express = require('express');
const cors = require('cors');
const config = require('./lib/config');
const store = require('./lib/store');
const auth = require('./lib/auth');
const mailer = require('./lib/mailer');
const adminApi = require('./lib/admin-api');
const { parseSubmission } = require('./lib/requests');
const { HttpError, wrap, rateLimit } = require('./lib/http');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // nginx on the same machine
app.use(express.json({ limit: '100kb' }));

/* ── Registration form ───────────────────────────── */

// Live Server (port 5501) posts here from another origin during development.
const devCors = cors({ origin: ['http://localhost:5501', 'http://127.0.0.1:5501'] });
app.options('/api/register', devCors);
app.post('/api/register', devCors, rateLimit({ windowMs: 60 * 60 * 1000, max: 20 }), wrap(async (req, res) => {
  const request = store.newRequest(parseSubmission(req.body));
  await store.update('requests', (all) => { all.push(request); });
  // The visitor does not wait for SMTP; the outcome shows up in the dashboard.
  mailer.sendRequestEmails(request).catch((error) => console.error('Could not record email result:', error));
  res.json({ success: true, message: 'Registration received.' });
}));

/* ── Dashboard ───────────────────────────────────── */

app.use('/api/admin', adminApi);
app.get('/admin.html', (req, res) => res.redirect(301, '/admin/'));
app.use('/admin', (req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
  });
  next();
}, express.static(path.join(config.root, 'admin')));

/* ── Public site ─────────────────────────────────── */

// Only these are served. Never serve the project root: it holds .env, .git and customer data.
for (const dir of ['css', 'js', 'images', 'fonts']) {
  app.use(`/${dir}`, express.static(path.join(config.root, dir)));
}
app.get('/manifest.json', (req, res) => res.sendFile(path.join(config.root, 'manifest.json')));
app.get(['/', '/index.html'], (req, res) => res.sendFile(path.join(config.root, 'index.html')));

app.use((req, res, next) => next(new HttpError(404, 'not_found', 'Not found')));

app.use((error, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({
    success: false,
    code: error.code || 'error',
    message: status >= 500 ? 'Something went wrong. Please try again later.' : error.message,
  });
});

(async () => {
  await store.init();
  await auth.init();
  app.listen(config.port, () => {
    console.log(`BGenius Center running on http://localhost:${config.port} (dashboard: /admin/)`);
    mailer.verify();
  });
})().catch((error) => { console.error(error); process.exit(1); });
