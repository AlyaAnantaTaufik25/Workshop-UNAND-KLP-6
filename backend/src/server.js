// Monitoring error (Sentry) harus diinisialisasi sebelum modul lain dimuat
require('./config/sentry');
const app = require('./app');
const config = require('./config/app.config');
const { testConnection, pool } = require('./config/database');
const scheduler = require('./services/scheduler.service');

const PORT = config.app.port;

/**
 * Memulai HTTP server Express
 */
async function startServer() {
  console.log('========================================================');
  console.log('   SISTEM INFORMASI MANAJEMEN WORKSHOP UNIVERSITAS ANDALAS');
  console.log('   Backend REST API Service');
  console.log('========================================================');

  // Menguji koneksi database saat startup
  await testConnection();

  // Migrasi yang belum dijalankan diterapkan otomatis (AUTO_MIGRATE=false untuk mematikan),
  // jadi database hasil impor / server yang baru di-update langsung memakai skema terbaru
  if (process.env.AUTO_MIGRATE !== 'false') {
    try {
      const pending = await require('../database/migrate')({ quiet: true });
      if (pending.length) console.log(`[Migrate] ${pending.length} migrasi baru diterapkan otomatis: ${pending.join(', ')}`);
    } catch (err) {
      console.error('[Migrate] Gagal menerapkan migrasi otomatis:', err.message);
    }
  }

  const server = app.listen(PORT, () => {
    scheduler.start();
    console.log(`[Server] Berjalan di port : http://localhost:${PORT}`);
    console.log(`[Health] Cek kesehatan API : http://localhost:${PORT}${config.app.apiPrefix}/health`);
    console.log(`[Env]    Environment     : ${config.app.env}`);
    console.log(app.serveFrontend
      ? `[Web]    Aplikasi web    : http://localhost:${PORT} (frontend/dist disajikan server ini)`
      : '[Web]    frontend/dist belum ada — jalankan "npm run build" di folder utama untuk satu server');
    console.log('--------------------------------------------------------');
  });

  // Graceful shutdown handling
  const handleShutdown = async (signal) => {
    console.log(`\n[Server] Menerima sinyal ${signal}. Menutup server dengan aman...`);
    server.close(async () => {
      console.log('[Server] HTTP server ditutup.');
      try {
        await pool.end();
        console.log('[Database] Koneksi pool MySQL ditutup.');
      } catch (err) {
        console.error('[Database Error] Gagal menutup pool MySQL:', err.message);
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
  process.on('SIGINT', () => handleShutdown('SIGINT'));
}

startServer();

