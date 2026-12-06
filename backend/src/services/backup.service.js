/**
 * Backup database otomatis (mysqldump → .sql.gz) dengan retensi.
 *
 * Konfigurasi (.env):
 *   BACKUP_ENABLED=true          aktifkan backup terjadwal (default: true)
 *   BACKUP_JAM=02:00             jam backup harian (WIB)
 *   BACKUP_DIR=./backups         folder tujuan (relatif ke folder backend)
 *   BACKUP_RETENSI_HARI=14       hapus backup lebih lama dari N hari (minimal 3 berkas terbaru tetap disimpan)
 *   MYSQLDUMP_PATH=mysqldump     lokasi mysqldump bila tidak ada di PATH
 *
 * Kata sandi database dikirim lewat variabel lingkungan MYSQL_PWD (tidak tampil di daftar proses).
 * Manual: `npm run backup` (lihat database/tools/backup.js).
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');
const logger = require('../utils/logger.util');

const ROOT = path.resolve(__dirname, '../..');
const MIN_SIMPAN = 3;

const konfigurasi = () => ({
  aktif: process.env.BACKUP_ENABLED !== 'false',
  jam: /^\d{2}:\d{2}$/.test(process.env.BACKUP_JAM || '') ? process.env.BACKUP_JAM : '02:00',
  dir: path.resolve(ROOT, process.env.BACKUP_DIR || 'backups'),
  retensiHari: Math.max(1, Number(process.env.BACKUP_RETENSI_HARI) || 14),
  mysqldump: process.env.MYSQLDUMP_PATH || 'mysqldump',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: String(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    name: process.env.DB_NAME || 'sim_workshop_unand',
  },
});

/** Waktu WIB sebagai 'YYYYMMDD-HHmm' */
const capWaktu = (d = new Date()) => new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');

/** Daftar berkas backup (terbaru dulu) */
function daftarBackup(dir = konfigurasi().dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /\.sql\.gz$/.test(f))
    .map((f) => { const st = fs.statSync(path.join(dir, f)); return { nama: f, ukuran: st.size, dibuat: st.mtime }; })
    .sort((a, b) => b.dibuat - a.dibuat);
}

/**
 * Jalankan mysqldump → gzip. Ditulis ke berkas .part lalu di-rename agar backup
 * yang gagal di tengah jalan tidak pernah terlihat sebagai backup utuh.
 * @returns {{ berkas, ukuran, durasiMs }}
 */
function jalankanBackup({ alasan = 'terjadwal' } = {}) {
  const cfg = konfigurasi();
  fs.mkdirSync(cfg.dir, { recursive: true });
  const nama = `${cfg.db.name}_${capWaktu()}.sql.gz`;
  const tujuan = path.join(cfg.dir, nama);
  const sementara = `${tujuan}.part`;
  const mulai = Date.now();
  const args = [
    `--host=${cfg.db.host}`, `--port=${cfg.db.port}`, `--user=${cfg.db.user}`,
    '--single-transaction', '--quick', '--routines', '--triggers', '--events',
    '--default-character-set=utf8mb4', '--hex-blob', '--no-tablespaces', cfg.db.name,
  ];
  return new Promise((resolve, reject) => {
    const proses = spawn(cfg.mysqldump, args, { env: { ...process.env, MYSQL_PWD: cfg.db.password }, windowsHide: true });
    const out = fs.createWriteStream(sementara);
    let galat = '';
    proses.stderr.on('data', (d) => { galat += d.toString(); });
    proses.on('error', (err) => {
      out.destroy();
      fs.rmSync(sementara, { force: true });
      reject(new Error(err.code === 'ENOENT' ? `mysqldump tidak ditemukan (${cfg.mysqldump}). Atur MYSQLDUMP_PATH di .env.` : err.message));
    });
    proses.stdout.pipe(zlib.createGzip({ level: 6 })).pipe(out);
    let kode = null;
    let selesaiTulis = false;
    const akhiri = () => {
      if (kode === null || !selesaiTulis) return;
      if (kode !== 0) {
        fs.rmSync(sementara, { force: true });
        return reject(new Error(`mysqldump gagal (kode ${kode}): ${galat.replace(/\s+/g, ' ').trim().slice(0, 300)}`));
      }
      fs.renameSync(sementara, tujuan);
      const ukuran = fs.statSync(tujuan).size;
      logger.info(`[Backup] ${nama} (${(ukuran / 1024).toFixed(0)} KB, ${alasan}) selesai dalam ${Date.now() - mulai} ms`);
      resolve({ berkas: tujuan, nama, ukuran, durasiMs: Date.now() - mulai });
    };
    proses.on('close', (c) => { kode = c; akhiri(); });
    out.on('finish', () => { selesaiTulis = true; akhiri(); });
  });
}

/** Hapus backup yang melewati masa retensi (selalu menyisakan MIN_SIMPAN berkas terbaru) */
function bersihkanLama(now = new Date()) {
  const cfg = konfigurasi();
  const batas = now.getTime() - cfg.retensiHari * 86400000;
  const dihapus = [];
  daftarBackup(cfg.dir).forEach((f, i) => {
    if (i >= MIN_SIMPAN && f.dibuat.getTime() < batas) {
      fs.rmSync(path.join(cfg.dir, f.nama), { force: true });
      dihapus.push(f.nama);
    }
  });
  if (dihapus.length) logger.info(`[Backup] ${dihapus.length} backup lama dihapus (retensi ${cfg.retensiHari} hari)`);
  return dihapus;
}

/**
 * Dipanggil scheduler berkala: backup sekali per hari setelah BACKUP_JAM (WIB).
 * Bila server mati pada jam itu, backup dibuat saat pengecekan berikutnya pada hari yang sama.
 */
async function backupTerjadwal(now = new Date()) {
  const cfg = konfigurasi();
  if (!cfg.aktif) return null;
  const wib = new Date(now.getTime() + 7 * 3600000).toISOString();
  const hariIni = wib.slice(0, 10).replace(/-/g, '');
  if (wib.slice(11, 16) < cfg.jam) return null;
  if (daftarBackup(cfg.dir).some((f) => f.nama.includes(`_${hariIni}-`))) return null;
  const hasil = await jalankanBackup({ alasan: 'terjadwal' });
  bersihkanLama(now);
  return hasil;
}

module.exports = { jalankanBackup, bersihkanLama, backupTerjadwal, daftarBackup, konfigurasi };
