/**
 * Data gedung & ruangan (temuan uji HM-14, HM-15):
 *  - nama gedung/ruangan kosong ditolak dengan pesan yang jelas (tambah & ubah)
 *  - ruangan yang masih dipakai kegiatan tidak dapat dihapus
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let humas;

before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(teardown);

test('HM-14: tambah ruangan tanpa nama ruangan ditolak dengan pesan', async () => {
  const res = await api('POST', '/locations', { session: humas, body: { gedung: 'Gedung Uji', ruangan: '  ' } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /ruangan/i);
});

test('HM-14: mengosongkan nama ruangan saat edit ditolak; data lama tetap', async () => {
  const buat = await api('POST', '/locations', { session: humas, body: { gedung: 'Gedung Uji', ruangan: 'R.101', lokasi: 'Kampus', lat: '-0.91', lng: '100.46', radius: 50 } });
  assert.equal(buat.status, 201);
  const id = buat.body.data.id;
  const res = await api('PUT', `/locations/${id}`, { session: humas, body: { gedung: 'Gedung Uji', ruangan: '' } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /Nama ruangan wajib diisi/);
  const [row] = await query('SELECT ruangan FROM locations WHERE id = ?', [id]);
  assert.equal(row.ruangan, 'R.101');
});

test('HM-15: ruangan yang dipakai kegiatan tidak dapat dihapus; yang tidak dipakai bisa', async () => {
  const [dipakai] = await query('SELECT location_id AS id FROM workshops WHERE location_id IS NOT NULL LIMIT 1');
  assert.ok(dipakai, 'seed memiliki kegiatan dengan ruangan');
  const tolak = await api('DELETE', `/locations/${dipakai.id}`, { session: humas });
  assert.equal(tolak.status, 409);
  assert.match(tolak.body.message, /masih dipakai oleh \d+ kegiatan/);
  const [masih] = await query('SELECT id FROM locations WHERE id = ?', [dipakai.id]);
  assert.ok(masih, 'ruangan tetap ada');

  const buat = await api('POST', '/locations', { session: humas, body: { gedung: 'Gedung Kosong', ruangan: 'R.1' } });
  const hapus = await api('DELETE', `/locations/${buat.body.data.id}`, { session: humas });
  assert.equal(hapus.status, 200);
});

test('daftar ruangan menyertakan jumlah kegiatan pemakai', async () => {
  const res = await api('GET', '/locations');
  assert.ok(res.body.data.some((l) => l.jumlahKegiatan > 0));
});
