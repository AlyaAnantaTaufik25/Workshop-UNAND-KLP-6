const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function toISODate(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.slice(0, 10);
  const d = new Date(value);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTanggal(value, short = false) {
  const iso = toISODate(value);
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${(short ? BULAN_PENDEK : BULAN)[m - 1]} ${y}`;
}

function formatRentang(mulai, selesai) {
  const a = toISODate(mulai);
  const b = toISODate(selesai);
  if (!b || a === b) return formatTanggal(a);
  return `${formatTanggal(a)} – ${formatTanggal(b)}`;
}

function hhmm(time) {
  return time ? String(time).slice(0, 5) : null;
}

function formatWaktuPresensi(value) {
  if (!value) return null;
  const d = new Date(value);
  return `${formatTanggal(d, true)} - ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')} WIB`;
}

function formatTanggalJam(value, suffix = '') {
  if (!value) return null;
  const d = new Date(value);
  return `${formatTanggal(d)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}${suffix}`;
}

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

function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function attendanceSessionDate(start, end, tanggalList = null) {
  const today = toISODate(new Date());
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

function onlineAttendanceDeadline(row) {
  if (row.mode === 'online') return null;
  const tanggal = attendanceSessionDate(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list);
  if (!tanggal) return null;
  const sesi = sesiPada(row, tanggal);
  return { tanggal, batas: new Date(`${tanggal}T${sesi?.selesai || hhmm(row.waktu_selesai) || '23:59'}:00+07:00`) };
}

const BUKA_ABSENSI_SEBELUM_MENIT = 30;

function attendanceOpenWindow(row, now = new Date()) {
  const daftar = jadwalSesi(row);
  if (!daftar.length) return { boleh: false, alasan: 'Jadwal pelaksanaan kegiatan belum diatur.', mulai: null, batas: null };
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

function onlineProofWindow(row) {
  const tutup = { dibuka: false, tanggal: null, mulai: null, batas: null, sesi: [] };
  if (!row || row.mode !== 'online' || ['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(row.status)) return tutup;
  return { ...tutup, dibuka: row.status === 'selesai' && row.status_presensi === 'dibuka', sesi: workshopDays(row.tanggal_mulai, row.tanggal_selesai, row.tanggal_list) };
}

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
