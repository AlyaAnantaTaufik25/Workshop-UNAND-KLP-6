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

/**
 * Jadwal per sesi kegiatan (satu sesi per hari pelaksanaan):
 *   [{ tanggal: 'YYYY-MM-DD', mulai: 'HH:MM'|null, selesai: 'HH:MM'|null, judul: '' }]
 * Jam & judul per sesi diambil dari kolom jadwal_sesi (JSON); hari tanpa entri memakai
 * waktu_mulai / waktu_selesai kegiatan. Dipakai jendela absensi, deteksi bentrok ruangan,
 * syarat kehadiran sertifikat, dan tampilan jadwal.
 */
function parseJadwalSesi(raw) {
  let list = [];
  try { list = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : []; } catch { list = []; }
  return Array.isArray(list) ? list : [];
}
function jadwalSesi(row) {
  const days = workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  const ov = new Map(parseJadwalSesi(row.jadwal_sesi).map((x) => [String(x?.tanggal || '').slice(0, 10), x]));
  return days.map((tanggal, i) => {
    const o = ov.get(tanggal) || {};
    return {
      ke: i + 1,
      tanggal,
      mulai: hhmm(o.mulai) || hhmm(row.waktu_mulai) || null,
      selesai: hhmm(o.selesai) || hhmm(row.waktu_selesai) || null,
      judul: String(o.judul || '').slice(0, 120),
    };
  });
}
const sesiPada = (row, tanggal) => jadwalSesi(row).find((x) => x.tanggal === tanggal) || null;

/**
 * Batas absensi kegiatan ONLINE: jam selesai kegiatan pada hari sesi presensi (WIB).
 * Lewat dari jam itu absensi otomatis tertutup (tidak ada lagi unggah bukti susulan).
 */
function onlineAttendanceDeadline(row) {
  // Kegiatan online: absensi diisi setelah kegiatan selesai & ditutup manual oleh penyelenggara
  if (row.mode === 'online') return null;
  const tanggal = attendanceSessionDate(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  if (!tanggal) return null;
  const sesi = sesiPada(row, tanggal);
  return { tanggal, batas: new Date(`${tanggal}T${sesi?.selesai || hhmm(row.waktu_selesai) || '23:59'}:00+07:00`) };
}

/** Absensi boleh dibuka mulai sekian menit sebelum jam mulai sesi (peserta datang lebih awal) */
const BUKA_ABSENSI_SEBELUM_MENIT = 30;

/**
 * Jendela absensi: Humas hanya dapat MEMBUKA absensi saat jadwal kegiatan sedang berlangsung,
 * yaitu pada hari pelaksanaan dari 30 menit sebelum jam mulai sampai jam selesai (WIB).
 * Hasil: { boleh, alasan, mulai, batas } — mulai/batas berupa Date untuk sesi terkait (atau null).
 */
function attendanceOpenWindow(row, now = new Date()) {
  const daftar = jadwalSesi(row);
  if (!daftar.length) return { boleh: false, alasan: 'Jadwal pelaksanaan kegiatan belum diatur.', mulai: null, batas: null };
  // Jam per sesi (multi-sesi dapat berbeda tiap hari)
  const sesi = (x) => ({
    mulai: new Date(new Date(`${x.tanggal}T${x.mulai || '00:00'}:00+07:00`).getTime() - BUKA_ABSENSI_SEBELUM_MENIT * 60000),
    batas: new Date(`${x.tanggal}T${x.selesai || '23:59'}:00+07:00`),
  });
  for (const x of daftar) {
    const d = x.tanggal;
    const { mulai, batas } = sesi(x);
    if (now < batas) {
      if (now >= mulai) return { boleh: true, alasan: null, mulai, batas };
      const jam = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(mulai);
      return { boleh: false, alasan: `Absensi baru dapat dibuka saat kegiatan berlangsung, mulai ${formatTanggal(d)} pukul ${jam} WIB.`, mulai, batas };
    }
  }
  return { boleh: false, alasan: 'Jadwal pelaksanaan kegiatan sudah lewat, sehingga absensi tidak dapat dibuka lagi.', mulai: null, batas: null };
}

/**
 * Status absensi ONLINE untuk peserta: terbuka selama Humas membuka absensi DAN jam selesai
 * kegiatan (hari ini) belum lewat. Hasil: { dibuka, tanggal, mulai, batas } — waktu dalam ISO.
 */
function onlineProofWindow(row) {
  const tutup = { dibuka: false, tanggal: null, mulai: null, batas: null, sesi: [] };
  if (!row || row.mode !== 'online' || ['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(row.status)) return tutup;
  // Absensi online dibuka setelah kegiatan dinyatakan selesai (oleh Humas/Mitra atau otomatis saat
  // jadwal lewat) dan tetap terbuka sampai ditutup manual oleh penyelenggara. Satu form per sesi.
  return { ...tutup, dibuka: row.status === 'selesai' && row.status_presensi === 'dibuka', sesi: workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list) };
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
  jadwalSesi,
  parseJadwalSesi,
  sesiPada,
  attendanceOpenWindow,
  BUKA_ABSENSI_SEBELUM_MENIT,
  onlineProofWindow,
  onlineAttendanceDeadline,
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
