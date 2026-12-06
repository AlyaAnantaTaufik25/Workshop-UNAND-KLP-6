/**
 * Tata letak isian sertifikat di atas berkas template yang diunggah.
 * x / y = titik TENGAH isian dalam persen lebar / tinggi halaman (y diukur dari atas).
 * size = ukuran huruf (pt pada halaman A4 lanskap; diskalakan mengikuti ukuran template).
 * Untuk "qr", size = sisi kotak QR; untuk "ttd", size = ukuran huruf jabatan.
 *
 * Template berlaku sama untuk semua peserta: keterangan, nama kegiatan, dan tanggal ditulis
 * langsung di desain. Sistem hanya menimpakan data yang berbeda per peserta (nama, nomor,
 * tanda tangan) serta QR & kode keaslian untuk verifikasi.
 */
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

/** Gabungkan dengan bawaan & batasi nilai (aman untuk data dari form) */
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
    // Nomor: awalan "Nomor:" bisa dimatikan bila desain sudah memuat label nomor
    if (k === 'nomor') out[k].label = v.label === undefined ? true : Boolean(v.label);
  }
  return out;
}

/**
 * Posisi gambar tanda tangan & stempel di dalam satu slot penandatangan.
 * Koordinat slot: lebar 190 × tinggi 100 (y dari atas; garis nama di y = 70).
 * x / y = titik tengah gambar, s = skala (1 = ukuran bawaan: TTD 110×48, stempel 62×62).
 */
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
