const bcrypt = require('../../utils/hash.util');
const authRepository = require('./auth.repository');
const { signToken } = require('../../middlewares/auth.middleware');
const { unauthorized, conflict, badRequest, notFound, forbidden, tooMany } = require('../../utils/http.util');
const { pool } = require('../../config/database');
const { audit } = require('../../services/audit.service');
const { initials } = require('../../utils/format.util');
const storage = require('../../services/storage.service');
const { cekNim } = require('../../utils/nim.util');

// Foto profil: PNG/JPEG/WebP, maksimal 2 MB (frontend sudah memperkecil ke ±512 px)
const FOTO_MIME = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
const FOTO_MAX_BYTES = 2 * 1024 * 1024;

/** Cek tanda tangan berkas (magic bytes) agar bukan sekadar label MIME */
function isImageBuffer(buf) {
  if (!buf || buf.length < 12) return false;
  const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const webp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  return png || jpg || webp;
}

const DEFAULT_PIN = '123456';

// Penguncian sementara setelah percobaan gagal berulang
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

/** Sisa detik penguncian (0 = tidak terkunci) */
async function lockSeconds(userId, column) {
  const [[row]] = await pool.query(`SELECT GREATEST(COALESCE(TIMESTAMPDIFF(SECOND, NOW(), ${column}), 0), 0) AS s FROM users WHERE id = ?`, [userId]);
  return row ? Number(row.s) : 0;
}
/** Catat kegagalan; kunci bila mencapai batas. Mengembalikan { locked, remaining } */
async function registerFailure(userId, prefix) {
  await pool.query(
    `UPDATE users SET
       ${prefix}_locked_until = IF(${prefix}_failed_count + 1 >= ?, NOW() + INTERVAL ? MINUTE, ${prefix}_locked_until),
       ${prefix}_failed_count = IF(${prefix}_failed_count + 1 >= ?, 0, ${prefix}_failed_count + 1)
     WHERE id = ?`,
    [MAX_ATTEMPTS, LOCK_MINUTES, MAX_ATTEMPTS, userId]
  );
  const [[row]] = await pool.query(`SELECT ${prefix}_failed_count AS n, ${prefix}_locked_until > NOW() AS locked FROM users WHERE id = ?`, [userId]);
  return { locked: !!row.locked, remaining: MAX_ATTEMPTS - Number(row.n) };
}
const lockMessage = (what, seconds) => `${what} dikunci sementara karena terlalu banyak percobaan gagal. Coba lagi dalam ${Math.max(1, Math.ceil(seconds / 60))} menit.`;

/** Identitas akun untuk pesan ke Humas: NIM untuk peserta, email untuk lainnya */
const identitasAkun = (u) => (u.role === 'peserta' && u.nim ? `NIM ${u.nim}` : u.email);

/** Bentuk profil user yang dipakai seluruh portal frontend */
function serializeUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    nama: u.nama,
    namaPendek: u.nama,
    inisial: initials(u.nama),
    email: u.email,
    telepon: u.telepon || '',
    role: u.role,
    roleLabel: u.role_name,
    status: u.status,
    jabatan: u.jabatan || '',
    unitKerja: u.unit_kerja || '',
    nip: u.nip || '',
    fotoProfil: storage.publicUrl(u.foto_profil) || null,
    // Peserta
    jenis: u.jenis_peserta || '',
    nim: u.nim || '',
    prodi: u.prodi || '',
    // Mitra
    partnerId: u.partner_id || null,
    instansi: u.partner_nama || '',
    jenisMitra: u.partner_jenis || '',
    bidangUsaha: u.partner_bidang || '',
    alamat: u.partner_alamat || '',
    subtitle: u.role === 'mitra' ? 'Mitra · Penanggung jawab instansi' : u.role_name,
    hasPin: !!u.pin_hash,
    wajibGantiSandi: !!u.must_change_password,
    createdAt: u.created_at || null,
  };
}

class AuthService {
  constructor() {
    this.repository = authRepository;
  }

  async login(email, password) {
    const normalized = String(email).trim().toLowerCase();
    const user = await this.repository.findByLogin(normalized);
    // Peserta (mahasiswa UNAND) masuk memakai NIM, bukan email
    if (user && user.role === 'peserta' && !/^\d{10}$/.test(normalized)) {
      throw unauthorized('Peserta masuk menggunakan NIM (10 digit), bukan email');
    }
    const actor = user ? { id: user.id, nama: user.nama, role: user.role } : null;
    if (user) {
      const locked = await lockSeconds(user.id, 'login_locked_until');
      if (locked > 0) {
        await audit({ action: 'auth.login_blocked', entity: 'user', entityId: user.id, description: 'Login ditolak: akun terkunci sementara', user: actor });
        throw tooMany(lockMessage('Akun', locked));
      }
    }
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      if (!user) {
        await audit({ action: 'auth.login_failed', entity: 'user', description: `Login gagal untuk email/NIM tidak terdaftar: ${normalized.slice(0, 120)}` });
        throw unauthorized('Email/NIM atau kata sandi salah');
      }
      const { locked, remaining } = await registerFailure(user.id, 'login');
      await audit({ action: locked ? 'auth.login_locked' : 'auth.login_failed', entity: 'user', entityId: user.id, description: locked ? `Akun dikunci ${LOCK_MINUTES} menit setelah ${MAX_ATTEMPTS} percobaan gagal` : 'Kata sandi salah', user: actor });
      if (locked) throw tooMany(lockMessage('Akun', LOCK_MINUTES * 60));
      throw unauthorized(remaining <= 2 ? `Email/NIM atau kata sandi salah. Sisa ${remaining} percobaan sebelum akun dikunci ${LOCK_MINUTES} menit.` : 'Email/NIM atau kata sandi salah');
    }
    if (user.status !== 'Aktif') {
      const err = forbidden('Akun Anda sedang dinonaktifkan. Kirim permintaan peninjauan agar Humas UNAND dapat mengaktifkannya kembali.');
      err.errors = ['ACCOUNT_INACTIVE'];
      throw err;
    }
    await pool.query('UPDATE users SET login_failed_count = 0, login_locked_until = NULL, last_login_at = NOW() WHERE id = ?', [user.id]);
    await audit({ action: 'auth.login', entity: 'user', entityId: user.id, description: 'Login berhasil', user: actor });
    const profile = await this.repository.findById(user.id);
    return { token: signToken(user), user: serializeUser(profile) };
  }

  /**
   * Pemilik akun nonaktif meminta Humas meninjau & mengaktifkan kembali akunnya.
   * Wajib email + kata sandi yang benar (bukan sembarang orang), maksimal sekali per 24 jam.
   */
  async requestReactivation({ email, password, alasan } = {}) {
    const normalized = String(email || '').trim().toLowerCase();
    const user = normalized ? await this.repository.findByLogin(normalized) : null;
    if (!user) throw unauthorized('Email/NIM atau kata sandi salah');
    // Ikut penguncian login: endpoint ini tidak boleh jadi jalan pintas menebak kata sandi
    const locked = await lockSeconds(user.id, 'login_locked_until');
    if (locked > 0) throw tooMany(lockMessage('Akun', locked));
    if (!password || !(await bcrypt.compare(String(password), user.password_hash))) {
      const { locked: kunci } = await registerFailure(user.id, 'login');
      if (kunci) throw tooMany(lockMessage('Akun', LOCK_MINUTES * 60));
      throw unauthorized('Email/NIM atau kata sandi salah');
    }
    if (user.status === 'Aktif') throw badRequest('Akun Anda sudah aktif. Silakan masuk.');
    const [[baru]] = await pool.query(
      "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'auth.reactivation_request' AND entity_id = ? AND created_at > NOW() - INTERVAL 1 DAY",
      [user.id]
    );
    if (Number(baru.n) > 0) return { terkirim: false, pesan: 'Permintaan Anda sudah dikirim dan sedang ditinjau Humas. Mohon tunggu.' };
    const catatan = String(alasan || '').trim().slice(0, 300);
    const { notify } = require('../../services/notifier.service');
    await notify({ roleCode: 'humas' }, {
      judul: 'Permintaan Aktivasi Akun',
      deskripsi: `${user.nama} (${identitasAkun(user)}) meminta akunnya diaktifkan kembali${catatan ? ` · Alasan: ${catatan}` : ''}`.slice(0, 500),
      link: `/humas/kelola-pengguna?q=${encodeURIComponent(user.role === 'peserta' && user.nim ? user.nim : user.email)}`,
    });
    await audit({ action: 'auth.reactivation_request', entity: 'user', entityId: user.id,
      description: `Permintaan aktivasi akun ${identitasAkun(user)}${catatan ? ` — ${catatan}` : ''}`.slice(0, 500),
      user: { id: user.id, nama: user.nama, role: user.role } });
    return { terkirim: true, pesan: 'Permintaan terkirim. Humas UNAND akan meninjau akun Anda; Anda dapat masuk kembali setelah akun diaktifkan.' };
  }

  /**
   * Lupa kata sandi: permintaan reset dikirim ke Humas sebagai notifikasi (Humas mereset dari
   * Kelola Pengguna). Jawaban selalu sama — tidak membocorkan apakah email terdaftar.
   * Maksimal satu permintaan per akun per 24 jam.
   */
  async requestPasswordReset({ email, catatan } = {}) {
    const normalized = String(email || '').trim().toLowerCase();
    if (!/^\d{10}$/.test(normalized) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) throw badRequest('Masukkan email atau NIM akun yang valid');
    const pesan = 'Permintaan terkirim. Bila akun terdaftar, Humas UNAND akan mereset kata sandi Anda; masuk dengan kata sandi bawaan dari Humas, lalu buat kata sandi baru.';
    const user = await this.repository.findByLogin(normalized);
    if (!user) return { terkirim: true, pesan };
    const [[baru]] = await pool.query(
      "SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'auth.password_reset_request' AND entity_id = ? AND created_at > NOW() - INTERVAL 1 DAY",
      [user.id]
    );
    if (Number(baru.n) > 0) return { terkirim: true, pesan: 'Permintaan Anda sudah dikirim dan sedang diproses Humas. Mohon tunggu.' };
    const info = String(catatan || '').trim().slice(0, 300);
    const { notify } = require('../../services/notifier.service');
    await notify({ roleCode: 'humas' }, {
      judul: 'Permintaan Reset Kata Sandi',
      deskripsi: `${user.nama} (${identitasAkun(user)}) lupa kata sandi dan meminta reset${info ? ` · Catatan: ${info}` : ''}`.slice(0, 500),
      link: `/humas/kelola-pengguna?q=${encodeURIComponent(user.role === 'peserta' && user.nim ? user.nim : user.email)}`,
    });
    await audit({ action: 'auth.password_reset_request', entity: 'user', entityId: user.id,
      description: `Permintaan reset kata sandi ${identitasAkun(user)}${info ? ` — ${info}` : ''}`.slice(0, 500),
      user: { id: user.id, nama: user.nama, role: user.role } });
    return { terkirim: true, pesan };
  }

  /**
   * Mode uji coba: daftar akun aktif per peran agar penguji bisa memilih akun di halaman login.
   * Hanya menampilkan identitas masuk (NIM / email) — tidak pernah kata sandi.
   * Aktif di development; di production hanya bila DEMO_LOGIN=true (DEMO_LOGIN=false mematikannya).
   */
  async akunDemo({ role, q } = {}) {
    const flag = String(process.env.DEMO_LOGIN || '').toLowerCase();
    const aktif = flag === 'true' || (flag !== 'false' && process.env.NODE_ENV !== 'production');
    if (!aktif) return { aktif: false, items: [] };
    const ROLES = ['peserta', 'humas', 'sekretariat', 'mitra', 'rektor'];
    if (!ROLES.includes(role)) throw badRequest('Peran tidak dikenal');
    const kata = String(q || '').trim().slice(0, 60);
    const params = [role];
    let where = "r.code = ? AND u.status = 'Aktif'";
    if (kata) { where += ' AND (u.nama LIKE ? OR u.nim LIKE ? OR u.email LIKE ? OR p.nama LIKE ?)'; params.push(...Array(4).fill(`%${kata}%`)); }
    const [rows] = await pool.query(
      `SELECT u.id, u.nama, u.email, u.nim, u.prodi, u.jabatan, p.nama AS instansi
         FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN partners p ON p.id = u.partner_id
        WHERE ${where} ORDER BY u.id LIMIT 30`, params
    );
    return {
      aktif: true,
      items: rows.map((u) => ({
        id: u.id,
        nama: u.nama,
        identitas: role === 'peserta' ? u.nim : u.email,
        keterangan: role === 'peserta' ? u.prodi || '' : role === 'mitra' ? u.instansi || '' : u.jabatan || '',
      })).filter((u) => u.identitas),
    };
  }

  async register(body) {
    const email = String(body.email || '').trim().toLowerCase() || null;
    const nim = String(body.nim || '').trim();
    const salahNim = cekNim(nim);
    if (salahNim) throw badRequest(salahNim);
    if (await this.repository.findByNim(nim)) throw conflict('NIM sudah terdaftar');
    if (email && await this.repository.findByEmail(email)) throw conflict('Email sudah terdaftar');
    if (String(body.password).length < 8) throw badRequest('Kata sandi minimal 8 karakter');
    const roleId = await this.repository.roleIdByCode('peserta');
    const id = await this.repository.createUser({
      role_id: roleId,
      nama: String(body.nama).trim(),
      email,
      password_hash: await bcrypt.hash(String(body.password), 10),
      telepon: body.telepon || null,
      jenis_peserta: 'Mahasiswa',
      nim,
      prodi: body.prodi || null,
    });
    const profile = await this.repository.findById(id);
    return { token: signToken(profile), user: serializeUser(profile) };
  }

  async me(userId) {
    const profile = await this.repository.findById(userId);
    if (!profile) throw notFound('Pengguna tidak ditemukan');
    return serializeUser(profile);
  }

  async updateProfile(userId, body) {
    const profile = await this.repository.findById(userId);
    if (!profile) throw notFound('Pengguna tidak ditemukan');
    // Data peserta dikunci: hanya kata sandi & foto profil yang bisa diubah sendiri
    if (profile.role === 'peserta') throw forbidden('Data peserta tidak dapat diubah. Hubungi Humas bila ada kesalahan data.');
    const map = { nama: 'nama', telepon: 'telepon', jabatan: 'jabatan', unitKerja: 'unit_kerja', nip: 'nip', jenis: 'jenis_peserta', nim: 'nim', prodi: 'prodi' };
    const data = {};
    for (const [key, col] of Object.entries(map)) {
      if (body[key] !== undefined) data[col] = body[key] === '' ? null : String(body[key]).trim();
    }
    if (data.nama === null) throw badRequest('Nama tidak boleh kosong');
    // Humas = administrator: jabatan baku "Administrator", tanpa NIP / unit kerja
    if (profile.role === 'humas') { delete data.jabatan; delete data.unit_kerja; delete data.nip; }
    if (body.email !== undefined && String(body.email).trim().toLowerCase() !== profile.email) {
      const email = String(body.email).trim().toLowerCase();
      if (await this.repository.findByEmail(email)) throw conflict('Email sudah dipakai akun lain');
      data.email = email;
    }
    await this.repository.updateUser(userId, data);

    // Mitra dapat memperbarui data instansinya
    if (profile.role === 'mitra' && profile.partner_id) {
      const pData = {};
      if (body.bidangUsaha !== undefined) pData.bidang_usaha = body.bidangUsaha;
      if (body.alamat !== undefined) pData.alamat = body.alamat;
      await this.repository.updatePartner(profile.partner_id, pData);
    }
    return this.me(userId);
  }

  async changePassword(userId, { oldPassword, newPassword }) {
    const profile = await this.repository.findById(userId);
    if (!(await bcrypt.compare(String(oldPassword || ''), profile.password_hash))) throw badRequest('Kata sandi lama salah');
    if (String(newPassword || '').length < 8) throw badRequest('Kata sandi baru minimal 8 karakter');
    if (String(newPassword) === 'password123') throw badRequest('Gunakan kata sandi baru, bukan kata sandi bawaan');
    await this.repository.updateUser(userId, { password_hash: await bcrypt.hash(String(newPassword), 10), must_change_password: 0 });
    await audit({ action: 'auth.password_changed', entity: 'user', entityId: userId, description: 'Kata sandi diubah' });
  }

  /** Ganti foto profil (semua aktor). dataUrl: data:image/...;base64,... */
  async updatePhoto(userId, dataUrl) {
    const profile = await this.repository.findById(userId);
    if (!profile) throw notFound('Pengguna tidak ditemukan');
    const parsed = storage.parseDataUrl(dataUrl);
    if (!parsed) throw badRequest('Foto tidak valid. Pilih berkas gambar PNG, JPG, atau WebP.');
    if (!FOTO_MIME.includes(parsed.mime)) throw badRequest('Format foto harus PNG, JPG, atau WebP.');
    if (parsed.buffer.length > FOTO_MAX_BYTES) throw badRequest('Ukuran foto maksimal 2 MB.');
    if (!isImageBuffer(parsed.buffer)) throw badRequest('Berkas bukan gambar yang valid.');
    const stored = storage.saveDataUrl(dataUrl, 'avatars');
    await this.repository.updateUser(userId, { foto_profil: stored });
    if (profile.foto_profil && profile.foto_profil !== stored) storage.removeFile(profile.foto_profil);
    await audit({ action: 'user.photo_changed', entity: 'user', entityId: userId, description: 'Foto profil diganti' });
    return this.me(userId);
  }

  /** Hapus foto profil → kembali ke inisial */
  async removePhoto(userId) {
    const profile = await this.repository.findById(userId);
    if (!profile) throw notFound('Pengguna tidak ditemukan');
    if (profile.foto_profil) {
      await this.repository.updateUser(userId, { foto_profil: null });
      storage.removeFile(profile.foto_profil);
      await audit({ action: 'user.photo_removed', entity: 'user', entityId: userId, description: 'Foto profil dihapus' });
    }
    return this.me(userId);
  }

  /**
   * Konfirmasi tindakan sensitif dengan kata sandi akun sendiri (mis. Sekretariat membubuhkan
   * TTD a.n. Rektor). Ikut penguncian login agar tidak jadi jalan pintas menebak kata sandi.
   */
  async verifyPassword(userId, password) {
    const [[u]] = await pool.query('SELECT id, password_hash FROM users WHERE id = ?', [userId]);
    if (!u) throw unauthorized();
    const locked = await lockSeconds(userId, 'login_locked_until');
    if (locked > 0) throw tooMany(lockMessage('Akun', locked));
    if (!password || !(await bcrypt.compare(String(password), u.password_hash))) {
      const { locked: kunci, remaining } = await registerFailure(userId, 'login');
      if (kunci) throw tooMany(lockMessage('Akun', LOCK_MINUTES * 60));
      throw badRequest(`Kata sandi salah. Sisa ${remaining} percobaan.`);
    }
    await pool.query('UPDATE users SET login_failed_count = 0, login_locked_until = NULL WHERE id = ?', [userId]);
    return true;
  }

  async verifyPin(userId, pin) {
    const profile = await this.repository.findById(userId);
    if (!['rektor', 'mitra'].includes(profile.role)) throw forbidden('PIN TTE hanya untuk Rektor dan Mitra');
    const actor = { id: profile.id, nama: profile.nama, role: profile.role };
    const locked = await lockSeconds(userId, 'pin_locked_until');
    if (locked > 0) {
      await audit({ action: 'tte.pin_blocked', entity: 'user', entityId: userId, description: 'PIN TTE ditolak: terkunci sementara', user: actor });
      throw tooMany(lockMessage('PIN tanda tangan elektronik', locked));
    }
    const hash = profile.pin_hash;
    const ok = hash ? await bcrypt.compare(String(pin || ''), hash) : String(pin) === DEFAULT_PIN;
    if (!ok) {
      const { locked: nowLocked, remaining } = await registerFailure(userId, 'pin');
      await audit({ action: nowLocked ? 'tte.pin_locked' : 'tte.pin_failed', entity: 'user', entityId: userId, description: nowLocked ? `PIN TTE dikunci ${LOCK_MINUTES} menit setelah ${MAX_ATTEMPTS} percobaan gagal` : 'PIN TTE salah', user: actor });
      if (nowLocked) throw tooMany(lockMessage('PIN tanda tangan elektronik', LOCK_MINUTES * 60));
      throw badRequest(`PIN tanda tangan elektronik salah. Sisa ${remaining} percobaan sebelum PIN dikunci ${LOCK_MINUTES} menit.`);
    }
    await pool.query('UPDATE users SET pin_failed_count = 0, pin_locked_until = NULL WHERE id = ?', [userId]);
    return true;
  }

  async changePin(userId, { oldPin, newPin }) {
    await this.verifyPin(userId, oldPin);
    if (!/^\d{6}$/.test(String(newPin || ''))) throw badRequest('PIN baru harus 6 digit angka');
    await this.repository.updateUser(userId, { pin_hash: await bcrypt.hash(String(newPin), 10) });
    await audit({ action: 'tte.pin_changed', entity: 'user', entityId: userId, description: 'PIN TTE diubah' });
  }

  async resetPin(userId) {
    await this.repository.updateUser(userId, { pin_hash: await bcrypt.hash(DEFAULT_PIN, 10), pin_failed_count: 0, pin_locked_until: null });
    await audit({ action: 'tte.pin_reset', entity: 'user', entityId: userId, description: 'PIN TTE dikembalikan ke bawaan' });
  }
}

const service = new AuthService();
service.serializeUser = serializeUser;
module.exports = service;
