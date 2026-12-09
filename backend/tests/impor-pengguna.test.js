/** Impor akun pengguna dari Excel oleh Humas (POST /users/import) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query } = require('./helpers');

let humas;
const rows = [
  { baris: 2, nama: 'Impor Mahasiswa', email: 'impor.mhs@example.com', peran: 'Peserta', nim: '2211599011', prodi: 'Sistem Informasi' },
  { baris: 3, nama: 'Impor Tanpa Email', peran: 'Peserta', nim: '2211599012' },
  { baris: 4, nama: 'Impor Mitra', email: 'impor.mitra@example.com', peran: 'Mitra', instansi: 'PT Semen Padang', jabatan: 'Staf' },
  { baris: 5, nama: 'Tanpa NIM', email: 'impor.nonim@example.com', peran: 'Peserta' },
  { baris: 6, nama: 'Email Rusak', email: 'bukan-email', peran: 'Peserta', nim: '2211599013' },
  { baris: 7, nama: 'Coba Humas', email: 'impor.humas@example.com', peran: 'Humas' },
  { baris: 8, nama: 'Mitra Asing', email: 'impor.asing@example.com', peran: 'Mitra', instansi: 'Tidak Terdaftar' },
  { baris: 9, nama: 'Ganda', peran: 'Peserta', nim: '2211599011' },
  { baris: 10, nama: 'Sudah Ada', peran: 'Peserta', nim: '2111522017' },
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
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM users WHERE email LIKE 'impor.%@example.com' OR nim LIKE '2211599%'");
  assert.equal(Number(n), 0);
});

test('impor menyimpan baris valid dengan kata sandi bawaan yang wajib diganti', async () => {
  const res = await api('POST', '/users/import', { session: humas, body: { rows } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.berhasil, 2);
  const [mhs] = await query("SELECT jenis_peserta, nim, prodi, must_change_password FROM users WHERE email = 'impor.mhs@example.com'");
  assert.equal(mhs.jenis_peserta, 'Mahasiswa');
  assert.equal(mhs.nim, '2211599011');
  assert.equal(Number(mhs.must_change_password), 1);
  assert.equal((await query("SELECT id FROM users WHERE email = 'impor.mitra@example.com'")).length, 0, 'baris mitra tidak diimpor');
  // Akun hasil impor bisa masuk dengan kata sandi bawaan dan diminta menggantinya
  const [tanpaEmail] = await query("SELECT email, jenis_peserta FROM users WHERE nim = '2211599012'");
  assert.equal(tanpaEmail.email, null, 'peserta boleh tanpa email');
  // Peserta masuk memakai NIM, bukan email
  assert.equal((await api('POST', '/auth/login', { body: { email: 'impor.mhs@example.com', password: 'password123' } })).status, 401);
  const s = await login('2211599012', 'password123');
  const me = await api('GET', '/auth/me', { session: s });
  assert.equal(me.body.data.wajibGantiSandi, true);
  const [log] = await query("SELECT description FROM audit_logs WHERE action = 'user.import' ORDER BY id DESC LIMIT 1");
  assert.match(log.description, /Impor 2 akun/);
});

test('akun yang ditambahkan Humas lewat form wajib ganti kata sandi saat pertama masuk', async () => {
  // Sekretariat Rektor aktif hanya satu → akun lama dinonaktifkan dulu selama pengujian
  const sekLama = await query("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'sekretariat' AND u.status = 'Aktif'");
  if (sekLama.length) await query("UPDATE users SET status = 'Nonaktif' WHERE id IN (?)", [sekLama.map((x) => x.id)]);
  for (const [email, body] of [
    ['2211599021', { nama: 'Peserta Baru', role: 'peserta', nim: '2211599021' }],
    ['baru.sek@example.com', { nama: 'Sekretariat Baru', role: 'sekretariat', email: 'baru.sek@example.com' }],
  ]) {
    const res = await api('POST', '/users', { session: humas, body });
    assert.equal(res.status, 201, res.body.message);
    const s = await login(email, 'password123');
    assert.equal((await api('GET', '/auth/me', { session: s })).body.data.wajibGantiSandi, true, email);
    const ganti = await api('PUT', '/auth/me/password', { session: s, body: { oldPassword: 'password123', newPassword: 'SandiBaru123' } });
    assert.equal(ganti.status, 200, ganti.body.message);
    assert.equal((await api('GET', '/auth/me', { session: s })).body.data.wajibGantiSandi, false);
  }
  await query("UPDATE users SET status = 'Nonaktif' WHERE email = 'baru.sek@example.com'");
  if (sekLama.length) await query("UPDATE users SET status = 'Aktif' WHERE id IN (?)", [sekLama.map((x) => x.id)]);
});

test('peserta wajib NIM 10 digit unik dan selalu berjenis Mahasiswa', async () => {
  const tanpa = await api('POST', '/users', { session: humas, body: { nama: 'Tanpa NIM', role: 'peserta', email: 'x.nonim@example.com' } });
  assert.equal(tanpa.status, 400);
  assert.match(tanpa.body.message, /NIM/);
  assert.equal((await api('POST', '/users', { session: humas, body: { nama: 'NIM Pendek', role: 'peserta', nim: '12345' } })).status, 400);
  // Struktur Pasal 10: kode fakultas 01–15, jenjang/prodi/jalur bukan 0, urut bukan 000
  for (const [nim, pola] of [['2119922001', /fakultas/], ['2101522017', /jenjang/], ['2111502017', /prodi/], ['2111520017', /jalur/], ['2111522000', /urut/]]) {
    const r = await api('POST', '/users', { session: humas, body: { nama: 'NIM Salah Struktur', role: 'peserta', nim } });
    assert.equal(r.status, 400, nim);
    assert.match(r.body.message, pola);
  }
  const dup = await api('POST', '/users', { session: humas, body: { nama: 'NIM Ganda', role: 'peserta', nim: '2111522017' } });
  assert.equal(dup.status, 409);
  const ok = await api('POST', '/users', { session: humas, body: { nama: 'Mahasiswa Baru', role: 'peserta', nim: '2211599031', jenis: 'Umum' } });
  assert.equal(ok.status, 201, ok.body.message);
  assert.equal(ok.body.data.jenis, 'Mahasiswa');
  assert.equal(ok.body.data.nim, '2211599031');
  // Peran non-peserta tetap wajib email
  assert.equal((await api('POST', '/users', { session: humas, body: { nama: 'Sek Tanpa Email', role: 'sekretariat' } })).status, 400);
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

test('sekretariat rektor aktif juga hanya satu; akun lama dinonaktifkan dulu (riwayat tetap ada)', async () => {
  const tambah = await api('POST', '/users', { session: humas, body: { nama: 'Sekretariat Kedua', email: 'sek2@example.com', role: 'sekretariat' } });
  assert.equal(tambah.status, 409, tambah.body.message);
  assert.match(tambah.body.message, /Sekretariat Rektor yang aktif/);
  const imp = await api('POST', '/users/import', { session: humas, body: { dryRun: true, rows: [{ baris: 2, nama: 'Sek Impor', email: 'sek.impor@example.com', peran: 'Sekretariat Rektor' }] } });
  assert.equal(imp.body.data.hasil[0].ok, false);
  // Peserta/rektor tidak bisa dipindah menjadi sekretariat aktif selama sekretariat lain aktif
  const non = await api('POST', '/users', { session: humas, body: { nama: 'Sek Cadangan', email: 'sek3@example.com', role: 'sekretariat', status: 'Nonaktif' } });
  assert.equal(non.status, 201, non.body.message);
  assert.equal((await api('PATCH', `/users/${non.body.data.id}/status`, { session: humas, body: { status: 'Aktif' } })).status, 409);
  const [lama] = await query("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'sekretariat' AND u.status = 'Aktif'");
  await query("UPDATE users SET status = 'Nonaktif' WHERE id = ?", [lama.id]);
  assert.equal((await api('PATCH', `/users/${non.body.data.id}/status`, { session: humas, body: { status: 'Aktif' } })).status, 200);
  await query("UPDATE users SET status = 'Aktif' WHERE id = ?", [lama.id]);
  await query('DELETE FROM users WHERE id = ?', [non.body.data.id]);
});
