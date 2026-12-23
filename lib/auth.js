const crypto = require('crypto');
const { promisify } = require('util');
const store = require('./store');
const config = require('./config');
const { HttpError } = require('./http');

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'bg_admin';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_PASSWORD = 8;
let secret;

async function init() {
  secret = await store.sessionSecret();
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200) {
    throw new HttpError(400, 'weak_password', `Password must be at least ${MIN_PASSWORD} characters`);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}

// Unknown users still cost one scrypt, so timing does not reveal who exists.
async function verifyPassword(password, stored) {
  const [salt, hash] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const actual = await scrypt(String(password || '').slice(0, 200), salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(hash, 'hex')) && Boolean(stored);
}

const sign = (body) => crypto.createHmac('sha256', secret).update(body).digest('base64url');

function cookieOptions() {
  return { httpOnly: true, sameSite: 'strict', secure: config.isProduction, path: '/api/admin' };
}

function startSession(res, user) {
  const body = Buffer.from(JSON.stringify({ id: user.id, v: user.sessionVersion, exp: Date.now() + SESSION_MS })).toString('base64url');
  res.cookie(COOKIE, `${body}.${sign(body)}`, { ...cookieOptions(), maxAge: SESSION_MS });
}

function endSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

function readCookie(req) {
  const match = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  if (!match) return null;
  const [body, signature = ''] = match[1].split('.');
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const session = JSON.parse(Buffer.from(body, 'base64url').toString());
  return session.exp > Date.now() ? session : null;
}

async function requireUser(req, res, next) {
  try {
    const session = readCookie(req);
    const user = session && (await store.read('users')).find((u) => u.id === session.id);
    // sessionVersion changes with the password, so old sessions die with it.
    if (!user || !user.active || user.sessionVersion !== session.v) throw new HttpError(401, 'unauthorized');
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

function requireAdmin(req, res, next) {
  next(req.user.role === 'admin' ? undefined : new HttpError(403, 'forbidden'));
}

// Returns the one-time link token; only its hash is stored.
function issueResetToken(user, hours) {
  const token = crypto.randomBytes(32).toString('hex');
  user.reset = { hash: sha256(token), exp: Date.now() + hours * 60 * 60 * 1000 };
  return token;
}

const resetLink = (token) => `${config.appUrl}/admin/#reset=${token}`;

function publicUser(user) {
  const { id, name, username, email, role, active, createdAt, lastLoginAt } = user;
  return { id, name, username, email, role, active, createdAt, lastLoginAt: lastLoginAt || null };
}

module.exports = {
  init, hashPassword, verifyPassword, startSession, endSession, requireUser, requireAdmin,
  issueResetToken, resetLink, sha256, publicUser,
};
