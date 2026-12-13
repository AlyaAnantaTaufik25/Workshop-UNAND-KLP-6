const FIELDS = {
  nomor:      { label: 'Nomor sertifikat',      show: true,  x: 50, y: 29,   size: 10.5, min: 6,  max: 24 },
  nama:       { label: 'Nama peserta',          show: true,  x: 50, y: 40,   size: 30,   min: 12, max: 60, required: true },
  ttd:        { label: 'Tanda tangan & stempel', show: true, x: 50, y: 75,   size: 10,   min: 7,  max: 16 },
  qr:         { label: 'QR verifikasi',         show: true,  x: 90, y: 86,   size: 62,   min: 36, max: 120 },
  kode:       { label: 'Kode keaslian',         show: true,  x: 22, y: 92,   size: 7,    min: 5,  max: 12 },
};

const DEFAULT_LAYOUT = Object.fromEntries(Object.entries(FIELDS).map(([k, f]) => [k, { show: f.show, x: f.x, y: f.y, size: f.size }]));

const clamp = (v, lo, hi, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

function normalizeLayout(raw) {
  let obj = raw;
  if (typeof raw === 'string') { try { obj = JSON.parse(raw); } catch { obj = null; } }
  const out = {};
  for (const [k, f] of Object.entries(FIELDS)) {
    const v = (obj && typeof obj === 'object' && obj[k]) || {};
    out[k] = {
      show: f.required ? true : (v.show === undefined ? f.show : Boolean(v.show)),
      x: clamp(v.x, 0, 100, f.x),
      y: clamp(v.y, 0, 100, f.y),
      size: clamp(v.size, f.min, f.max, f.size),
    };
    if (k === 'nomor') out[k].label = v.label === undefined ? true : Boolean(v.label);
  }
  return out;
}

const POSISI_TTD_DEFAULT = { ttd: { x: 95, y: 40, s: 1 }, stempel: { x: 55, y: 45, s: 1 } };

function normalizePosisiTtd(raw) {
  let obj = raw;
  if (typeof raw === 'string') { try { obj = JSON.parse(raw); } catch { obj = null; } }
  const out = {};
  for (const [k, d] of Object.entries(POSISI_TTD_DEFAULT)) {
    const v = (obj && typeof obj === 'object' && obj[k]) || {};
    out[k] = { x: clamp(v.x, 0, 190, d.x), y: clamp(v.y, 0, 100, d.y), s: clamp(v.s, 0.4, 2, d.s) };
  }
  return out;
}

module.exports = { FIELDS, DEFAULT_LAYOUT, normalizeLayout, POSISI_TTD_DEFAULT, normalizePosisiTtd };
