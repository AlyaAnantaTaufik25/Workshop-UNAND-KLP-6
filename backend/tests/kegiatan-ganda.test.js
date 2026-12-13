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

test('judul sama di tanggal lain tetap boleh dibuat', async () => {
  const lain = await api('POST', '/workshops', { session: humas, body: kegiatan({ tanggalMulai: '2030-04-17', tanggalSelesai: '2030-04-17' }) });
  assert.equal(lain.status, 201, lain.body.message);
  assert.equal(lain.body.data.slug, 'seminar-iot-uji-ganda-2');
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
