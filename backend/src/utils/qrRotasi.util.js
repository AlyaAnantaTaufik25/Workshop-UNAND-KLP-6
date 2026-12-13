const crypto = require('crypto');
const config = require('../config/app.config');

const ROTASI_DETIK = 30;
const TOLERANSI_SLOT = 4;

const slotSekarang = (now = Date.now()) => Math.floor(now / (ROTASI_DETIK * 1000));

function kodePada(workshopId, benih, slot) {
  return crypto.createHmac('sha256', String(config.jwt.secret))
    .update(`presensi:${workshopId}:${benih}:${slot}`)
    .digest('hex').slice(0, 6).toUpperCase();
}

function kodeAktif(workshopId, benih, now = Date.now()) {
  const slot = slotSekarang(now);
  return {
    token: kodePada(workshopId, benih, slot),
    gantiPada: new Date((slot + 1) * ROTASI_DETIK * 1000).toISOString(),
    intervalDetik: ROTASI_DETIK,
  };
}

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
