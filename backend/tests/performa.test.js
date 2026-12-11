/** Optimasi performa (hasil stress test A5): hash di worker thread, cache katalog, statistik satu kegiatan */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const bcryptjs = require('bcryptjs');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const hash = require('../src/utils/hash.util');

let humas;

before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(async () => {
  delete process.env.KATALOG_CACHE_MS;
  await hash.tutup();
  await teardown();
});

test('hash di worker thread: kompatibel dengan hash bcryptjs lama, salah/kosong ditolak, paralel', async () => {
  const lama = await bcryptjs.hash('rahasia123', 10);
  const baru = await hash.hash('rahasia123');
  assert.match(baru, /^\$2[ab]\$10\$/);
  assert.equal(await hash.compare('rahasia123', lama), true);
  assert.equal(await bcryptjs.compare('rahasia123', baru), true);
  assert.equal(await hash.compare('salah', baru), false);
  assert.equal(await hash.compare('rahasia123', null), false);
  const hasil = await Promise.all(Array.from({ length: 24 }, (_, i) => hash.compare(i % 2 ? 'rahasia123' : 'x', lama)));
  assert.deepEqual(hasil, Array.from({ length: 24 }, (_, i) => i % 2 === 1));
});

test('statistik detail (kueri LATERAL satu kegiatan) identik dengan statistik di daftar', async () => {
  const daftar = (await api('GET', '/workshops', { session: humas })).body.data;
  assert.ok(daftar.length > 5);
  const adaPeserta = daftar.filter((w) => w.pendaftar > 0);
  assert.ok(adaPeserta.length, 'seed harus memiliki kegiatan berpeserta');
  for (const w of daftar) {
    const d = (await api('GET', `/workshops/${w.slug}`, { session: humas })).body.data;
    for (const k of ['pendaftar', 'hadir', 'menungguVerifikasi', 'ditolak', 'belumAbsen', 'remaining']) {
      assert.equal(d[k], w[k], `${w.slug}.${k}`);
    }
  }
});

test('cache katalog: dipakai ulang antar permintaan, dibuang saat ada perubahan data lewat API', async () => {
  process.env.KATALOG_CACHE_MS = '60000';
  try {
    const awal = (await api('GET', '/workshops', { origin: null })).body.data;
    // Perubahan langsung di basis data (tanpa API) belum terlihat → bukti katalog dilayani dari cache
    await query("UPDATE workshops SET nama = CONCAT(nama, ' [ubah-sql]') WHERE id = ?", [awal[0].id]);
    const dariCache = (await api('GET', '/workshops', { origin: null })).body.data;
    assert.equal(dariCache[0].title, awal[0].title);

    // Perubahan lewat API membuang cache → kegiatan baru & perubahan SQL tadi langsung terlihat
    const dibuat = await api('POST', '/workshops', {
      session: humas,
      body: { nama: 'Uji Cache Katalog', jenis: 'Seminar', mode: 'online', tanggalMulai: '2031-03-01', tanggalSelesai: '2031-03-01', kuotaJenis: 'Terbatas', kuota: 10, status: 'publik', statusPendaftaran: 'dibuka' },
    });
    assert.equal(dibuat.status, 201, dibuat.body.message);
    const segar = (await api('GET', '/workshops', { origin: null })).body.data;
    assert.ok(segar.some((w) => w.slug === dibuat.body.data.slug), 'kegiatan baru tampil');
    assert.ok(segar.find((w) => w.id === awal[0].id).title.endsWith('[ubah-sql]'));

    // Data per pengguna tidak bocor antar permintaan walau objek dasar dari cache yang sama
    const tamu = segar.find((w) => w.slug === dibuat.body.data.slug);
    assert.ok(!('myRegistration' in tamu));
  } finally {
    process.env.KATALOG_CACHE_MS = '0';
  }
});
