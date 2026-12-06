/** Impor akun pengguna dari Excel oleh Humas (POST /users/import) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query } = require('./helpers');

let humas;
const rows = [
  { baris: 2, nama: 'Impor Mahasiswa', email: 'impor.mhs@example.com', peran: 'Peserta', jenis: 'Mahasiswa', nim: '2299000011', prodi: 'Sistem Informasi' },
  { baris: 3, nama: 'Impor Umum', email: 'impor.umum@example.com', peran: 'Peserta', jenis: 'Umum' },
  { baris: 4, nama: 'Impor Mitra', email: 'impor.mitra@example.com', peran: 'Mitra', instansi: 'PT Semen Padang', jabatan: 'Staf' },
  { baris: 5, nama: 'Tanpa NIM', email: 'impor.nonim@example.com', peran: 'Peserta', jenis: 'Mahasiswa' },
  { baris: 6, nama: 'Email Rusak', email: 'bukan-email', peran: 'Peserta' },
  { baris: 7, nama: 'Coba Humas', email: 'impor.humas@example.com', peran: 'Humas' },
  { baris: 8, nama: 'Mitra Asing', email: 'impor.asing@example.com', peran: 'Mitra', instansi: 'Tidak Terdaftar' },
  { baris: 9, nama: 'Ganda', email: 'impor.mhs@example.com', peran: 'Peserta', jenis: 'Umum' },
  { baris: 10, nama: 'Sudah Ada', email: 'peserta@unand.ac.id', peran: 'Peserta', jenis: 'Umum' },
];

before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(teardown);

test('hanya Humas yang boleh mengimpor', async () => {
  const res = await api('POST', '/users/import', { session: await loginAs('sekretariat'), body: { rows, dryRun: true } });
  assert.equal(res.status, 403);
});

test('dryRun: memeriksa tiap baris tanpa menyimpan', async () => {
  const res = await api('POST', '/users/import', { session: humas, body: { rows, dryRun: true } });
  assert.equal(res.status, 200, res.body.message);
  const d = res.body.data;
  assert.equal(d.berhasil, 2);
  assert.equal(d.gagal, 7);
  assert.match(d.hasil.find((h) => h.baris === 4).alasan, /Kelola Mitra/, 'akun mitra tidak lewat impor');
  const alasan = (b) => d.hasil.find((h) => h.baris === b).alasan || '';
  assert.match(alasan(5), /NIM wajib/);
  assert.match(alasan(6), /email tidak valid/);
  assert.match(alasan(7), /Humas tidak dapat diimpor/);
  assert.match(alasan(8), /Kelola Mitra/);
  assert.match(alasan(9), /ganda/);
  assert.match(alasan(10), /sudah terdaftar/);
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'impor.%@example.com'");
  assert.equal(Number(n), 0);
});

test('impor menyimpan baris valid dengan kata sandi bawaan yang wajib diganti', async () => {
  const res = await api('POST', '/users/import', { session: humas, body: { rows } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.berhasil, 2);
  const [mhs] = await query("SELECT jenis_peserta, nim, prodi, must_change_password FROM users WHERE email = 'impor.mhs@example.com'");
  assert.equal(mhs.jenis_peserta, 'Mahasiswa');
  assert.equal(mhs.nim, '2299000011');
  assert.equal(Number(mhs.must_change_password), 1);
  assert.equal((await query("SELECT id FROM users WHERE email = 'impor.mitra@example.com'")).length, 0, 'baris mitra tidak diimpor');
  // Akun hasil impor bisa masuk dengan kata sandi bawaan dan diminta menggantinya
  const s = await login('impor.umum@example.com', 'password123');
  const me = await api('GET', '/auth/me', { session: s });
  assert.equal(me.body.data.wajibGantiSandi, true);
  const [log] = await query("SELECT description FROM audit_logs WHERE action = 'user.import' ORDER BY id DESC LIMIT 1");
  assert.match(log.description, /Impor 2 akun/);
});

test('akun yang ditambahkan Humas lewat form wajib ganti kata sandi saat pertama masuk', async () => {
  for (const [email, body] of [
    ['baru.peserta@example.com', { nama: 'Peserta Baru', role: 'peserta', jenis: 'Umum' }],
    ['baru.sek@example.com', { nama: 'Sekretariat Baru', role: 'sekretariat' }],
  ]) {
    const res = await api('POST', '/users', { session: humas, body: { ...body, email } });
    assert.equal(res.status, 201, res.body.message);
    const s = await login(email, 'password123');
    assert.equal((await api('GET', '/auth/me', { session: s })).body.data.wajibGantiSandi, true, email);
    const ganti = await api('PUT', '/auth/me/password', { session: s, body: { oldPassword: 'password123', newPassword: 'SandiBaru123' } });
    assert.equal(ganti.status, 200, ganti.body.message);
    assert.equal((await api('GET', '/auth/me', { session: s })).body.data.wajibGantiSandi, false);
  }
});

test('rektor aktif hanya satu: tambah, impor, dan pengaktifan ditolak selama rektor lain aktif', async () => {
  const tambah = await api('POST', '/users', { session: humas, body: { nama: 'Rektor Kedua', email: 'rektor2@example.com', role: 'rektor' } });
  assert.equal(tambah.status, 409, tambah.body.message);
  assert.match(tambah.body.message, /Rektor yang aktif/);

  const imp = await api('POST', '/users/import', { session: humas, body: { dryRun: true, rows: [{ baris: 2, nama: 'Rektor Impor', email: 'rektor.impor@example.com', peran: 'Rektor' }] } });
  assert.equal(imp.body.data.hasil[0].ok, false);

  // Akun rektor nonaktif boleh dibuat, tapi tidak bisa diaktifkan selama rektor lama aktif
  const non = await api('POST', '/users', { session: humas, body: { nama: 'Rektor Cadangan', email: 'rektor3@example.com', role: 'rektor', status: 'Nonaktif' } });
  assert.equal(non.status, 201, non.body.message);
  assert.equal((await api('PATCH', `/users/${non.body.data.id}/status`, { session: humas, body: { status: 'Aktif' } })).status, 409);

  // Setelah rektor lama dinonaktifkan, rektor baru boleh diaktifkan
  const [lama] = await query("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'rektor' AND u.status = 'Aktif'");
  await query("UPDATE users SET status = 'Nonaktif' WHERE id = ?", [lama.id]);
  const aktif = await api('PATCH', `/users/${non.body.data.id}/status`, { session: humas, body: { status: 'Aktif' } });
  assert.equal(aktif.status, 200, aktif.body.message);
  await query("UPDATE users SET status = 'Aktif' WHERE id = ?", [lama.id]);
  await query("DELETE FROM users WHERE id = ?", [non.body.data.id]);
});
