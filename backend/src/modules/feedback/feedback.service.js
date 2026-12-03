/**
 * Ulasan kegiatan (peserta) & pengumuman panitia ke peserta (Humas / Mitra pemilik kegiatan).
 *
 * - Ulasan bersifat opsional: TIDAK menjadi syarat mengunduh sertifikat.
 * - Hanya peserta yang hadir (minimal satu presensi sah) dan kegiatannya sudah selesai yang bisa mengulas.
 * - Pengumuman dikirim sebagai notifikasi (lonceng + real-time), tanpa email.
 */
const { pool } = require('../../config/database');
const workshopsService = require('../workshops/workshops.service');
const { notify } = require('../../services/notifier.service');
const { audit } = require('../../services/audit.service');
const { badRequest, forbidden, unprocessable } = require('../../utils/http.util');
const { toISODate } = require('../../utils/format.util');

const todayWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const round1 = (n) => (n == null ? null : Math.round(Number(n) * 10) / 10);

/** Kegiatan sudah berakhir (status selesai atau tanggal terakhir sudah lewat/hari ini) */
const sudahBerakhir = (w) => w.status === 'selesai' || (!['dibatalkan', 'draft', 'diajukan', 'ditolak'].includes(w.status) && toISODate(w.tanggal_selesai) <= todayWIB());

function serializeReview(r) {
  return {
    id: r.id,
    workshopId: r.slug,
    rating: r.rating,
    ratingPemateri: r.rating_pemateri,
    komentar: r.komentar || '',
    nama: r.nama || undefined,
    diperbarui: r.updated_at,
  };
}

class FeedbackService {
  /** Kegiatan yang boleh diulas peserta: terdaftar/selesai, ada presensi sah, kegiatan sudah berakhir */
  async eligibleRows(userId) {
    const [rows] = await pool.query(
      `SELECT w.id, w.slug, w.status, w.tanggal_selesai
         FROM registrations r
         JOIN workshops w ON w.id = r.workshop_id
        WHERE r.user_id = ? AND r.status IN ('terdaftar', 'selesai')
          AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir')`,
      [userId]
    );
    return rows.filter(sudahBerakhir);
  }

  /** Ulasan milik peserta + daftar kegiatan yang dapat diulas */
  async my(user) {
    const [reviews] = await pool.query(
      `SELECT rv.*, w.slug FROM workshop_reviews rv JOIN workshops w ON w.id = rv.workshop_id WHERE rv.user_id = ? ORDER BY rv.updated_at DESC`,
      [user.id]
    );
    const eligible = (await this.eligibleRows(user.id)).map((w) => w.slug);
    return { reviews: reviews.map(serializeReview), eligible };
  }

  /** Simpan / perbarui ulasan peserta */
  async upsert(idOrSlug, body, user) {
    const w = await workshopsService.getRow(idOrSlug, user);
    const rating = Number(body?.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw badRequest('Beri penilaian bintang 1 sampai 5');
    let ratingPemateri = body?.ratingPemateri;
    if (ratingPemateri === '' || ratingPemateri == null) ratingPemateri = null;
    else {
      ratingPemateri = Number(ratingPemateri);
      if (!Number.isInteger(ratingPemateri) || ratingPemateri < 1 || ratingPemateri > 5) throw badRequest('Penilaian pemateri harus 1 sampai 5');
    }
    const komentar = String(body?.komentar || '').trim().slice(0, 1000) || null;

    const boleh = (await this.eligibleRows(user.id)).some((r) => r.id === w.id);
    if (!boleh) {
      throw unprocessable(sudahBerakhir(w)
        ? 'Ulasan hanya untuk peserta yang hadir pada kegiatan ini'
        : 'Ulasan dapat diberikan setelah kegiatan selesai');
    }
    await pool.query(
      `INSERT INTO workshop_reviews (workshop_id, user_id, rating, rating_pemateri, komentar) VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE rating = VALUES(rating), rating_pemateri = VALUES(rating_pemateri), komentar = VALUES(komentar)`,
      [w.id, user.id, rating, ratingPemateri, komentar]
    );
    const [[row]] = await pool.query(
      'SELECT rv.*, w.slug FROM workshop_reviews rv JOIN workshops w ON w.id = rv.workshop_id WHERE rv.workshop_id = ? AND rv.user_id = ?',
      [w.id, user.id]
    );
    return serializeReview(row);
  }

  /** Ringkasan & daftar ulasan satu kegiatan (panitia) */
  async forWorkshop(idOrSlug, user) {
    const w = await workshopsService.getRow(idOrSlug, user);
    const [rows] = await pool.query(
      `SELECT rv.*, w.slug, u.nama FROM workshop_reviews rv
         JOIN workshops w ON w.id = rv.workshop_id JOIN users u ON u.id = rv.user_id
        WHERE rv.workshop_id = ? ORDER BY rv.updated_at DESC`,
      [w.id]
    );
    const [[hadir]] = await pool.query(
      `SELECT COUNT(DISTINCT r.id) AS n FROM registrations r
        WHERE r.workshop_id = ? AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir')`,
      [w.id]
    );
    const distribusi = [5, 4, 3, 2, 1].map((b) => ({ bintang: b, jumlah: rows.filter((r) => r.rating === b).length }));
    const avg = (key) => {
      const vals = rows.map((r) => r[key]).filter((v) => v != null);
      return vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    };
    return {
      ringkasan: {
        jumlahUlasan: rows.length,
        jumlahHadir: hadir.n,
        tingkatRespons: hadir.n ? Math.round((rows.length / hadir.n) * 100) : 0,
        rataRata: avg('rating'),
        rataRataPemateri: avg('rating_pemateri'),
        pemateri: w.pemateri || '',
        distribusi,
      },
      items: rows.map(serializeReview),
    };
  }

  /** Riwayat pengumuman satu kegiatan */
  async announcements(idOrSlug, user) {
    const w = await workshopsService.getRow(idOrSlug, user);
    const [rows] = await pool.query(
      `SELECT a.*, u.nama AS pengirim FROM workshop_announcements a LEFT JOIN users u ON u.id = a.created_by
        WHERE a.workshop_id = ? ORDER BY a.created_at DESC LIMIT 50`,
      [w.id]
    );
    return rows.map((a) => ({
      id: a.id, judul: a.judul, pesan: a.pesan, target: a.target,
      jumlahPenerima: a.jumlah_penerima, pengirim: a.pengirim || '-', dikirim: a.created_at,
    }));
  }

  /** Kirim pengumuman ke peserta kegiatan sebagai notifikasi */
  async announce(idOrSlug, body, user) {
    if (!['humas', 'mitra'].includes(user.role)) throw forbidden();
    const w = await workshopsService.getRow(idOrSlug, user);
    const judul = String(body?.judul || '').trim();
    const pesan = String(body?.pesan || '').trim();
    const target = body?.target === 'semua' ? 'semua' : 'terdaftar';
    if (judul.length < 3) throw badRequest('Judul pengumuman minimal 3 karakter');
    if (judul.length > 150) throw badRequest('Judul pengumuman maksimal 150 karakter');
    if (pesan.length < 5) throw badRequest('Isi pengumuman minimal 5 karakter');
    if (pesan.length > 500) throw badRequest('Isi pengumuman maksimal 500 karakter');

    const statuses = target === 'semua' ? ['terdaftar', 'selesai', 'waiting'] : ['terdaftar', 'selesai'];
    const [penerima] = await pool.query(
      `SELECT DISTINCT r.user_id FROM registrations r JOIN users u ON u.id = r.user_id
        WHERE r.workshop_id = ? AND r.status IN (?) AND u.status = 'Aktif'`,
      [w.id, statuses]
    );
    if (!penerima.length) throw unprocessable('Belum ada peserta yang dapat menerima pengumuman ini');

    for (const p of penerima) {
      await notify({ userId: p.user_id }, { judul: `Pengumuman: ${judul}`, deskripsi: `${w.nama} — ${pesan}`, link: `/peserta/workshop/${w.slug}` }, { email: false });
    }
    const [res] = await pool.query('INSERT INTO workshop_announcements SET ?', [{
      workshop_id: w.id, judul, pesan, target, jumlah_penerima: penerima.length, created_by: user.id,
    }]);
    await audit({ action: 'workshop.announce', entity: 'workshop', entityId: w.id, description: `Pengumuman "${judul}" dikirim ke ${penerima.length} peserta ${w.nama}` });
    return { id: res.insertId, jumlahPenerima: penerima.length };
  }
}

module.exports = new FeedbackService();
