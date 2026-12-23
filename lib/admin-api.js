const crypto = require('crypto');
const express = require('express');
const auth = require('./auth');
const store = require('./store');
const mailer = require('./mailer');
const labels = require('./labels');
const exporters = require('./exporters');
const { filterRequests } = require('./requests');
const { HttpError, wrap, rateLimit } = require('./http');

const router = express.Router();
const MINUTE = 60 * 1000;
const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();
const isActiveAdmin = (u) => u.active && u.role === 'admin' && u.hash;

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  // The cookie is SameSite=Strict; JSON-only writes also rule out plain form posts.
  if (!['GET', 'HEAD', 'DELETE'].includes(req.method) && !req.is('application/json')) {
    return next(new HttpError(415, 'json_only'));
  }
  next();
});

/* ── Sign in and passwords ───────────────────────── */

router.post('/login',
  rateLimit({ windowMs: 15 * MINUTE, max: 30 }),
  rateLimit({ windowMs: 15 * MINUTE, max: 10, key: (req) => `u:${String(req.body?.login || '').toLowerCase().slice(0, 200)}` }),
  wrap(async (req, res) => {
    const login = String(req.body.login || '').trim();
    const user = (await store.read('users')).find((u) => same(u.username, login) || same(u.email, login));
    const valid = await auth.verifyPassword(req.body.password, user?.hash);
    if (!valid || !user.active) throw new HttpError(401, 'bad_login');
    await store.update('users', (users) => {
      const saved = users.find((u) => u.id === user.id);
      if (saved) saved.lastLoginAt = new Date().toISOString();
    });
    auth.startSession(res, user);
    res.json({ user: auth.publicUser(user), labels });
  }));

router.post('/logout', (req, res) => {
  auth.endSession(res);
  res.json({ ok: true });
});

router.post('/forgot', rateLimit({ windowMs: 60 * MINUTE, max: 5 }), wrap(async (req, res) => {
  const login = String(req.body.login || '').trim();
  const found = await store.update('users', (users) => {
    const user = users.find((u) => u.active && (same(u.username, login) || same(u.email, login)));
    return user && { user: { ...user }, token: auth.issueResetToken(user, 1) };
  });
  // Same answer either way, and no waiting on SMTP, so accounts cannot be probed.
  if (found) mailer.sendReset(found.user, auth.resetLink(found.token)).catch((e) => console.error(`Reset email failed: ${e.message}`));
  res.json({ ok: true });
}));

router.post('/reset', rateLimit({ windowMs: 15 * MINUTE, max: 20 }), wrap(async (req, res) => {
  const tokenHash = auth.sha256(String(req.body.token || ''));
  const hash = await auth.hashPassword(req.body.password);
  await store.update('users', (users) => {
    const user = users.find((u) => u.active && u.reset?.hash === tokenHash && u.reset.exp > Date.now());
    if (!user) throw new HttpError(400, 'bad_token');
    user.hash = hash;
    user.sessionVersion += 1;
    delete user.reset;
  });
  res.json({ ok: true });
}));

router.use(wrap(auth.requireUser));

router.get('/me', (req, res) => res.json({ user: auth.publicUser(req.user), labels }));

router.put('/me/password', rateLimit({ windowMs: 15 * MINUTE, max: 10 }), wrap(async (req, res) => {
  if (!(await auth.verifyPassword(req.body.current, req.user.hash))) throw new HttpError(400, 'bad_current');
  const hash = await auth.hashPassword(req.body.password);
  const user = await store.update('users', (users) => {
    const saved = users.find((u) => u.id === req.user.id);
    saved.hash = hash;
    saved.sessionVersion += 1;
    return saved;
  });
  auth.startSession(res, user); // other devices are signed out, this one stays
  res.json({ ok: true });
}));

/* ── Requests ────────────────────────────────────── */

router.get('/requests', wrap(async (req, res) => {
  const all = await store.read('requests');
  const { items, counts } = filterRequests(all, req.query);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 5000);
  res.json({ items: items.slice(0, limit), total: items.length, counts, unread: all.filter((r) => !r.read).length });
}));

async function sendExport(req, res, type) {
  const lang = req.query.lang === 'en' ? 'en' : 'ar';
  const { items } = filterRequests(await store.read('requests'), req.query);
  const buffer = await (type === 'pdf' ? exporters.toPdf : exporters.toExcel)(items, lang);
  res.type(type);
  res.attachment(`bgenius-requests-${new Date().toISOString().slice(0, 10)}.${type}`);
  res.send(buffer);
}
router.get('/export.xlsx', wrap((req, res) => sendExport(req, res, 'xlsx')));
router.get('/export.pdf', wrap((req, res) => sendExport(req, res, 'pdf')));

router.patch('/requests/:id', wrap(async (req, res) => {
  const { status, read, notes } = req.body;
  if (status !== undefined && !Object.hasOwn(labels.status, status)) throw new HttpError(400, 'bad_status');
  const saved = await store.update('requests', (all) => {
    const item = all.find((r) => r.id === req.params.id);
    if (!item) throw new HttpError(404, 'not_found');
    if (status !== undefined) item.status = status;
    if (read !== undefined) item.read = Boolean(read);
    if (notes !== undefined) item.notes = String(notes).slice(0, 5000);
    if (status !== undefined || notes !== undefined) {
      item.updatedAt = new Date().toISOString();
      item.updatedBy = req.user.name;
    }
    return item;
  });
  res.json(saved);
}));

router.post('/requests/:id/resend', rateLimit({ windowMs: 15 * MINUTE, max: 20 }), wrap(async (req, res) => {
  const item = (await store.read('requests')).find((r) => r.id === req.params.id);
  if (!item) throw new HttpError(404, 'not_found');
  res.json(await mailer.sendRequestEmails(item, { admin: item.mail?.admin === 'failed' }));
}));

router.delete('/requests/:id', auth.requireAdmin, wrap(async (req, res) => {
  await store.update('requests', (all) => {
    const index = all.findIndex((r) => r.id === req.params.id);
    if (index < 0) throw new HttpError(404, 'not_found');
    all.splice(index, 1);
  });
  res.json({ ok: true });
}));

/* ── Users (admins only) ─────────────────────────── */

router.use('/users', auth.requireAdmin);

router.get('/users', wrap(async (req, res) => {
  res.json((await store.read('users')).map(auth.publicUser));
}));

function parseUser(body, users, existing) {
  const user = {
    name: String(body.name || '').trim().slice(0, 100),
    username: String(body.username || '').trim(),
    email: String(body.email || '').trim().slice(0, 200),
    role: body.role === 'admin' ? 'admin' : 'staff',
    active: body.active !== false,
  };
  if (!user.name) throw new HttpError(400, 'need_name');
  if (!/^[\w.-]{3,40}$/.test(user.username)) throw new HttpError(400, 'bad_username');
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(user.email)) throw new HttpError(400, 'bad_email');
  const others = users.filter((u) => u.id !== existing?.id);
  if (others.some((u) => same(u.username, user.username))) throw new HttpError(409, 'username_taken');
  if (others.some((u) => same(u.email, user.email))) throw new HttpError(409, 'email_taken');
  return user;
}

router.post('/users', wrap(async (req, res) => {
  const hash = await auth.hashPassword(req.body.password);
  const user = await store.update('users', (users) => {
    const created = {
      id: crypto.randomUUID(), ...parseUser(req.body, users), hash, sessionVersion: 1, createdAt: new Date().toISOString(),
    };
    users.push(created);
    return created;
  });
  res.status(201).json(auth.publicUser(user));
}));

router.put('/users/:id', wrap(async (req, res) => {
  const hash = req.body.password ? await auth.hashPassword(req.body.password) : null;
  const user = await store.update('users', (users) => {
    const saved = users.find((u) => u.id === req.params.id);
    if (!saved) throw new HttpError(404, 'not_found');
    Object.assign(saved, parseUser(req.body, users, saved));
    if (hash) {
      saved.hash = hash;
      saved.sessionVersion += 1;
      delete saved.reset;
    }
    if (!users.some(isActiveAdmin)) throw new HttpError(409, 'last_admin');
    return saved;
  });
  if (user.id === req.user.id) auth.startSession(res, user);
  res.json(auth.publicUser(user));
}));

router.delete('/users/:id', wrap(async (req, res) => {
  if (req.params.id === req.user.id) throw new HttpError(409, 'delete_self');
  await store.update('users', (users) => {
    const index = users.findIndex((u) => u.id === req.params.id);
    if (index < 0) throw new HttpError(404, 'not_found');
    users.splice(index, 1);
  });
  res.json({ ok: true });
}));

module.exports = router;
