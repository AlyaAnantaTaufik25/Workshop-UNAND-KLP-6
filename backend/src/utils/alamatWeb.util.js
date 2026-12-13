const os = require('os');
const { getContext } = require('./requestContext');

const LOKAL = /^(localhost|127\.\d+\.\d+\.\d+|\[?::1\]?|0\.0\.0\.0)$/i;
const bersih = (u) => String(u || '').trim().replace(/\/+$/, '');

function ipJaringan() {
  const kandidat = [];
  for (const [nama, daftar] of Object.entries(os.networkInterfaces())) {
    for (const a of daftar || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      const virtual = /virtual|vbox|vmware|wsl|hyper-v|vethernet|docker|loopback/i.test(nama) || a.address.startsWith('169.254.');
      const skor = (virtual ? 0 : 10) + (a.address.startsWith('192.168.') ? 3 : a.address.startsWith('10.') ? 2 : a.address.startsWith('172.') ? 1 : 0);
      kandidat.push({ ip: a.address, skor });
    }
  }
  kandidat.sort((x, y) => y.skor - x.skor);
  return kandidat[0]?.ip || null;
}

function alamatWeb() {
  const publik = bersih(process.env.PUBLIC_WEB_URL);
  if (publik) return publik;
  const app = bersih(process.env.APP_URL);
  try { if (app && !LOKAL.test(new URL(app).hostname)) return app; } catch { }

  const asal = getContext().origin;
  const port = process.env.PORT || 5000;
  let url;
  try { url = new URL(asal || `http://localhost:${port}`); } catch { url = new URL(`http://localhost:${port}`); }
  if (LOKAL.test(url.hostname)) {
    const ip = ipJaringan();
    if (ip) url.hostname = ip;
  }
  return bersih(url.origin);
}

module.exports = { alamatWeb, ipJaringan };
