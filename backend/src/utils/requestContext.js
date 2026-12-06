const { AsyncLocalStorage } = require('async_hooks');

/**
 * Konteks per-request (IP, user-agent, user) yang bisa dibaca dari service mana pun
 * tanpa meneruskan `req` — dipakai audit log.
 */
const storage = new AsyncLocalStorage();

function requestContext(req, res, next) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  // Alamat yang dipakai membuka aplikasi (untuk tautan/QR yang dibuat server)
  const proxy = Boolean(process.env.TRUST_PROXY);
  const host = (proxy && String(req.headers['x-forwarded-host'] || '').split(',')[0].trim()) || req.headers.host || '';
  const proto = (proxy && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim()) || req.protocol || 'http';
  storage.run({
    ip: forwarded || req.socket?.remoteAddress || null, userAgent: String(req.headers['user-agent'] || '').slice(0, 300), user: null,
    origin: host ? `${proto}://${host}` : null,
  }, next);
}

/** Dipanggil middleware auth setelah user diketahui */
function setContextUser(user) {
  const ctx = storage.getStore();
  if (ctx) ctx.user = user;
}

const getContext = () => storage.getStore() || {};

module.exports = { requestContext, setContextUser, getContext };
