const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

let Sentry = null;
const dsn = process.env.SENTRY_DSN;

if (dsn && process.env.NODE_ENV !== 'test') {
  Sentry = require('@sentry/node');
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: `sim-workshop-backend@${require('../../package.json').version}`,
    sendDefaultPii: false,
    tracesSampleRate: Math.min(1, Math.max(0, Number(process.env.SENTRY_TRACES_SAMPLE_RATE) || 0)),
    beforeSend(event) {
      if (event.request) {
        delete event.request.cookies;
        delete event.request.data;
        delete event.request.query_string;
        if (event.request.headers) {
          for (const h of Object.keys(event.request.headers)) {
            if (/^(cookie|authorization|x-csrf-token)$/i.test(h)) delete event.request.headers[h];
          }
        }
      }
      if (event.user) event.user = { id: event.user.id, role: event.user.role };
      return event;
    },
  });
}

function laporkan(err, req) {
  if (!Sentry) return;
  Sentry.withScope((scope) => {
    if (req) {
      scope.setTag('route', `${req.method} ${req.route?.path || req.path}`);
      if (req.user) scope.setUser({ id: String(req.user.id), role: req.user.role });
    }
    Sentry.captureException(err);
  });
}

module.exports = { aktif: () => Boolean(Sentry), laporkan, Sentry: () => Sentry };
