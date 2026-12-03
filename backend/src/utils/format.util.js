/**
 * Helper format tanggal/waktu berbahasa Indonesia (zona WIB).
 */
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Ubah Date/string DATE MySQL menjadi 'YYYY-MM-DD' tanpa pergeseran zona waktu. */
function toISODate(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  const d = new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** '2026-05-18' -> '18 Mei 2026' */
function formatTanggal(value, short = false) {
  const iso = toISODate(value);
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${(short ? BULAN_PENDEK : BULAN)[m - 1]} ${y}`;
}

/** Rentang tanggal: '18 Mei 2026' atau '18 Mei 2026 – 20 Mei 2026' */
function formatRentang(mulai, selesai) {
  const a = toISODate(mulai);
  const b = toISODate(selesai);
  if (!b || a === b) return formatTanggal(a);
  return `${formatTanggal(a)} – ${formatTanggal(b)}`;
}

/** '09:00:00' -> '09:00' */
function hhmm(time) {
  return time ? String(time).slice(0, 5) : null;
}

/** DATETIME -> '18 Mei 2026 - 08.47 WIB' */
function formatWaktuPresensi(value) {
  if (!value) return null;
  const d = new Date(value);
  return `${formatTanggal(d, true)} - ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')} WIB`;
}

/** DATETIME -> '17 Mei 2026, 10:15' */
function formatTanggalJam(value, suffix = '') {
  if (!value) return null;
  const d = new Date(value);
  return `${formatTanggal(d)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}${suffix}`;
}

/** DATETIME lokal (WIB) -> ISO string dengan offset +07:00 */
function toISOStringWIB(value) {
  if (!value) return null;
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}+07:00`;
}

function initials(name = '') {
  return name
    .replace(/^(Prof\.|Dr\.|Ir\.)\s*/gi, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

/** Jarak dua titik GPS dalam meter (haversine) */
function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * Tanggal sesi presensi untuk kegiatan [start..end]:
 * hari ini bila berada dalam rentang kegiatan, selain itu tanggal mulai.
 */
function attendanceSessionDate(start, end, tanggalList = null) {
  const today = toISODate(new Date());
  // Jadwal tidak berurutan: sesi = hari ini bila termasuk jadwal, selain itu sesi terdekat berikutnya
  let list = [];
  try { list = tanggalList ? (typeof tanggalList === 'string' ? JSON.parse(tanggalList) : tanggalList) : []; } catch { list = []; }
  if (Array.isArray(list) && list.length) {
    const sorted = list.map(String).sort();
    return sorted.includes(today) ? today : (sorted.find((d) => d > today) || sorted[sorted.length - 1]);
  }
  const s = toISODate(start);
  const e = toISODate(end) || s;
  return s && today >= s && today <= e ? today : s;
}

/** Semua tanggal sesi kegiatan (jadwal lompat atau rentang berurutan), format YYYY-MM-DD */
function workshopDays(start, end, tanggalList = null) {
  let list = [];
  try { list = tanggalList ? (typeof tanggalList === 'string' ? JSON.parse(tanggalList) : tanggalList) : []; } catch { list = []; }
  if (Array.isArray(list) && list.length) return list.map(String).sort();
  const s = toISODate(start);
  const e = toISODate(end) || s;
  if (!s) return [];
  const days = [];
  for (let d = new Date(s + 'T00:00:00Z'); d.toISOString().slice(0, 10) <= e && days.length < 366; d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

/** Lama jendela unggah bukti kehadiran setelah kegiatan online selesai */
const BATAS_BUKTI_ONLINE_HARI = 3;

/**
 * Kegiatan ONLINE yang sudah selesai: peserta langsung dapat mengisi absensi dengan
 * mengunggah bukti kehadiran (diverifikasi Humas / Mitra) hingga BATAS_BUKTI_ONLINE_HARI hari.
 * Selesai = jam selesai di hari terakhir sudah lewat (WIB) atau panitia menandai selesai.
 * Hasil: { dibuka, tanggal (hari presensi yang dicatat), mulai, batas } — waktu dalam ISO.
 */
function onlineProofWindow(row, now = new Date()) {
  const tutup = { dibuka: false, tanggal: null, mulai: null, batas: null };
  if (!row || row.mode !== 'online' || ['draft', 'diajukan', 'dibatalkan'].includes(row.status)) return tutup;
  const days = workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  const last = days[days.length - 1];
  if (!last) return tutup;
  const jam = hhmm(row.waktu_selesai) || '23:59';
  const akhir = new Date(`${last}T${jam}:00+07:00`);
  const batas = new Date(akhir.getTime() + BATAS_BUKTI_ONLINE_HARI * 86400000);
  const selesai = row.status === 'selesai' || now >= akhir;
  return { dibuka: selesai && now <= batas, tanggal: last, mulai: akhir.toISOString(), batas: batas.toISOString() };
}

/**
 * Batas pembatalan pendaftaran: 24 jam sebelum kegiatan dimulai (WIB).
 * Kegiatan online juga ditutup saat link pertemuan dibagikan (00.00 WIB H-1), mana yang lebih dulu,
 * agar peserta yang sudah menerima link tidak bisa membatalkan.
 */
function cancelDeadline(row) {
  const tgl = toISODate(row.tanggal_mulai);
  if (!tgl) return null;
  const mulai = Date.parse(`${tgl}T${hhmm(row.waktu_mulai) || '00:00'}:00+07:00`);
  if (!Number.isFinite(mulai)) return null;
  let batas = mulai - 24 * 3600 * 1000;
  if (row.mode === 'online') batas = Math.min(batas, Date.parse(`${tgl}T00:00:00+07:00`) - 24 * 3600 * 1000);
  return new Date(batas);
}

module.exports = {
  BATAS_BUKTI_ONLINE_HARI,
  onlineProofWindow,
  BULAN,
  workshopDays,
  toISODate,
  attendanceSessionDate,
  cancelDeadline,
  formatTanggal,
  formatRentang,
  formatWaktuPresensi,
  formatTanggalJam,
  toISOStringWIB,
  hhmm,
  initials,
  slugify,
  distanceMeters,
};
