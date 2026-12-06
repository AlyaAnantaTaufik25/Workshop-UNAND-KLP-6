/** Backup database: retensi berkas & jadwal harian (tanpa menjalankan mysqldump) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-uji-'));
before(() => { process.env.BACKUP_DIR = dir; process.env.BACKUP_RETENSI_HARI = '7'; process.env.BACKUP_JAM = '02:00'; });
after(() => { fs.rmSync(dir, { recursive: true, force: true }); delete process.env.BACKUP_DIR; });

const buat = (nama, hariLalu) => {
  const f = path.join(dir, nama);
  fs.writeFileSync(f, 'x');
  const t = new Date(Date.now() - hariLalu * 86400000);
  fs.utimesSync(f, t, t);
};

test('retensi: hapus backup > N hari, tetap simpan minimal 3 terbaru, abaikan berkas lain', () => {
  const backup = require('../src/services/backup.service');
  buat('db_20260101-0200.sql.gz', 30);
  buat('db_20260102-0200.sql.gz', 20);
  buat('db_20260110-0200.sql.gz', 10);
  buat('db_20260115-0200.sql.gz', 2);
  buat('catatan.txt', 40);
  const dihapus = backup.bersihkanLama();
  assert.deepEqual(dihapus.sort(), ['db_20260101-0200.sql.gz']);
  assert.deepEqual(backup.daftarBackup().map((f) => f.nama), ['db_20260115-0200.sql.gz', 'db_20260110-0200.sql.gz', 'db_20260102-0200.sql.gz']);
  assert.ok(fs.existsSync(path.join(dir, 'catatan.txt')));
});

test('jadwal: belum jam backup → tidak jalan; sudah ada backup hari ini → tidak dobel; nonaktif → tidak jalan', async () => {
  const backup = require('../src/services/backup.service');
  // 01:30 WIB = 18:30 UTC hari sebelumnya
  assert.equal(await backup.backupTerjadwal(new Date('2026-03-09T18:30:00Z')), null);
  buat('sim_20260310-0205.sql.gz', 0);
  assert.equal(await backup.backupTerjadwal(new Date('2026-03-10T03:00:00Z')), null, 'sudah ada backup tanggal 10');
  process.env.BACKUP_ENABLED = 'false';
  assert.equal(await backup.backupTerjadwal(new Date('2026-03-11T03:00:00Z')), null);
  delete process.env.BACKUP_ENABLED;
});
