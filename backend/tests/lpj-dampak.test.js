/** Dokumentasi foto kegiatan (LPJ) & dashboard dampak mitra */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query } = require('./helpers');

// PNG 1×1 piksel
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let humas;
let mitra;
let milikMitra;
let bukanMitra;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  mitra = await login('mitra@unand.ac.id');
  const [[u]] = [await query("SELECT partner_id FROM users WHERE email = 'mitra@unand.ac.id'")];
  [milikMitra] = await query("SELECT id, nama FROM workshops WHERE partner_id = ? AND status = 'selesai' LIMIT 1", [u.partner_id]);
  [bukanMitra] = await query("SELECT id FROM workshops WHERE (partner_id IS NULL OR partner_id <> ?) AND (partner2_id IS NULL OR partner2_id <> ?) AND status IN ('publik','selesai') LIMIT 1", [u.partner_id, u.partner_id]);
});
after(async () => {
  // Bersihkan berkas foto uji dari folder unggahan
  const storage = require('../src/services/storage.service');
  for (const f of await query('SELECT file_path FROM workshop_photos')) storage.removeFile(f.file_path);
  await teardown();
});

test('dokumentasi: humas & mitra mengunggah foto, validasi berkas, hak hapus', async () => {
  const url = `/workshops/${milikMitra.id}/dokumentasi`;
  const a = await api('POST', url, { session: humas, body: { foto: PNG, keterangan: 'Pembukaan' } });
  assert.equal(a.status, 201, a.body.message);
  assert.equal(a.body.data.length, 1);
  assert.equal(a.body.data[0].keterangan, 'Pembukaan');

  const b = await api('POST', url, { session: mitra, body: { foto: PNG, keterangan: 'Sesi diskusi' } });
  assert.equal(b.status, 201, b.body.message);
  const daftarMitra = (await api('GET', url, { session: mitra })).body.data;
  assert.equal(daftarMitra.length, 2);
  assert.deepEqual(daftarMitra.map((f) => f.bisaHapus), [false, true], 'mitra hanya menghapus fotonya sendiri');

  // Bukan gambar / PDF ditolak
  assert.equal((await api('POST', url, { session: humas, body: { foto: 'data:application/pdf;base64,JVBERi0=' } })).status, 400);
  assert.equal((await api('POST', url, { session: humas, body: { foto: 'bukan-data-url' } })).status, 400);

  // Mitra tidak boleh menghapus foto Humas, dan tidak bisa mengakses kegiatan instansi lain
  assert.equal((await api('DELETE', `${url}/${daftarMitra[0].id}`, { session: mitra })).status, 403);
  assert.equal((await api('GET', `/workshops/${bukanMitra.id}/dokumentasi`, { session: mitra })).status, 403);
  const peserta = await login('peserta@unand.ac.id').catch(() => null);
  if (peserta) assert.equal((await api('GET', url, { session: peserta })).status, 403);

  // Foto masuk PDF LPJ (berkas jadi lebih besar dari tanpa foto) — cukup cek PDF valid & nama berkas LPJ
  const pdf = await api('GET', `/workshops/${milikMitra.id}/laporan.pdf`, { session: humas });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  assert.match(pdf.headers.get('x-filename'), /^LPJ_Kegiatan_/);

  // Humas menghapus foto mana pun
  const hapus = await api('DELETE', `${url}/${daftarMitra[1].id}`, { session: humas });
  assert.equal(hapus.status, 200);
  assert.equal(hapus.body.data.length, 1);
});

test('dashboard dampak mitra: kehadiran vs pendaftar, rating, asal peserta — hanya kegiatan instansinya', async () => {
  const res = await api('GET', '/reports/dampak', { session: mitra });
  assert.equal(res.status, 200, res.body.message);
  const d = res.body.data;
  assert.ok(d.ringkasan.kegiatan > 0);
  assert.ok(d.ringkasan.pendaftar >= d.ringkasan.hadir);
  assert.equal(d.ringkasan.tingkatKehadiran, Math.round((d.ringkasan.hadir / d.ringkasan.pendaftar) * 100));
  assert.ok(d.kegiatan.length <= 10);
  for (const k of d.kegiatan) assert.ok(k.hadir <= k.pendaftar);
  assert.deepEqual(d.distribusiRating.map((x) => x.bintang), [5, 4, 3, 2, 1]);
  assert.equal(d.asalPeserta.jenis.reduce((n, x) => n + x.jumlah, 0), d.ringkasan.pesertaUnik);

  // Kegiatan instansi lain tidak terhitung
  const [[{ n }]] = [await query(
    `SELECT COUNT(*) AS n FROM workshops w JOIN users u ON u.email = 'mitra@unand.ac.id'
      WHERE (w.partner_id = u.partner_id OR w.partner2_id = u.partner_id) AND w.status NOT IN ('draft','diajukan','ditolak','dibatalkan')`
  )];
  assert.equal(d.ringkasan.kegiatan, Number(n));

  // Ulasan masuk ke rata-rata & sebaran
  const [reg] = await query("SELECT r.user_id FROM registrations r WHERE r.workshop_id = ? AND r.status IN ('terdaftar','selesai') LIMIT 2", [milikMitra.id]);
  await query('INSERT INTO workshop_reviews (workshop_id, user_id, rating) VALUES (?, ?, 4)', [milikMitra.id, reg.user_id]);
  const lagi = (await api('GET', '/reports/dampak', { session: mitra })).body.data;
  assert.equal(lagi.ringkasan.totalUlasan, d.ringkasan.totalUlasan + 1);
  assert.equal(lagi.distribusiRating.find((x) => x.bintang === 4).jumlah, d.distribusiRating.find((x) => x.bintang === 4).jumlah + 1);
  assert.ok(lagi.ringkasan.rataRating >= 1 && lagi.ringkasan.rataRating <= 5);

  // Humas melihat semua (atau satu mitra lewat ?partnerId)
  const semua = (await api('GET', '/reports/dampak', { session: humas })).body.data;
  assert.ok(semua.ringkasan.kegiatan >= d.ringkasan.kegiatan);
});

test('dokumentasi API: OpenAPI dibangkitkan dari seluruh rute, lengkap dengan hak akses', async () => {
  const res = await api('GET', '/openapi.json');
  assert.equal(res.status, 200);
  const spec = res.body;
  assert.equal(spec.openapi, '3.0.3');
  const { kumpulkan } = require('../src/docs/openapi');
  const jumlahRute = kumpulkan(require('../src/routes/api.routes')).length;
  const ops = Object.values(spec.paths).flatMap((p) => Object.values(p));
  assert.equal(ops.length, jumlahRute, 'setiap rute terdokumentasi');
  const dampak = spec.paths['/reports/dampak'].get;
  assert.ok(dampak.security, 'rute ber-autentikasi ditandai');
  assert.match(dampak.description, /mitra/);
  assert.ok(!spec.paths['/workshops'].get.security, 'katalog publik');
  assert.ok(spec.paths['/workshops/{id}'], 'parameter path gaya OpenAPI');
});
