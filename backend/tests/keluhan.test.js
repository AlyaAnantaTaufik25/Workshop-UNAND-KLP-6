/**
 * Keluhan pengguna ke Humas: peserta melapor → Humas mendapat notifikasi & mengelola di halaman Keluhan
 * → tanggapan/status dikirim balik sebagai notifikasi ke pelapor.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let peserta; let humas; let keluhan;

before(async () => {
  await setup();
  [peserta, humas] = await Promise.all(['peserta', 'humas'].map(loginAs));
});
after(teardown);

test('peserta mengirim keluhan → tersimpan & seluruh Humas diberi notifikasi', async () => {
  assert.equal((await api('POST', '/keluhan', { session: peserta, body: { kategori: 'data-peserta', judul: 'abc', isi: 'pendek' } })).status, 400);
  const res = await api('POST', '/keluhan', { session: peserta, body: {
    kategori: 'data-peserta', judul: 'Nama saya salah ketik', isi: 'Nama seharusnya Nadia Amelia Putri, bukan Nadia Amelia.',
  } });
  assert.equal(res.status, 201, res.body.message);
  keluhan = res.body.data;
  assert.equal(keluhan.status, 'baru');
  assert.equal(keluhan.kategoriLabel, 'Data peserta keliru');
  assert.equal(keluhan.pelapor, undefined, 'pelapor tidak melihat data kontak lengkap');
  const [n] = await query("SELECT id FROM notifications WHERE role_code = 'humas' AND judul = 'Keluhan Baru' AND link = ?", [`/humas/keluhan?id=${keluhan.id}`]);
  assert.ok(n, 'Humas diberi tahu');
  const saya = await api('GET', '/keluhan/saya', { session: peserta });
  assert.ok(saya.body.data.some((k) => k.id === keluhan.id));
});

test('hanya Humas yang dapat melihat daftar & menanggapi; peserta tidak', async () => {
  assert.equal((await api('GET', '/keluhan', { session: peserta })).status, 403);
  assert.equal((await api('PATCH', `/keluhan/${keluhan.id}`, { session: peserta, body: { status: 'selesai' } })).status, 403);
  assert.equal((await api('POST', '/keluhan', { session: humas, body: { judul: 'Humas lapor', isi: 'Humas tidak melapor ke diri sendiri' } })).status, 403);
  const daftar = await api('GET', '/keluhan?status=baru', { session: humas });
  assert.equal(daftar.status, 200);
  const item = daftar.body.data.items.find((k) => k.id === keluhan.id);
  assert.ok(item);
  assert.equal(item.pelapor.nim, '2111522017');
  assert.ok(daftar.body.data.ringkasan.baru >= 1);
});

test('Humas menanggapi → pelapor diberi notifikasi; selesai wajib bertanggapan', async () => {
  const [lain] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  // Tidak bisa langsung selesai tanpa tanggapan
  assert.equal((await api('PATCH', `/keluhan/${keluhan.id}`, { session: humas, body: { status: 'selesai' } })).status, 400);
  const proses = await api('PATCH', `/keluhan/${keluhan.id}`, { session: humas, body: { status: 'diproses' } });
  assert.equal(proses.status, 200, proses.body.message);
  const selesai = await api('PATCH', `/keluhan/${keluhan.id}`, { session: humas, body: { status: 'selesai', tanggapan: 'Nama sudah diperbaiki.' } });
  assert.equal(selesai.status, 200, selesai.body.message);
  assert.equal(selesai.body.data.status, 'selesai');
  assert.equal(selesai.body.data.tanggapan, 'Nama sudah diperbaiki.');
  const notif = await query('SELECT judul FROM notifications WHERE user_id = ? AND judul LIKE ? ORDER BY id', [lain.id, '%Keluhan Anda%']);
  assert.deepEqual(notif.map((n) => n.judul), ['Keluhan Anda Sedang Diproses', 'Keluhan Anda Selesai Ditangani']);
  const saya = await api('GET', `/keluhan/${keluhan.id}`, { session: peserta });
  assert.equal(saya.body.data.tanggapan, 'Nama sudah diperbaiki.');
});
