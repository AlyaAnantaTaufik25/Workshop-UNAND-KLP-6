/**
 * Pencegahan kegiatan ganda (insiden "Seminar IoT" 13 Des 2026):
 *  - kegiatan berjudul & bertanggal sama dari pembuat yang sama dalam 10 menit → ditolak (409),
 *    meski modenya diganti (offline → online) agar lolos bentrok ruangan;
 *  - bila kegiatan sudah tersimpan tetapi detail gagal dimuat, permintaan tetap berhasil (201)
 *    sehingga pengguna tidak terdorong menyimpan ulang.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const service = require('../src/modules/workshops/workshops.service');

let humas; let mitra;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  mitra = await loginAs('mitra');
});
after(teardown);

const kegiatan = (extra = {}) => ({
  nama: 'Seminar IoT Uji Ganda', jenis: 'Seminar', mode: 'offline',
  tanggalMulai: '2030-04-10', tanggalSelesai: '2030-04-10', status: 'publik', ...extra,
});

test('Humas menyimpan ulang kegiatan yang sama → ditolak, walau mode diganti ke online', async () => {
  const pertama = await api('POST', '/workshops', { session: humas, body: kegiatan() });
  assert.equal(pertama.status, 201, pertama.body.message);

  const ulang = await api('POST', '/workshops', { session: humas, body: kegiatan({ mode: 'online' }) });
  assert.equal(ulang.status, 409, ulang.body.message);
  assert.match(ulang.body.message, /baru saja Anda simpan/);
  assert.equal(ulang.body.errors[0].slug, pertama.body.data.slug);

  const baris = await query('SELECT id FROM workshops WHERE nama = ?', ['Seminar IoT Uji Ganda']);
  assert.equal(baris.length, 1, 'hanya satu kegiatan tersimpan');
});

test('nama sama dengan kegiatan lain yang masih aktif ditolak, walau beda tanggal & beda pembuat', async () => {
  // beda tanggal
  const lain = await api('POST', '/workshops', { session: humas, body: kegiatan({ nama: '  seminar iot   UJI ganda ', tanggalMulai: '2030-04-17', tanggalSelesai: '2030-04-17' }) });
  assert.equal(lain.status, 409, lain.body.message);
  assert.match(lain.body.message, /sudah dipakai kegiatan lain yang masih aktif/);
  // pembuat lain (mitra) → ditolak tanpa membocorkan detail kegiatan lain
  const m = await api('POST', '/workshops', { session: mitra, body: { nama: 'Seminar IoT Uji Ganda', jenis: 'Seminar', mode: 'online', tanggalMulai: '2030-06-01', tanggalSelesai: '2030-06-01' } });
  assert.equal(m.status, 409, m.body.message);
  assert.doesNotMatch(m.body.message, /status|mulai 20/);
});

test('mengganti nama menjadi nama kegiatan aktif lain ditolak; nama kegiatan selesai boleh dipakai ulang', async () => {
  const b = await api('POST', '/workshops', { session: humas, body: kegiatan({ nama: 'Kegiatan Rename Uji', tanggalMulai: '2030-07-01', tanggalSelesai: '2030-07-01' }) });
  assert.equal(b.status, 201, b.body.message);
  const ganti = await api('PUT', `/workshops/${b.body.data.id}`, { session: humas, body: { nama: 'Seminar IoT Uji Ganda' } });
  assert.equal(ganti.status, 409, ganti.body.message);
  // simpan ulang tanpa mengganti nama tetap boleh
  const tetap = await api('PUT', `/workshops/${b.body.data.id}`, { session: humas, body: { nama: 'Kegiatan Rename Uji', tema: 'Tema baru' } });
  assert.equal(tetap.status, 200, tetap.body.message);

  await query("UPDATE workshops SET status = 'selesai' WHERE slug = 'kegiatan-rename-uji'");
  const ulang = await api('POST', '/workshops', { session: humas, body: kegiatan({ nama: 'Kegiatan Rename Uji', tanggalMulai: '2031-07-01', tanggalSelesai: '2031-07-01' }) });
  assert.equal(ulang.status, 201, 'nama kegiatan yang sudah selesai boleh dipakai lagi');
});

test('jadwal ruangan bentrok ditolak saat membuat, mengedit, dan mengaktifkan lagi kegiatan', async () => {
  const [lok] = await query('SELECT id FROM locations ORDER BY id LIMIT 1');
  const offline = (nama, extra = {}) => kegiatan({ nama, mode: 'offline', locationId: lok.id, tanggalMulai: '2030-08-05', tanggalSelesai: '2030-08-05', waktuMulai: '09:00', waktuSelesai: '12:00', ...extra });
  const a = await api('POST', '/workshops', { session: humas, body: offline('Ruang Uji A') });
  assert.equal(a.status, 201, a.body.message);
  // buat: jam beririsan di ruangan sama
  const b = await api('POST', '/workshops', { session: humas, body: offline('Ruang Uji B', { waktuMulai: '11:00', waktuSelesai: '13:00' }) });
  assert.equal(b.status, 409, b.body.message);
  // edit: kegiatan lain dipindah ke jam yang bentrok
  const c = await api('POST', '/workshops', { session: humas, body: offline('Ruang Uji C', { waktuMulai: '13:00', waktuSelesai: '15:00' }) });
  assert.equal(c.status, 201, c.body.message);
  const geser = await api('PUT', `/workshops/${c.body.data.id}`, { session: humas, body: { waktuMulai: '10:00', waktuSelesai: '11:00' } });
  assert.equal(geser.status, 409, geser.body.message);
  // aktifkan lagi: kegiatan dibatalkan (ruangan dilepas) → ruangan dipakai kegiatan lain → tidak bisa dipublikasikan ulang
  await query("UPDATE workshops SET status = 'dibatalkan' WHERE id = ?", [a.body.data.id]);
  const d = await api('POST', '/workshops', { session: humas, body: offline('Ruang Uji D') });
  assert.equal(d.status, 201, d.body.message);
  const hidup = await api('PUT', `/workshops/${a.body.data.id}`, { session: humas, body: { status: 'publik' } });
  assert.equal(hidup.status, 409, hidup.body.message);
});

test('pembatasan yang sama berlaku untuk kegiatan buatan mitra', async () => {
  const body = { nama: 'Pelatihan Mitra Uji Ganda', jenis: 'Workshop', mode: 'online', tanggalMulai: '2030-05-02', tanggalSelesai: '2030-05-02' };
  assert.equal((await api('POST', '/workshops', { session: mitra, body })).status, 201);
  const ulang = await api('POST', '/workshops', { session: mitra, body });
  assert.equal(ulang.status, 409, ulang.body.message);
});

test('kegiatan tersimpan tetapi detail gagal dimuat → tetap 201, bukan "Terjadi kesalahan pada server"', async () => {
  const asli = service.detail;
  service.detail = async () => { throw new Error('simulasi: query detail tidak didukung server basis data'); };
  try {
    const res = await api('POST', '/workshops', { session: humas, body: kegiatan({ nama: 'Kegiatan Detail Gagal' }) });
    assert.equal(res.status, 201, res.body.message);
    assert.equal(res.body.data.slug, 'kegiatan-detail-gagal');
    assert.equal(res.body.data.detailTertunda, true);
  } finally {
    service.detail = asli;
  }
  const [row] = await query('SELECT status FROM workshops WHERE slug = ?', ['kegiatan-detail-gagal']);
  assert.equal(row.status, 'publik');
  const log = await query("SELECT id FROM audit_logs WHERE action = 'workshop.create' AND description LIKE ?", ['%Kegiatan Detail Gagal%']);
  assert.equal(log.length, 1, 'audit tetap tercatat');
});
