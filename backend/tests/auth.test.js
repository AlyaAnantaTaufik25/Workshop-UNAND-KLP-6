/** Autentikasi & keamanan: sesi cookie httpOnly, penguncian login, CSRF, audit */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, login, query, PASSWORD } = require('./helpers');

before(setup);
after(teardown);

test('login berhasil memasang cookie sesi httpOnly & SameSite=Lax', async () => {
  const res = await api('POST', '/auth/login', { body: { email: 'humas@unand.ac.id', password: PASSWORD } });
  assert.equal(res.status, 200);
  const cookie = res.headers.get('set-cookie');
  assert.match(cookie, /wu_session=/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.equal(res.body.data.user.role, 'humas');
});

test('cookie sesi dipakai untuk endpoint terlindungi; tanpa sesi ditolak 401', async () => {
  const session = await login('humas@unand.ac.id');
  assert.equal((await api('GET', '/auth/me', { session })).status, 200);
  assert.equal((await api('GET', '/auth/me')).status, 401);
});

test('/auth/session tidak memberi 401 saat belum masuk', async () => {
  const res = await api('GET', '/auth/session');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user, null);
});

test('akun dikunci 15 menit setelah 5 kali kata sandi salah — kata sandi benar pun ditolak', async () => {
  const email = 'sekretariat@unand.ac.id';
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await api('POST', '/auth/login', { body: { email, password: 'salah-sekali' } })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 429]);
  const locked = await api('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(locked.status, 429);
  assert.match(locked.body.message, /dikunci sementara/);
  const [row] = await query("SELECT login_locked_until > NOW() AS locked FROM users WHERE email = ?", [email]);
  assert.equal(Number(row.locked), 1);
});

test('peringatan sisa percobaan muncul sebelum penguncian', async () => {
  const email = 'rektor@unand.ac.id';
  let last;
  for (let i = 0; i < 3; i++) last = await api('POST', '/auth/login', { body: { email, password: 'keliru' } });
  assert.match(last.body.message, /Sisa 2 percobaan/);
  // Login benar mengatur ulang hitungan kegagalan
  await login(email);
  const [row] = await query('SELECT login_failed_count AS n FROM users WHERE email = ?', [email]);
  assert.equal(Number(row.n), 0);
});

test('permintaan pengubah data dari situs lain ditolak (CSRF)', async () => {
  const session = await login('humas@unand.ac.id');
  const res = await api('PUT', '/auth/me', { session, origin: 'https://situs-jahat.example', body: { nama: 'Diretas' } });
  assert.equal(res.status, 403);
  const [u] = await query("SELECT nama FROM users WHERE email = 'humas@unand.ac.id'");
  assert.notEqual(u.nama, 'Diretas');
});

test('login, kegagalan, dan penguncian tercatat di audit log', async () => {
  const rows = await query("SELECT action FROM audit_logs WHERE action LIKE 'auth.%'");
  const actions = new Set(rows.map((r) => r.action));
  for (const a of ['auth.login', 'auth.login_failed', 'auth.login_locked', 'auth.login_blocked']) assert.ok(actions.has(a), `audit ${a}`);
  // Log audit hanya dicatat internal — tidak ada lagi endpoint untuk membacanya
  const humas = await login('humas@unand.ac.id');
  assert.equal((await api('GET', '/audit-logs', { session: humas })).status, 404);
});

test('logout menghapus cookie sesi', async () => {
  const session = await login('mitra@unand.ac.id');
  const res = await api('POST', '/auth/logout', { session });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('set-cookie'), /wu_session=;/);
});

test('lupa kata sandi: permintaan reset masuk ke notifikasi Humas, tidak membocorkan email, maks. sekali sehari', async () => {
  assert.equal((await api('POST', '/auth/password-reset-request', { body: { email: 'bukan-email' } })).status, 400);
  const asing = await api('POST', '/auth/password-reset-request', { body: { email: 'tidak.ada@example.com' } });
  assert.equal(asing.status, 200);
  const ada = await api('POST', '/auth/password-reset-request', { body: { email: '2111522017' } });
  assert.equal(ada.status, 200);
  assert.equal(ada.body.data.pesan, asing.body.data.pesan, 'jawaban sama untuk email terdaftar & tidak terdaftar');
  const notif = await query("SELECT deskripsi, link FROM notifications WHERE role_code = 'humas' AND judul = 'Permintaan Reset Kata Sandi' ORDER BY id DESC");
  assert.equal(notif.length, 1);
  assert.match(notif[0].deskripsi, /NIM 2111522017/);
  assert.match(notif[0].link, /kelola-pengguna\?q=/);
  await api('POST', '/auth/password-reset-request', { body: { email: '2111522017' } });
  const lagi = await query("SELECT id FROM notifications WHERE role_code = 'humas' AND judul = 'Permintaan Reset Kata Sandi'");
  assert.equal(lagi.length, 1, 'tidak mengirim ulang dalam 24 jam');
});

test('peserta (mahasiswa) masuk memakai NIM, bukan email', async () => {
  const nim = await api('POST', '/auth/login', { body: { email: '2111522017', password: PASSWORD } });
  assert.equal(nim.status, 200, nim.body.message);
  assert.equal(nim.body.data.user.nim, '2111522017');
  assert.equal(nim.body.data.user.jenis, 'Mahasiswa');
  const identitas = await api('POST', '/auth/login', { body: { identitas: '2111522017', password: PASSWORD } });
  assert.equal(identitas.status, 200, 'klien baru boleh mengirim field identitas');
  const email = await api('POST', '/auth/login', { body: { email: 'peserta@unand.ac.id', password: PASSWORD } });
  assert.equal(email.status, 401);
  assert.match(email.body.message, /NIM/);
  const salah = await api('POST', '/auth/login', { body: { email: '2111522099', password: PASSWORD } });
  assert.equal(salah.status, 401);
  assert.match(salah.body.message, /Email\/NIM atau kata sandi salah/);
  // Peran lain tetap memakai email
  assert.equal((await api('POST', '/auth/login', { body: { email: 'humas@unand.ac.id', password: PASSWORD } })).status, 200);
});

test('uji coba: daftar akun per peran untuk halaman login (tanpa kata sandi)', async () => {
  // .env server publik mematikan fitur ini (DEMO_LOGIN=false); tes menyalakannya sendiri
  process.env.DEMO_LOGIN = 'true';
  const pes = await api('GET', '/auth/akun-demo?role=peserta&q=Nadia');
  assert.equal(pes.status, 200);
  assert.equal(pes.body.data.aktif, true);
  const nadia = pes.body.data.items.find((a) => a.identitas === '2111522017');
  assert.ok(nadia, 'peserta ditampilkan dengan NIM');
  assert.deepEqual(Object.keys(nadia).sort(), ['id', 'identitas', 'keterangan', 'nama']);
  const mitra = await api('GET', '/auth/akun-demo?role=mitra');
  assert.ok(mitra.body.data.items.some((a) => a.identitas === 'mitra@unand.ac.id' && a.keterangan));
  assert.equal((await api('GET', '/auth/akun-demo?role=admin')).status, 400);
  process.env.DEMO_LOGIN = 'false';
  try {
    const mati = await api('GET', '/auth/akun-demo?role=peserta');
    assert.equal(mati.body.data.aktif, false);
    assert.equal(mati.body.data.items.length, 0);
  } finally { delete process.env.DEMO_LOGIN; }
});
