/**
 * Backup database manual: `npm run backup` → backups/<db>_YYYYMMDD-HHmm.sql.gz
 * Pulihkan: gunzip -c backups/<berkas>.sql.gz | mysql -u root <nama_db>
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const { jalankanBackup, bersihkanLama, daftarBackup, konfigurasi } = require('../src/services/backup.service');

(async () => {
  try {
    const hasil = await jalankanBackup({ alasan: 'manual' });
    bersihkanLama();
    console.log(`Backup tersimpan: ${hasil.berkas} (${(hasil.ukuran / 1024).toFixed(0)} KB)`);
    console.log(`Total backup di ${konfigurasi().dir}: ${daftarBackup().length}`);
  } catch (err) {
    console.error(`Backup gagal: ${err.message}`);
    process.exitCode = 1;
  }
})();
