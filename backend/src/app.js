const fs = require('fs');
const path = require('path');
const express = require('express');
const compression = require('compression');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const config = require('./config/app.config');
const apiRoutes = require('./routes/api.routes');
const notFoundHandler = require('./middlewares/notFound.middleware');
const errorHandler = require('./middlewares/errorHandler.middleware');
const { requestContext } = require('./utils/requestContext');
const { UPLOAD_ROOT } = require('./services/storage.service');

const app = express();
const isDev = config.app.env !== 'production';

if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : process.env.TRUST_PROXY);

const isAllowedOrigin = (origin) =>
  config.cors.origin.includes(origin) || (isDev && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));

const isSameOrigin = (origin, req) => {
  try {
    const host = (req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    return Boolean(host) && new URL(origin).host === host;
  } catch { return false; }
};
const originOk = (origin, req) => !origin || isAllowedOrigin(origin) || isSameOrigin(origin, req);

const FRONTEND_DIST = path.resolve(process.env.FRONTEND_DIST || path.join(__dirname, '../../frontend/dist'));
const serveFrontend = process.env.SERVE_FRONTEND !== 'false';
const adaFrontend = () => serveFrontend && fs.existsSync(path.join(FRONTEND_DIST, 'index.html'));

app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      'script-src': ["'self'"],
      'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      'font-src': ["'self'", 'data:', 'https://fonts.gstatic.com'],
      'img-src': ["'self'", 'data:', 'blob:', 'https:'],
      'connect-src': ["'self'", 'data:', 'blob:', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://*.ingest.sentry.io', 'https://*.ingest.us.sentry.io', 'https://*.ingest.de.sentry.io',
        ...String(process.env.SENTRY_CSP_CONNECT || '').split(',').map((x) => x.trim()).filter(Boolean)],
      'worker-src': ["'self'", 'blob:'],
      'frame-src': ["'self'", 'blob:', 'data:'],
      'media-src': ["'self'", 'blob:', 'data:'],
      'upgrade-insecure-requests': null,
    },
  },
}));

app.use(compression({
  filter: (req, res) => !/\/notifications\/stream/.test(req.path) && compression.filter(req, res),
}));

app.use(
  cors((req, callback) => callback(null, {
    origin: originOk(req.get('origin'), req),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }))
);

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

app.use(requestContext);

app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (!originOk(origin, req)) {
    return res.status(403).json({ success: false, message: 'Permintaan lintas situs ditolak', errors: ['CSRF'] });
  }
  return next();
});

const limiter = (max, windowMs, message) => rateLimit({
  windowMs, max, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { success: false, message, errors: ['RATE_LIMIT'] },
});
const prefix = config.app.apiPrefix;
app.use(`${prefix}/auth/login`, limiter(parseInt(process.env.RATE_LIMIT_LOGIN, 10) || (isDev ? 300 : 30), 15 * 60 * 1000, 'Terlalu banyak percobaan masuk dari jaringan ini. Coba lagi dalam 15 menit.'));
app.use(`${prefix}/auth/password-reset-request`, limiter(isDev ? 100 : 10, 60 * 60 * 1000, 'Terlalu banyak permintaan reset dari jaringan ini. Coba lagi nanti.'));
app.use(`${prefix}/auth/reactivation-request`, limiter(isDev ? 100 : 10, 60 * 60 * 1000, 'Terlalu banyak permintaan aktivasi dari jaringan ini. Coba lagi nanti.'));
app.use(`${prefix}/auth/register`, limiter(isDev ? 100 : 10, 60 * 60 * 1000, 'Terlalu banyak pendaftaran akun dari jaringan ini. Coba lagi nanti.'));
app.use(prefix, limiter(parseInt(process.env.RATE_LIMIT_API, 10) || 1200, 60 * 1000, 'Terlalu banyak permintaan. Coba lagi sebentar lagi.'));

app.use('/uploads/pendaftaran', (req, res) => res.status(404).json({ success: false, message: 'Berkas tidak ditemukan' }));
app.use('/uploads', express.static(UPLOAD_ROOT, { maxAge: '7d', fallthrough: false, index: false }));

{
  app.get('/', (req, res, next) => {
    if (adaFrontend()) return next();
    res.json({
      name: 'SIM Workshop Universitas Andalas (UNAND) API',
      version: '1.1.0',
      healthCheck: `${prefix}/health`,
    });
  });
}

const microCache = require('./utils/microCache.util');
app.use(prefix, (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || /^\/auth(\/|$)/.test(req.path)) return next();
  microCache.bersihkan();
  res.on('finish', () => microCache.bersihkan());
  return next();
});

const realtime = require('./services/realtime.service');
const NO_BROADCAST = /^\/(auth|notifications|health)(\/|$)/;
app.use(prefix, (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || NO_BROADCAST.test(req.path)) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const resource = req.path.split('/').filter(Boolean)[0] || 'data';
    realtime.broadcast('change', { resource, method: req.method, by: req.user?.id || null, at: Date.now() });
  });
  return next();
});

app.use(prefix, apiRoutes);

if (process.env.API_DOCS_ENABLED !== 'false') {
  const { buildSpec } = require('./docs/openapi');
  const swaggerDir = require('swagger-ui-dist').getAbsoluteFSPath();
  let spec = null;
  app.get(`${prefix}/openapi.json`, (req, res) => {
    spec = spec || buildSpec({ serverUrl: prefix });
    res.set('Cache-Control', 'no-cache').json(spec);
  });
  app.get('/api-docs', (req, res) => (req.originalUrl.split('?')[0].endsWith('/')
    ? res.sendFile(path.join(__dirname, 'docs/swagger.html'))
    : res.redirect(301, '/api-docs/')));
  app.get('/api-docs/init.js', (req, res) => res.sendFile(path.join(__dirname, 'docs/swagger-init.js')));
  app.use('/api-docs', express.static(swaggerDir, { index: false, maxAge: '1d' }));
}

if (serveFrontend) {
  app.use('/assets', express.static(path.join(FRONTEND_DIST, 'assets'), { maxAge: '1y', immutable: true, index: false, fallthrough: false }));
  const PWA_FILES = /^(sw\.js|manifest\.webmanifest|workbox-[\w-]+\.js|index\.html)$/;
  app.use(express.static(FRONTEND_DIST, {
    index: false,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      const nama = path.basename(filePath);
      if (!PWA_FILES.test(nama)) return;
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      if (nama === 'sw.js') res.setHeader('Service-Worker-Allowed', '/');
    },
  }));
  const indexHtml = path.join(FRONTEND_DIST, 'index.html');
  app.get(/^(?!\/(api|uploads)(\/|$)).*/, (req, res, next) => {
    if (!adaFrontend()) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

app.serveFrontend = adaFrontend();
module.exports = app;
