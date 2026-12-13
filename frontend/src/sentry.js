const DSN = import.meta.env.VITE_SENTRY_DSN;
let sentry = null;
const antrean = [];
let pengguna = null;

const bersihkanUrl = url => String(url || '').split('?')[0].split('#')[0];

export function initSentry() {
  if (!DSN) return;
  import('@sentry/react').then(S => {
    S.init({
      dsn: DSN,
      environment: import.meta.env.VITE_SENTRY_ENVIRONMENT || import.meta.env.MODE,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      beforeSend(event) {
        if (event.request) {
          event.request.url = bersihkanUrl(event.request.url);
          delete event.request.cookies;
          delete event.request.headers;
          delete event.request.query_string;
        }
        if (event.user) event.user = { id: event.user.id, role: event.user.role };
        return event;
      },
      beforeBreadcrumb(b) {
        if (b.category === 'ui.input') return null;
        if (b.data?.url) b.data.url = bersihkanUrl(b.data.url);
        if (b.data?.to) b.data.to = bersihkanUrl(b.data.to);
        if (b.data?.from) b.data.from = bersihkanUrl(b.data.from);
        return b;
      },
    });
    sentry = S;
    if (pengguna) S.setUser(pengguna);
    antrean.splice(0).forEach(([err, ctx]) => laporkanGalat(err, ctx));
  }).catch(() => { });
}

export function laporkanGalat(error, context) {
  if (!DSN) return;
  if (!sentry) { if (antrean.length < 20) antrean.push([error, context]); return; }
  sentry.captureException(error, context?.componentStack ? { contexts: { react: { componentStack: context.componentStack } } } : undefined);
}

export function setPenggunaSentry(user) {
  if (!DSN) return;
  pengguna = user ? { id: String(user.id), role: user.role } : null;
  if (sentry) sentry.setUser(pengguna);
}
