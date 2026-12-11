const bcrypt = require('../../utils/hash.util');
const { audit } = require('../../services/audit.service');
const { parsePage, pageResult } = require('../../utils/pagination.util');
const usersRepository = require('./users.repository');
const { notFound, badRequest, conflict, forbidden, unprocessable } = require('../../utils/http.util');

const { publicUrl } = require('../../services/storage.service');

const DEFAULT_PASSWORD = 'password123';

// NIM UNAND 10 digit (Peraturan Rektor No. 14/2020 Pasal 10): TT + jenjang + fakultas(2) + prodi + jalur + urut(3)
const { cekNim } = require('../../utils/nim.util');
// Peran yang hanya boleh punya SATU akun aktif (akun lama dinonaktifkan agar riwayatnya tetap ada)
const PERAN_TUNGGAL = { rektor: 'Rektor', sekretariat: 'Sekretariat Rektor' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function serialize(u) {
  return {
    id: u.id,
    nama: u.nama,
    email: u.email,
    role: u.role_name,
    roleCode: u.role,
    status: u.status,
    telepon: u.telepon || '',
    jenis: u.jenis_peserta || '',
    nim: u.nim || '',
    prodi: u.prodi || '',
    instansi: u.partner_nama || '',
    // Akun mitra = akun instansi; penanggung jawabnya diatur di Kelola Mitra
    penanggungJawab: u.partner_pj || '',
    emailPenanggungJawab: u.partner_email_pj || '',
    partnerId: u.partner_id,
    jabatan: u.jabatan || '',
    fotoProfil: publicUrl(u.foto_profil) || null,
    dibuat: u.created_at,
  };
}

/**
 * Business Logic Layer untuk modul users (Kelola Pengguna oleh Humas)
 */
class UsersService {
  constructor() {
    this.repository = usersRepository;
  }

  async list(query) {
    const search = query.search || query.q;
    const paging = parsePage(query, { defaultLimit: 10 });
    if (!paging) return (await this.repository.findAll({ role: query.role, search })).map(serialize);
    const { rows, total } = await this.repository.findAll({ role: query.role, search, limit: paging.limit, offset: paging.offset });
    return pageResult(rows.map(serialize), total, paging);
  }

  async get(id, user) {
    if (user && user.role !== 'humas' && Number(id) !== user.id) throw forbidden();
    const u = await this.repository.findById(id);
    if (!u) throw notFound('Pengguna tidak ditemukan');
    return serialize(u);
  }

  async toColumns(body) {
    const data = {};
    if (body.nama !== undefined) data.nama = String(body.nama).trim();
    if (body.email !== undefined) data.email = String(body.email || '').trim().toLowerCase() || null;
    if (body.telepon !== undefined) data.telepon = body.telepon || null;
    if (body.jabatan !== undefined) data.jabatan = body.jabatan || null;
    if (body.nim !== undefined) data.nim = body.nim ? String(body.nim).trim() : null;
    if (body.prodi !== undefined) data.prodi = body.prodi || null;
    if (body.status !== undefined) {
      if (!['Aktif', 'Nonaktif'].includes(body.status)) throw badRequest("Status harus 'Aktif' atau 'Nonaktif'");
      data.status = body.status;
    }
    if (body.role !== undefined) {
      const role = await this.repository.roleByCodeOrName(body.role);
      if (!role) throw badRequest('Role tidak dikenal');
      // Akun Humas hanya satu (akun institusi "Humas UNAND")
      if (role.code === 'humas') throw badRequest('Akun Humas hanya satu (Humas UNAND) dan tidak dapat ditambah');
      data.role_id = role.id;
    }
    if (body.partnerId !== undefined && body.partnerId !== null && body.partnerId !== '') {
      const p = await this.repository.partnerById(body.partnerId);
      if (!p) throw badRequest('Instansi mitra tidak ditemukan');
      data.partner_id = p.id;
    } else if (body.instansi !== undefined) {
      const p = body.instansi ? await this.repository.partnerByName(body.instansi) : null;
      if (body.instansi && !p) throw badRequest('Instansi mitra tidak ditemukan');
      data.partner_id = p ? p.id : null;
    }
    if (body.password) {
      if (String(body.password).length < 8) throw badRequest('Kata sandi minimal 8 karakter');
      data.password_hash = await bcrypt.hash(String(body.password), 10);
    }
    return data;
  }

  /**
   * Aturan identitas akun: peserta = mahasiswa UNAND → wajib NIM 10 digit unik, email opsional;
   * peran lain wajib email dan tidak memakai NIM.
   */
  async aturIdentitas(data, current = null) {
    const roleId = data.role_id ?? current?.role_id;
    const role = roleId ? await this.repository.roleById(roleId) : null;
    if (!role) return data;
    const email = data.email !== undefined ? data.email : current?.email;
    if (email && !EMAIL_RE.test(email)) throw badRequest('Format email tidak valid');
    if (role.code === 'peserta') {
      const nim = data.nim !== undefined ? data.nim : current?.nim;
      if (!nim) throw badRequest('NIM wajib diisi untuk peserta (contoh: 2311522008)');
      const salahNim = cekNim(nim);
      if (salahNim) throw badRequest(salahNim);
      const [[dup]] = await this.repository.db.query('SELECT id FROM users WHERE nim = ? AND id <> ?', [nim, current?.id || 0]);
      if (dup) throw conflict('NIM sudah terdaftar');
      data.jenis_peserta = 'Mahasiswa';
    } else {
      if (!email) throw badRequest('Email wajib diisi');
      data.nim = null;
      data.jenis_peserta = null;
    }
    return data;
  }

  /**
   * Impor akun massal dari Excel (Humas). Setiap baris divalidasi tersendiri;
   * baris bermasalah dilewati dan dilaporkan. dryRun = hanya memeriksa, tidak menyimpan.
   * Akun baru memakai kata sandi bawaan dan wajib menggantinya saat pertama masuk.
   */
  async importUsers({ rows, dryRun = false }, user) {
    if (!Array.isArray(rows) || !rows.length) throw badRequest('Berkas tidak berisi data pengguna');
    if (rows.length > 500) throw badRequest('Maksimal 500 pengguna per impor');
    const ROLE = { peserta: 'peserta', mitra: 'mitra', 'sekretariat rektor': 'sekretariat', sekretariat: 'sekretariat', rektor: 'rektor' };
    const emailOk = (e) => EMAIL_RE.test(e);
    const seen = new Set();
    const seenNim = new Set();
    const hasil = [];
    const tunggalBaru = new Set();
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i] || {};
      const baris = Number(r.baris) || i + 2;
      const nama = String(r.nama || '').trim();
      const email = String(r.email || '').trim().toLowerCase();
      const roleKey = String(r.peran || 'Peserta').trim().toLowerCase();
      const nim = String(r.nim || '').trim();
      const errors = [];
      if (nama.length < 3) errors.push('Nama lengkap wajib diisi (min. 3 huruf)');
      const roleCode = ROLE[roleKey];
      if (roleCode === 'peserta') {
        const salahNim = nim ? cekNim(nim) : 'NIM wajib diisi untuk peserta';
        if (salahNim) errors.push(salahNim);
        else if (seenNim.has(nim)) errors.push('NIM ganda di dalam berkas');
        if (email && !emailOk(email)) errors.push('Format email tidak valid');
      } else if (!emailOk(email)) errors.push('Format email tidak valid');
      if (email && seen.has(email)) errors.push('Email ganda di dalam berkas');
      if (roleKey === 'humas') errors.push('Peran Humas tidak dapat diimpor (akun Humas hanya satu)');
      else if (roleCode === 'mitra') errors.push('Akun mitra dibuat dari menu Kelola Mitra, tidak lewat impor');
      else if (!roleCode) errors.push('Peran harus Peserta, Sekretariat Rektor, atau Rektor');
      const status = String(r.status || 'Aktif').trim();
      const statusOk = { aktif: 'Aktif', nonaktif: 'Nonaktif' }[status.toLowerCase()];
      if (!statusOk) errors.push('Status harus Aktif atau Nonaktif');
      const jenis = roleCode === 'peserta' ? 'Mahasiswa' : null;
      let partnerId = null;
      if (roleCode === 'mitra') {
        const instansi = String(r.instansi || '').trim();
        const p = instansi ? await this.repository.partnerByName(instansi) : null;
        if (!p) errors.push(instansi ? `Instansi "${instansi}" belum terdaftar di Kelola Mitra` : 'Instansi wajib untuk peran Mitra');
        else partnerId = p.id;
      }
      if (!errors.length && PERAN_TUNGGAL[roleCode] && statusOk === 'Aktif') {
        const peran = await this.repository.roleByCodeOrName(roleCode);
        try { await this.cekRektorTunggal({ role_id: peran.id, status: 'Aktif' }); } catch (e) { errors.push(e.message); }
        if (!errors.length && tunggalBaru.has(roleCode)) errors.push(`Hanya satu akun ${PERAN_TUNGGAL[roleCode]} aktif yang boleh diimpor`);
      }
      if (!errors.length && email) {
        const [[dup]] = await this.repository.db.query('SELECT id FROM users WHERE email = ?', [email]);
        if (dup) errors.push('Email sudah terdaftar');
      }
      if (!errors.length && roleCode === 'peserta') {
        const [[dup]] = await this.repository.db.query('SELECT id FROM users WHERE nim = ?', [nim]);
        if (dup) errors.push('NIM sudah terdaftar');
      }
      if (emailOk(email)) seen.add(email);
      if (nim && !cekNim(nim)) seenNim.add(nim);
      if (errors.length) { hasil.push({ baris, nama, email, nim, ok: false, alasan: errors.join('; ') }); continue; }
      if (!dryRun) {
        const role = await this.repository.roleByCodeOrName(roleCode);
        await this.repository.create({
          nama, email: email || null, role_id: role.id, status: statusOk, partner_id: partnerId,
          telepon: String(r.telepon || '').trim() || null,
          jenis_peserta: jenis, nim: roleCode === 'peserta' ? nim : null, prodi: String(r.prodi || '').trim() || null,
          jabatan: String(r.jabatan || '').trim() || null,
          password_hash: await bcrypt.hash(DEFAULT_PASSWORD, 10), must_change_password: 1,
        });
      }
      if (PERAN_TUNGGAL[roleCode] && statusOk === 'Aktif') tunggalBaru.add(roleCode);
      hasil.push({ baris, nama, email, nim, ok: true, peran: roleCode });
    }
    const berhasil = hasil.filter((h) => h.ok).length;
    if (!dryRun && berhasil) {
      await audit({ action: 'user.import', entity: 'user', description: `Impor ${berhasil} akun dari Excel oleh ${user.nama || 'Humas'}` });
    }
    return { dryRun: !!dryRun, total: hasil.length, berhasil, gagal: hasil.length - berhasil, hasil };
  }

  /** Humas mereset kata sandi pengguna ke bawaan; pengguna wajib menggantinya setelah masuk */
  async resetPassword(id, user) {
    const u = await this.repository.findById(id);
    if (!u) throw notFound('Pengguna tidak ditemukan');
    if (u.id === user.id) throw badRequest('Gunakan menu Profil untuk mengganti kata sandi akun Anda sendiri');
    await this.repository.update(id, { password_hash: await bcrypt.hash(DEFAULT_PASSWORD, 10), must_change_password: 1, login_failed_count: 0, login_locked_until: null });
    await audit({ action: 'auth.password_reset', entity: 'user', entityId: u.id, description: `Kata sandi ${u.nama} (${u.role === 'peserta' && u.nim ? `NIM ${u.nim}` : u.email}) direset ke bawaan oleh Humas` });
    return { ...(await this.get(id)), kataSandiBawaan: DEFAULT_PASSWORD };
  }

  /**
   * Akun mitra wajib terhubung ke satu instansi mitra: setelah masuk, akun hanya melihat
   * kegiatan, sertifikat, dan data instansi tersebut. Peran lain tidak terhubung ke instansi.
   */
  async enforcePartnerLink(data, current = null) {
    const roleId = data.role_id ?? current?.role_id;
    const role = roleId ? await this.repository.roleById(roleId) : null;
    if (role?.code === 'mitra') {
      const pid = data.partner_id !== undefined ? data.partner_id : current?.partner_id;
      if (!pid) throw badRequest('Pilih instansi mitra yang terhubung dengan akun ini');
    } else if (role) {
      data.partner_id = null;
    }
    return data;
  }

  /**
   * Rektor & Sekretariat Rektor aktif masing-masing hanya boleh satu: akun Rektor baru (atau pengaktifan / pemindahan peran ke Rektor)
   * ditolak selama masih ada akun Rektor lain yang berstatus Aktif.
   */
  async cekRektorTunggal(data, current = null) {
    const roleId = data.role_id ?? current?.role_id;
    const status = data.status ?? current?.status ?? 'Aktif';
    if (!roleId || status !== 'Aktif') return;
    const role = await this.repository.roleById(roleId);
    const label = PERAN_TUNGGAL[role?.code];
    if (!label) return;
    const [[lain]] = await this.repository.db.query(
      "SELECT u.nama FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = ? AND u.status = 'Aktif' AND u.id <> ? LIMIT 1",
      [role.code, current?.id || 0],
    );
    // Akun lama dinonaktifkan (bukan diedit/dihapus) agar riwayat tindakannya tetap tercatat
    if (lain) throw conflict(`Masih ada akun ${label} yang aktif (${lain.nama}). Nonaktifkan akun tersebut terlebih dahulu sebelum menambah/mengaktifkan ${label} baru.`);
  }

  /** Humas menambah satu akun. Pemilik akun wajib mengganti kata sandi saat pertama kali masuk */
  async create(body) {
    const data = await this.toColumns({ role: 'peserta', status: 'Aktif', ...body });
    if (!data.nama) throw badRequest('Nama wajib diisi');
    if ((await this.repository.roleById(data.role_id))?.code === 'mitra') throw unprocessable('Akun mitra dibuat otomatis dari menu Kelola Mitra (memakai email instansi), bukan dari Kelola Pengguna');
    await this.enforcePartnerLink(data);
    await this.aturIdentitas(data);
    await this.cekRektorTunggal(data);
    if (!data.password_hash) data.password_hash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
    // Akun dibuat Humas (kata sandi bawaan / diketahui Humas) → wajib diganti saat pertama masuk
    data.must_change_password = 1;
    try {
      const id = await this.repository.create(data);
      return this.get(id);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict(/nim/i.test(err.message) ? 'NIM sudah terdaftar' : 'Email sudah terdaftar');
      throw err;
    }
  }

  async update(id, body, user) {
    const target = await this.get(id, user);
    // Data peserta dikunci — hanya Humas yang dapat mengoreksinya
    if (user.role === 'peserta') throw forbidden('Data peserta tidak dapat diubah. Hubungi Humas bila ada kesalahan data.');
    // Selain humas hanya boleh mengubah data dasar miliknya sendiri
    let allowed = user.role === 'humas' ? { ...body } : { nama: body.nama, telepon: body.telepon };
    // Akun mitra (akun instansi): Humas hanya mengubah status akun di sini;
    // nama instansi, email, dan penanggung jawab diubah lewat Kelola Mitra
    if (user.role === 'humas' && target.roleCode === 'mitra' && Number(id) !== user.id) {
      allowed = body.status !== undefined ? { status: body.status } : {};
    }
    // Peran akun Humas (satu-satunya) tidak diubah lewat form ini
    if (target.role === 'Humas' || target.roleCode === 'humas') delete allowed.role;
    // Akun Humas (administrator) tidak dikelola lewat Kelola Pengguna — ubah lewat menu Profil
    if (user.role === 'humas' && target.roleCode === 'humas' && Number(id) !== user.id) throw forbidden('Akun Humas tidak dapat diubah dari Kelola Pengguna');
    const data = await this.toColumns(allowed);
    if (user.role === 'humas' && data.role_id !== undefined && target.roleCode !== 'mitra'
      && (await this.repository.roleById(data.role_id))?.code === 'mitra') {
      throw unprocessable('Akun mitra dibuat otomatis dari menu Kelola Mitra (memakai email instansi), bukan dari Kelola Pengguna');
    }
    if (user.role === 'humas' && (data.role_id !== undefined || data.partner_id !== undefined)) {
      await this.enforcePartnerLink(data, await this.repository.rawById(id));
    }
    if (user.role === 'humas' && (data.role_id !== undefined || data.email !== undefined || data.nim !== undefined)) {
      await this.aturIdentitas(data, await this.repository.rawById(id));
    }
    if (user.role === 'humas' && (data.role_id !== undefined || data.status !== undefined)) {
      const [[cur]] = await this.repository.db.query('SELECT id, role_id, status FROM users WHERE id = ?', [id]);
      await this.cekRektorTunggal(data, cur);
    }
    try {
      await this.repository.update(id, data);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict(/nim/i.test(err.message) ? 'NIM sudah dipakai akun lain' : 'Email sudah dipakai akun lain');
      throw err;
    }
    return this.get(id);
  }

  async setStatus(id, status, user) {
    if (Number(id) === user.id) throw badRequest('Anda tidak dapat menonaktifkan akun sendiri');
    return this.update(id, { status }, user);
  }
}

module.exports = new UsersService();
