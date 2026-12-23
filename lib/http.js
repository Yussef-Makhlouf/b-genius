class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

// Small in-memory limiter: enough for one process behind nginx.
function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  }, windowMs).unref();

  return (req, res, next) => {
    const id = key(req);
    const now = Date.now();
    let entry = hits.get(id);
    if (!entry || entry.until < now) {
      entry = { count: 0, until: now + windowMs };
      hits.set(id, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      return next(new HttpError(429, 'too_many', 'Too many attempts. Please try again later.'));
    }
    next();
  };
}

module.exports = { HttpError, wrap, rateLimit };
