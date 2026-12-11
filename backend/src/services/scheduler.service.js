/**
 * Tugas latar belakang sederhana (tanpa dependensi cron):
 *  - kirim antrean email setiap menit,
 *  - pengingat H-1 kegiatan untuk peserta terdaftar (sekali per pendaftaran),
 *  - status kegiatan mengikuti jadwal: berlangsung saat jam mulai, selesai saat jam selesai lewat,
 *  - pengingat harian link pertemuan (H-7 s.d. H-1) untuk kegiatan online yang belum punya link.
 * Dimatikan dengan SCHEDULER_ENABLED=false (mis. saat pengujian).
 */
const { pool } = require('../config/database');
const mailer = require('./mailer.service');
const { notify } = require('./notifier.service');
const logger = require('../utils/logger.util');

const timers = [];

/** Peserta terdaftar pada kegiatan yang dimulai BESOK dan belum diingatkan */
async function sendReminders() {
  const [rows] = await pool.query(
    `SELECT r.id AS registration_id, r.user_id, w.nama, w.slug, w.tanggal_mulai, w.waktu_mulai, w.mode, w.meeting_url,
            COALESCE(w.tempat, CONCAT_WS(' · ', l.gedung, l.ruangan)) AS tempat
     FROM registrations r
     JOIN workshops w ON w.id = r.workshop_id
     LEFT JOIN locations l ON l.id = w.location_id
     WHERE r.status = 'terdaftar' AND r.reminder_sent_at IS NULL
       AND w.status NOT IN ('dibatalkan', 'draft', 'diajukan', 'ditolak')
       AND w.tanggal_mulai = CURDATE() + INTERVAL 1 DAY
     LIMIT 500`
  );
  for (const r of rows) {
    const jam = r.waktu_mulai ? ` pukul ${String(r.waktu_mulai).slice(0, 5)} WIB` : '';
    const tempat = r.mode === 'online'
      ? (r.meeting_url ? 'secara online — link pertemuan sudah bisa dibuka di halaman Workshop Saya' : 'secara online (link pertemuan menyusul di halaman Workshop Saya)')
      : `di ${r.tempat || 'lokasi kegiatan'}`;
    await notify({ userId: r.user_id }, {
      judul: `Pengingat: ${r.nama} besok`,
      deskripsi: `Kegiatan dimulai besok${jam} ${tempat}. Jangan lupa isi presensi saat kegiatan berlangsung.`,
      link: `/peserta/workshop/${r.slug}`,
    });
    await pool.query('UPDATE registrations SET reminder_sent_at = NOW() WHERE id = ?', [r.registration_id]);
  }
  if (rows.length) logger.info(`[Scheduler] ${rows.length} pengingat H-1 dikirim`);
  return rows.length;
}

/** Tanggal hari ini menurut WIB (YYYY-MM-DD) */
const hariIniWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

/**
 * Kegiatan ONLINE yang belum punya link pertemuan, dimulai 1–7 hari lagi (sesi pertama).
 * Diingatkan sekali per hari sampai link diisi:
 *  - kegiatan bermitra → seluruh mitra penyelenggara setiap hari (H-7 … H-1); mulai H-3 juga Humas
 *  - kegiatan UNAND    → Humas setiap hari (H-7 … H-1)
 * Peserta mulai menerima link pada H-1, jadi link sudah harus ada sebelum itu.
 */
async function sendMeetingLinkReminders() {
  const today = hariIniWIB();
  const [rows] = await pool.query(
    `SELECT w.id, w.nama, w.partner_id, w.partner2_id, w.tanggal_mulai,
            DATEDIFF(w.tanggal_mulai, ?) AS sisa_hari
     FROM workshops w
     WHERE w.mode = 'online' AND (w.meeting_url IS NULL OR TRIM(w.meeting_url) = '')
       AND w.status IN ('draft', 'diajukan', 'publik', 'berlangsung')
       AND DATEDIFF(w.tanggal_mulai, ?) BETWEEN 1 AND 7
       AND NOT EXISTS (SELECT 1 FROM meeting_link_reminders m WHERE m.workshop_id = w.id AND m.tanggal = ?)
     LIMIT 200`,
    [today, today, today]
  );
  for (const w of rows) {
    // Catat dulu: bila dua server berjalan bersamaan, hanya satu yang mengirim
    const [ins] = await pool.query('INSERT IGNORE INTO meeting_link_reminders (workshop_id, tanggal, sisa_hari) VALUES (?, ?, ?)', [w.id, today, w.sisa_hari]);
    if (!ins.affectedRows) continue;
    const sisa = Number(w.sisa_hari);
    const kapan = sisa === 1 ? 'BESOK (H-1)' : `${sisa} hari lagi (H-${sisa})`;
    const deskripsi = sisa === 1
      ? `${w.nama} dimulai besok dan link Zoom/Meet belum diisi. Peserta mulai menerima link hari ini — segera isi linknya.`
      : `${w.nama} dimulai ${kapan}. Isi link Zoom/Meet sebelum H-1 agar peserta menerimanya tepat waktu.`;
    const judul = sisa <= 3 ? `Segera isi link pertemuan (${sisa === 1 ? 'H-1' : `H-${sisa}`})` : 'Link pertemuan belum diisi';
    const mitra = [w.partner_id, w.partner2_id].filter(Boolean);
    for (const pid of mitra) {
      await notify({ roleCode: 'mitra', partnerId: pid }, { judul, deskripsi, link: `/mitra/kegiatan-kerja-sama/${w.id}` });
    }
    // Humas: mulai H-3 untuk kegiatan bermitra (ikut mengingatkan); setiap hari untuk kegiatan UNAND (pengelolanya)
    if (!mitra.length || sisa <= 3) {
      await notify({ roleCode: 'humas' }, {
        judul,
        deskripsi: mitra.length ? `${deskripsi} Bantu ingatkan mitra penyelenggara.` : deskripsi,
        link: `/humas/kelola-kegiatan/${w.id}`,
      });
    }
  }
  if (rows.length) logger.info(`[Scheduler] ${rows.length} pengingat link pertemuan dikirim`);
  return rows.length;
}

function every(ms, name, fn) {
  const run = async () => {
    try { await fn(); } catch (err) { logger.warn(`[Scheduler] ${name} gagal: ${err.message}`); }
    // Tugas terjadwal dapat mengubah status kegiatan → cache katalog dibuang
    require('../utils/microCache.util').bersihkan();
  };
  setTimeout(run, 5000);
  timers.push(setInterval(run, ms));
}

function start() {
  if (process.env.SCHEDULER_ENABLED === 'false') return;
  every(60 * 1000, 'kirim email', () => mailer.flush());
  every(10 * 60 * 1000, 'pengingat H-1', sendReminders);
  // Link Zoom/Meet belum diisi → pengingat harian H-7 s.d. H-1 (sekali per hari per kegiatan)
  every(30 * 60 * 1000, 'pengingat link pertemuan', sendMeetingLinkReminders);
  // Status mengikuti jadwal: jam mulai → berlangsung, jam selesai lewat → selesai (dicek tiap menit & saat server mulai)
  every(60 * 1000, 'status kegiatan otomatis', () => require('../modules/workshops/workshops.service').autoCompleteFinished());
  // Status pendaftaran mengikuti periode pendaftaran (belum dibuka → dibuka → segera ditutup → ditutup)
  every(60 * 1000, 'status pendaftaran otomatis', () => require('../modules/workshops/workshops.service').syncRegistrationStatus());
  // Absensi (online & offline) otomatis ditutup tepat pada jam selesai kegiatan
  every(60 * 1000, 'tutup absensi', () => require('../modules/workshops/workshops.service').closeExpiredAttendance());
  // Kegiatan yang sudah selesai → permintaan tanda tangan sertifikat otomatis
  every(10 * 60 * 1000, 'permintaan TTE otomatis', () => require('../modules/certificates/certificates.service').ensureSubmissionsForFinished());
  // Backup database harian (mysqldump) setelah BACKUP_JAM WIB + hapus backup lewat masa retensi
  every(10 * 60 * 1000, 'backup database', () => require('./backup.service').backupTerjadwal());
  logger.info('[Scheduler] Aktif: antrean email (1 mnt), pengingat H-1 (10 mnt)');
}

function stop() { timers.splice(0).forEach(clearInterval); }

module.exports = { start, stop, sendReminders, sendMeetingLinkReminders };
