/** Mitra baru langsung mendapat akun login dengan email instansi (email perusahaan) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query } = require('./helpers');

let humas;
before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(teardown);

test('tambah mitra: email wajib, akun instansi otomatis dibuat & bisa login', async () => {
  assert.equal((await api('POST', '/partners', { session: humas, body: { nama: 'PT Tanpa Email', jenis: 'Eksternal' } })).status, 400);
  assert.equal((await api('POST', '/partners', { session: humas, body: { nama: 'PT Dup', jenis: 'Eksternal', email: 'peserta@unand.ac.id' } })).status, 409);
  assert.equal((await query("SELECT id FROM partners WHERE nama = 'PT Dup'")).length, 0, 'tidak ada mitra setengah jadi');

  const res = await api('POST', '/partners', { session: humas, body: { nama: 'PT Contoh Abadi', jenis: 'Eksternal', email: 'Kontak@ContohAbadi.co.id' } });
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.email, 'kontak@contohabadi.co.id');
  assert.equal(res.body.data.jumlahAkunAktif, 1);
  assert.equal(res.body.data.akun[0].utama, true);
  assert.equal(res.body.data.kataSandiBawaan, 'password123');

  const sesi = await login('kontak@contohabadi.co.id');
  const me = await api('GET', '/auth/me', { session: sesi });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.partnerId, res.body.data.id);

  // Ganti email instansi → akun yang sama ikut pindah email (bukan akun baru)
  const [akunLama] = await query("SELECT id FROM users WHERE email = 'kontak@contohabadi.co.id'");
  const ubah = await api('PUT', `/partners/${res.body.data.id}`, { session: humas, body: { email: 'humas@contohabadi.co.id', penanggungJawab: 'Direktur Baru' } });
  assert.equal(ubah.status, 200, ubah.body.message);
  const [akunBaru] = await query("SELECT id, partner_id FROM users WHERE email = 'humas@contohabadi.co.id'");
  assert.equal(akunBaru.id, akunLama.id);
  assert.equal(akunBaru.partner_id, res.body.data.id);
});
