const partnersRepository = require('./partners.repository');
const workshopsService = require('../workshops/workshops.service');
const bcrypt = require('../../utils/hash.util');
const { pool } = require('../../config/database');
const { audit } = require('../../services/audit.service');
const { notFound, forbidden, badRequest, conflict } = require('../../utils/http.util');

const DEFAULT_PASSWORD = 'password123';
const emailValid = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function serialize(p) {
  return {
    id: p.id,
    nama: p.nama,
    jenis: p.jenis,
    penanggungJawab: p.penanggung_jawab || '',
    emailPenanggungJawab: p.email_pj || '',
    email: p.email || '',
    kontak: p.kontak || '',
    bidangUsaha: p.bidang_usaha || '',
    alamat: p.alamat || '',
    kegiatanTerkait: p.kegiatan ? p.kegiatan.split('\n') : [],
    // Mitra hanya dapat dipilih sebagai penyelenggara bila punya akun mitra aktif (yang mengelola & menyetujui)
    jumlahAkunAktif: Number(p.akun_aktif || 0),
    // Akun pengguna mitra yang terhubung ke instansi ini (dibuat di Kelola Pengguna)
    // Akun utama = akun dengan email instansi; tetap sama walau penanggung jawab/jabatan berganti
    akun: (Array.isArray(p.akun) ? p.akun : []).map((a) => ({ ...a, utama: !!p.email && a.email === p.email })),
  };
}

function toColumns(body) {
  const data = {};
  const map = { nama: 'nama', jenis: 'jenis', penanggungJawab: 'penanggung_jawab', emailPenanggungJawab: 'email_pj', email: 'email', kontak: 'kontak', bidangUsaha: 'bidang_usaha', alamat: 'alamat' };
  for (const [k, col] of Object.entries(map)) if (body[k] !== undefined) data[col] = body[k] === '' ? null : String(body[k]).trim();
  if (data.email_pj) {
    data.email_pj = data.email_pj.toLowerCase();
    if (!emailValid(data.email_pj)) throw badRequest('Format email penanggung jawab tidak valid');
  }
  if (data.jenis && !['Internal', 'Eksternal', 'Fakultas'].includes(data.jenis)) throw badRequest("Jenis mitra harus 'Internal', 'Eksternal', atau 'Fakultas'");
  if (data.email !== undefined) {
    data.email = data.email ? data.email.toLowerCase() : null;
    if (!data.email) throw badRequest('Email instansi wajib diisi — email ini dipakai sebagai akun login mitra');
    if (!emailValid(data.email)) throw badRequest('Format email instansi tidak valid');
  }
  return data;
}

/**
 * Business Logic Layer untuk modul partners
 */
class PartnersService {
  constructor() {
    this.repository = partnersRepository;
  }

  async list(user, query = {}) {
    // Mitra memilih rekan kolaborasi saat membuat kegiatan: selain UNAND, hanya MITRA FAKULTAS yang punya
    // akun aktif (nama & jenis saja, tanpa kontak / data penanggung jawab)
    if (user.role === 'mitra' && (query.kolaborasi === '1' || query.kolaborasi === 'true')) {
      const semua = await this.repository.findAll(null);
      return semua.filter((p) => p.jenis === 'Fakultas' && p.id !== user.partnerId && Number(p.akun_aktif || 0) > 0)
        .map((p) => ({ id: p.id, nama: p.nama, jenis: p.jenis, jumlahAkunAktif: Number(p.akun_aktif || 0) }));
    }
    const rows = await this.repository.findAll(user.role === 'mitra' ? user.partnerId || -1 : null);
    return rows.map(serialize);
  }

  async get(id, user) {
    if (user.role === 'mitra' && Number(id) !== user.partnerId) throw forbidden();
    const p = await this.repository.findById(id);
    if (!p) throw notFound('Mitra tidak ditemukan');
    return serialize(p);
  }

  /**
   * Mitra baru langsung mendapat akun login dengan email instansi (email perusahaan), sehingga
   * akses tetap melekat pada instansi walau penanggung jawab/jabatan berganti.
   */
  async create(body) {
    const data = toColumns({ ...body, email: body.email ?? '' });
    if (!data.nama) throw badRequest('Nama instansi wajib diisi');
    const conn = await pool.getConnection();
    let id;
    try {
      await conn.beginTransaction();
      const [[dup]] = await conn.query('SELECT id FROM users WHERE email = ?', [data.email]);
      if (dup) throw conflict('Email instansi sudah dipakai akun lain');
      const [res] = await conn.query('INSERT INTO partners SET ?', [data]);
      id = res.insertId;
      const [[role]] = await conn.query("SELECT id FROM roles WHERE code = 'mitra'");
      await conn.query('INSERT INTO users SET ?', [{
        // Penanggung jawab hanya kontak untuk Humas; nama penandatangan sertifikat diatur mitra sendiri (Profil)
        nama: data.nama, email: data.email, role_id: role.id, status: 'Aktif', partner_id: id,
        telepon: data.kontak || null, jabatan: 'Akun instansi',
        password_hash: await bcrypt.hash(DEFAULT_PASSWORD, 10), must_change_password: 1,
      }]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_DUP_ENTRY') throw conflict('Email instansi sudah dipakai akun lain');
      throw err;
    } finally {
      conn.release();
    }
    await audit({ action: 'partner.create', entity: 'partner', entityId: id, description: `Mitra ${data.nama} ditambahkan beserta akun ${data.email}` });
    return { ...serialize(await this.repository.findById(id)), kataSandiBawaan: DEFAULT_PASSWORD };
  }

  /** Perubahan email instansi ikut memindahkan email akun utama (akun tetap sama, riwayat tetap) */
  async update(id, body) {
    const lama = await this.get(id, { role: 'humas' });
    const data = toColumns(body);
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      if (data.email && data.email !== lama.email) {
        const [[dup]] = await conn.query('SELECT id, partner_id FROM users WHERE email = ?', [data.email]);
        const [[utama]] = lama.email
          ? await conn.query('SELECT id FROM users WHERE email = ? AND partner_id = ?', [lama.email, id])
          : [[null]];
        if (dup && (!utama || dup.id !== utama.id)) throw conflict('Email instansi sudah dipakai akun lain');
        if (utama) {
          await conn.query('UPDATE users SET email = ? WHERE id = ?', [data.email, utama.id]);
        } else {
          const [[role]] = await conn.query("SELECT id FROM roles WHERE code = 'mitra'");
          await conn.query('INSERT INTO users SET ?', [{
            nama: data.nama || lama.nama, email: data.email, role_id: role.id, status: 'Aktif', partner_id: id,
            jabatan: 'Akun instansi', password_hash: await bcrypt.hash(DEFAULT_PASSWORD, 10), must_change_password: 1,
          }]);
        }
      }
      if (Object.keys(data).length) await conn.query('UPDATE partners SET ? WHERE id = ?', [data, id]);
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      if (err.code === 'ER_DUP_ENTRY') throw conflict('Email instansi sudah dipakai akun lain');
      throw err;
    } finally {
      conn.release();
    }
    return serialize(await this.repository.findById(id));
  }

  async remove(id) {
    await this.get(id, { role: 'humas' });
    await this.repository.remove(id);
  }

  async workshops(id, user) {
    await this.get(id, user);
    const all = await workshopsService.list({ role: 'humas' });
    return all.filter((w) => w.partnerId === Number(id));
  }
}

module.exports = new PartnersService();
