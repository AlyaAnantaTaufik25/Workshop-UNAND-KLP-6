/**
 * QR presensi DINAMIS: kode berganti setiap ROTASI_DETIK detik sehingga foto / tangkapan layar QR
 * tidak bisa dipakai ulang dari tempat lain.
 *
 * Saat absensi dibuka dibuat satu "sesi" (baris attendance_tokens, kolom token = benih acak).
 * Kode yang ditampilkan = HMAC(rahasia server, kegiatan + benih + nomor slot waktu), 6 karakter.
 * Kode diterima selama slot berjalan + TOLERANSI_SLOT slot sebelumnya (jeda memindai / mengetik).
 */
const crypto = require('crypto');
const config = require('../config/app.config');

const ROTASI_DETIK = 30;
const TOLERANSI_SLOT = 4; // ±2 menit untuk peserta yang memindai / mengetik kode dari layar Zoom

const slotSekarang = (now = Date.now()) => Math.floor(now / (ROTASI_DETIK * 1000));

function kodePada(workshopId, benih, slot) {
  return crypto.createHmac('sha256', String(config.jwt.secret))
    .update(`presensi:${workshopId}:${benih}:${slot}`)
    .digest('hex').slice(0, 6).toUpperCase();
}

/** Kode yang sedang berlaku + kapan berganti */
function kodeAktif(workshopId, benih, now = Date.now()) {
  const slot = slotSekarang(now);
  return {
    token: kodePada(workshopId, benih, slot),
    gantiPada: new Date((slot + 1) * ROTASI_DETIK * 1000).toISOString(),
    intervalDetik: ROTASI_DETIK,
  };
}

/** Kode masih berlaku untuk salah satu sesi aktif? */
function kodeCocok(workshopId, benihList, kode, now = Date.now()) {
  const k = String(kode || '').trim().toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(k)) return false;
  const slot = slotSekarang(now);
  return benihList.some((benih) => {
    for (let i = 0; i <= TOLERANSI_SLOT; i++) if (kodePada(workshopId, benih, slot - i) === k) return true;
    return false;
  });
}

module.exports = { ROTASI_DETIK, TOLERANSI_SLOT, kodeAktif, kodeCocok };
