/**
 * Keluhan pengguna ke Humas UNAND (mis. data peserta keliru, sertifikat, presensi).
 * - Pengguna mengirim keluhan → seluruh akun Humas mendapat notifikasi.
 * - Humas menanggapi / mengubah status → pelapor mendapat notifikasi.
 */
const { pool } = require('../../config/database');
const { notify } = require('../../services/notifier.service');
const { audit } = require('../../services/audit.service');
const { badRequest, notFound } = require('../../utils/http.util');

const KATEGORI = {
  'data-peserta': 'Data peserta keliru',
  sertifikat: 'Sertifikat',
  presensi: 'Presensi / kehadiran',
  kegiatan: 'Kegiatan / pendaftaran',
  akun: 'Akun & login',
  lainnya: 'Lainnya',
};
const STATUS = ['baru', 'diproses', 'selesai'];
const LABEL_STATUS = { baru: 'Baru', diproses: 'Sedang diproses', selesai: 'Selesai' };

const teks = (v) => (v == null ? '' : String(v).trim());

function serialize(r, { lengkap = false } = {}) {
  return {
    id: r.id,
    kategori: r.kategori,
    kategoriLabel: KATEGORI[r.kategori] || r.kategori,
    judul: r.judul,
    isi: r.isi,
    status: r.status,
    statusLabel: LABEL_STATUS[r.status],
    tanggapan: r.tanggapan || '',
    ditanggapiAt: r.ditanggapi_at,
    ditanggapiOleh: r.penanggap_nama || null,
    dibuat: r.created_at,
    diperbarui: r.updated_at,
    ...(lengkap ? {
      pelapor: {
        id: r.user_id, nama: r.pelapor_nama, email: r.pelapor_email, nim: r.pelapor_nim || null,
        telepon: r.pelapor_telepon || null, role: r.pelapor_role, roleLabel: r.pelapor_role_label,
      },
    } : {}),
  };
}

const SELECT_LENGKAP = `
  SELECT k.*, u.nama AS pelapor_nama, u.email AS pelapor_email, u.nim AS pelapor_nim, u.telepon AS pelapor_telepon,
         ro.code AS pelapor_role, ro.name AS pelapor_role_label, p.nama AS penanggap_nama
    FROM keluhan k
    JOIN users u ON u.id = k.user_id
    JOIN roles ro ON ro.id = u.role_id
    LEFT JOIN users p ON p.id = k.ditanggapi_by`;

class KeluhanService {
  kategori() {
    return Object.entries(KATEGORI).map(([value, label]) => ({ value, label }));
  }

  /** Pengguna mengirim keluhan ke Humas */
  async create(body, user) {
    const kategori = KATEGORI[body?.kategori] ? body.kategori : 'lainnya';
    const judul = teks(body?.judul);
    const isi = teks(body?.isi);
    if (judul.length < 5) throw badRequest('Judul keluhan minimal 5 karakter');
    if (judul.length > 150) throw badRequest('Judul keluhan maksimal 150 karakter');
    if (isi.length < 10) throw badRequest('Jelaskan keluhan Anda minimal 10 karakter');
    if (isi.length > 2000) throw badRequest('Isi keluhan maksimal 2000 karakter');
    // Batas wajar: maksimal 5 keluhan per 24 jam per akun (cegah spam)
    const [[{ n }]] = await pool.query(
      'SELECT COUNT(*) AS n FROM keluhan WHERE user_id = ? AND created_at > NOW() - INTERVAL 1 DAY', [user.id]
    );
    if (n >= 5) throw badRequest('Anda sudah mengirim 5 keluhan dalam 24 jam terakhir. Silakan tunggu tanggapan Humas.');

    const [res] = await pool.query('INSERT INTO keluhan SET ?', [{ user_id: user.id, kategori, judul, isi }]);
    await notify({ roleCode: 'humas' }, {
      judul: 'Keluhan Baru',
      deskripsi: `${user.nama || 'Pengguna'} melaporkan: ${judul} (${KATEGORI[kategori]})`,
      link: `/humas/keluhan?id=${res.insertId}`,
    });
    await audit({ user, action: 'keluhan.create', entity: 'keluhan', entityId: res.insertId, description: `Keluhan "${judul}" dikirim ke Humas` });
    return this.get(res.insertId, user);
  }

  async get(id, user) {
    const [[row]] = await pool.query(`${SELECT_LENGKAP} WHERE k.id = ?`, [id]);
    if (!row || (user.role !== 'humas' && row.user_id !== user.id)) throw notFound('Keluhan tidak ditemukan');
    return serialize(row, { lengkap: user.role === 'humas' });
  }

  /** Keluhan milik pengguna yang login */
  async mine(user) {
    const [rows] = await pool.query(`${SELECT_LENGKAP} WHERE k.user_id = ? ORDER BY k.created_at DESC LIMIT 50`, [user.id]);
    return rows.map((r) => serialize(r));
  }

  /** Daftar keluhan untuk Humas (filter status / kategori / kata kunci) + ringkasan */
  async list(query = {}) {
    const where = [];
    const params = [];
    if (STATUS.includes(query.status)) { where.push('k.status = ?'); params.push(query.status); }
    if (KATEGORI[query.kategori]) { where.push('k.kategori = ?'); params.push(query.kategori); }
    const cari = teks(query.q);
    if (cari) {
      where.push('(k.judul LIKE ? OR k.isi LIKE ? OR u.nama LIKE ? OR u.email LIKE ? OR u.nim LIKE ?)');
      const like = `%${cari}%`;
      params.push(like, like, like, like, like);
    }
    const [rows] = await pool.query(
      `${SELECT_LENGKAP} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY FIELD(k.status, 'baru', 'diproses', 'selesai'), k.created_at DESC LIMIT 500`,
      params
    );
    const [ringkas] = await pool.query('SELECT status, COUNT(*) AS n FROM keluhan GROUP BY status');
    const ringkasan = { baru: 0, diproses: 0, selesai: 0 };
    for (const r of ringkas) ringkasan[r.status] = Number(r.n);
    return { items: rows.map((r) => serialize(r, { lengkap: true })), ringkasan };
  }

  /** Humas mengubah status dan/atau menanggapi keluhan */
  async respond(id, body, user) {
    const [[row]] = await pool.query('SELECT * FROM keluhan WHERE id = ?', [id]);
    if (!row) throw notFound('Keluhan tidak ditemukan');
    const data = {};
    if (body?.status !== undefined) {
      if (!STATUS.includes(body.status)) throw badRequest('Status keluhan tidak valid');
      data.status = body.status;
    }
    if (body?.tanggapan !== undefined) {
      const t = teks(body.tanggapan);
      if (t.length > 2000) throw badRequest('Tanggapan maksimal 2000 karakter');
      data.tanggapan = t || null;
      if (t) { data.ditanggapi_by = user.id; data.ditanggapi_at = new Date(); }
    }
    if (data.status === 'selesai' && !teks(data.tanggapan ?? row.tanggapan)) {
      throw badRequest('Tulis tanggapan untuk pelapor sebelum menandai keluhan selesai');
    }
    if (!Object.keys(data).length) throw badRequest('Tidak ada perubahan');
    await pool.query('UPDATE keluhan SET ? WHERE id = ?', [data, id]);

    const statusBaru = data.status || row.status;
    const tanggapanBaru = data.tanggapan !== undefined && data.tanggapan && data.tanggapan !== row.tanggapan;
    if (statusBaru !== row.status || tanggapanBaru) {
      const [[pelapor]] = await pool.query('SELECT ro.code FROM users u JOIN roles ro ON ro.id = u.role_id WHERE u.id = ?', [row.user_id]);
      const base = ['peserta', 'mitra', 'sekretariat', 'rektor', 'humas'].includes(pelapor?.code) ? pelapor.code : null;
      await notify({ userId: row.user_id }, {
        judul: statusBaru === 'selesai' ? 'Keluhan Anda Selesai Ditangani' : tanggapanBaru ? 'Tanggapan Humas atas Keluhan Anda' : 'Keluhan Anda Sedang Diproses',
        deskripsi: `"${row.judul}"${tanggapanBaru ? ` — ${data.tanggapan}` : ''}`,
        link: base ? `/${base}/profil?keluhan=${row.id}` : null,
      });
    }
    await audit({ user, action: 'keluhan.respond', entity: 'keluhan', entityId: Number(id), description: `Keluhan "${row.judul}" → ${LABEL_STATUS[statusBaru]}` });
    return this.get(id, user);
  }
}

module.exports = new KeluhanService();
