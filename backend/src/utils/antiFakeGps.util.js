/**
 * Deteksi lokasi palsu (fake GPS / mock location) saat presensi offline.
 *
 * Penolakan KERAS (presensi ditolak, percobaan dicatat di audit log):
 *  - perangkat melaporkan lokasi tiruan (Android: Location.isMock / isFromMockProvider);
 *  - akurasi tidak masuk akal (≤ 0 m) — perangkat GPS sungguhan tidak pernah melaporkannya;
 *  - lokasi usang: titik diambil > 5 menit sebelum dikirim (rekaman/replay koordinat);
 *  - perpindahan mustahil: dibanding presensi terakhir peserta, kecepatan > 250 km/jam
 *    untuk jarak > 2 km ("teleport" khas aplikasi pemalsu lokasi).
 *
 * Tanda LUNAK (presensi diterima, ditandai agar panitia dapat memeriksa):
 *  - akurasi tidak dikirim (aplikasi/browser lama);
 *  - koordinat persis sama (7 desimal) dengan peserta lain pada sesi yang sama;
 *  - koordinat "bulat" (≤ 4 desimal) — ciri titik yang diketik manual di aplikasi pemalsu.
 *
 * Browser web tidak dapat mendeteksi mock location secara langsung; web mengandalkan
 * pemeriksaan sisi server di atas.
 */
const { distanceMeters } = require('./format.util');

const BATAS_USANG_MS = 5 * 60 * 1000;
const KECEPATAN_MAKS_KMJ = 250;
const JARAK_MIN_TELEPORT_M = 2000;

const angka = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
const desimal = (n) => {
  const s = String(n);
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};

/** Ambil data lokasi dari body permintaan check-in */
function bacaLokasi(body = {}) {
  return {
    lat: angka(body.latitude),
    lng: angka(body.longitude),
    akurasi: angka(body.accuracy),
    mock: body.mock === true || body.mock === 'true' || body.mock === 1,
    posisiAt: angka(body.posisiAt),
    dikirimAt: angka(body.dikirimAt),
    sumber: ['android', 'ios', 'web'].includes(body.sumber) ? body.sumber : null,
  };
}

/**
 * @param lokasi  hasil bacaLokasi()
 * @param ctx     { terakhir: { latitude, longitude, submitted_at } | null, identikLain: boolean, sekarang: Date }
 * @returns { tolak: { alasan, pesan } | null, curiga: string[] }
 */
function periksaLokasi(lokasi, ctx = {}) {
  const curiga = [];
  const tolak = (alasan, pesan) => ({ tolak: { alasan, pesan }, curiga });
  const PESAN_PALSU = 'Terdeteksi lokasi palsu (fake GPS) di perangkat Anda. Matikan aplikasi pemalsu lokasi dan opsi "Aplikasi lokasi palsu" di Opsi Pengembang, lalu coba lagi di lokasi kegiatan.';

  if (lokasi.mock) return tolak('mock-location', PESAN_PALSU);
  if (lokasi.akurasi !== null && Number.isFinite(lokasi.akurasi) && lokasi.akurasi <= 0) {
    return tolak('akurasi-tidak-wajar', PESAN_PALSU);
  }
  if (lokasi.posisiAt && lokasi.dikirimAt && Number.isFinite(lokasi.posisiAt) && Number.isFinite(lokasi.dikirimAt)) {
    const umur = lokasi.dikirimAt - lokasi.posisiAt;
    if (umur > BATAS_USANG_MS) {
      return tolak('lokasi-usang', 'Lokasi yang dikirim sudah usang. Periksa ulang lokasi Anda lalu kirim presensi lagi.');
    }
  }
  const t = ctx.terakhir;
  if (t && t.latitude !== null && t.longitude !== null && t.submitted_at && Number.isFinite(lokasi.lat) && Number.isFinite(lokasi.lng)) {
    const jarak = distanceMeters(lokasi.lat, lokasi.lng, Number(t.latitude), Number(t.longitude));
    const detik = Math.max(1, ((ctx.sekarang || new Date()) - new Date(t.submitted_at)) / 1000);
    const kmj = (jarak / 1000) / (detik / 3600);
    if (jarak > JARAK_MIN_TELEPORT_M && kmj > KECEPATAN_MAKS_KMJ) {
      return tolak('perpindahan-mustahil', `Perpindahan lokasi Anda tidak wajar (${(jarak / 1000).toFixed(1)} km dalam ${Math.round(detik / 60)} menit sejak presensi terakhir). Matikan aplikasi pemalsu lokasi lalu coba lagi.`);
    }
  }

  if (lokasi.akurasi === null) curiga.push('akurasi tidak dikirim');
  if (ctx.identikLain) curiga.push('koordinat identik dengan peserta lain');
  if (Number.isFinite(lokasi.lat) && Number.isFinite(lokasi.lng) && desimal(lokasi.lat) <= 4 && desimal(lokasi.lng) <= 4) {
    curiga.push('koordinat bulat (kemungkinan diketik manual)');
  }
  return { tolak: null, curiga };
}

module.exports = { bacaLokasi, periksaLokasi, BATAS_USANG_MS, KECEPATAN_MAKS_KMJ };
