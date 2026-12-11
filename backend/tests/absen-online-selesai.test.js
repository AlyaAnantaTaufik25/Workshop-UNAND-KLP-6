/**
 * Absensi kegiatan ONLINE:
 *  - tidak ada QR/kode; absensi dibuka saat kegiatan dinyatakan selesai (manual atau otomatis),
 *  - peserta mengisi form unggah bukti per sesi → langsung HADIR (tanpa verifikasi),
 *  - Humas/Mitra dapat melihat berkas bukti, dan menutup absensi secara manual (tidak tutup otomatis).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query } = require('./helpers');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const hariWIB = (offset) => new Date(Date.now() + 7 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
let w; let peserta; let humas;

const kosongkanPresensi = () => query(
  `DELETE a FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
   WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]
);
const presensiPeserta = () => query(
  `SELECT DATE_FORMAT(a.tanggal, '%Y-%m-%d') AS tanggal, a.status, a.method FROM attendances a JOIN registrations r ON r.id = a.registration_id
     JOIN users u ON u.id = r.user_id WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id' ORDER BY a.tanggal`, [w.id]
);
/** Kegiatan online 2 sesi (kemarin & hari ini) dengan status & status absensi tertentu */
const aturOnline = (status, statusPresensi) => query(
  `UPDATE workshops SET mode = 'online', status = ?, status_presensi = ?, tanggal_list = NULL,
     tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '00:00:00', waktu_selesai = '00:01:00' WHERE id = ?`,
  [status, statusPresensi, hariWIB(-1), hariWIB(0), w.id]
);
const unggah = (tanggal) => api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, tanggal, fileName: 'zoom.png', fileData: PNG } });

before(async () => {
  await setup();
  [w] = await query(
    `SELECT w.id, w.slug, w.partner_id, w.partner2_id FROM workshops w JOIN registrations r ON r.workshop_id = w.id JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status IN ('terdaftar', 'selesai') AND w.status <> 'dibatalkan' AND w.partner_id IS NOT NULL LIMIT 1`
  );
  assert.ok(w, 'seed punya kegiatan mitra yang diikuti peserta demo');
  await query("UPDATE registrations r JOIN users u ON u.id = r.user_id SET r.status = 'terdaftar' WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'", [w.id]);
  [peserta, humas] = await Promise.all(['peserta', 'humas'].map(loginAs));
});
after(teardown);

test('sebelum kegiatan selesai: tidak ada QR, absensi online belum dibuka', async () => {
  await aturOnline('berlangsung', 'ditutup');
  await kosongkanPresensi();
  const detail = await api('GET', `/workshops/${w.slug}`, { session: humas });
  assert.equal(detail.body.data.buktiOnline.dibuka, false);
  assert.equal(detail.body.data.absensiBisaDibuka, false);
  // Humas tidak bisa membuka absensi / membuat QR untuk kegiatan online
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: humas, body: { statusPresensi: 'dibuka' } })).status, 422);
  assert.equal((await api('POST', '/attendance/generate-qr', { session: humas, body: { workshopId: w.id } })).status, 422);
  const res = await unggah(hariWIB(0));
  assert.equal(res.status, 422);
  assert.equal(res.body.errors[0].state, 'not-open');
});

test('Humas dapat menyatakan kegiatan mitra bersama UNAND selesai → absensi online dibuka', async () => {
  if (w.partner2_id) return;
  await aturOnline('berlangsung', 'ditutup');
  const res = await api('PATCH', `/workshops/${w.id}/status`, { session: humas, body: { status: 'selesai' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.statusPresensi, 'dibuka');
});

test('dinyatakan selesai → absensi dibuka, form per sesi langsung hadir, berkas dapat dilihat Humas & Mitra', async () => {
  await aturOnline('berlangsung', 'ditutup');
  await kosongkanPresensi();
  // Kegiatan bermitra dinyatakan selesai oleh mitra penyelenggara
  const [akunPenyelenggara] = await query("SELECT email FROM users WHERE partner_id = ? AND status = 'Aktif' LIMIT 1", [w.partner_id]);
  const penyelenggara = await login(akunPenyelenggara.email);
  const selesai = await api('PUT', `/workshops/${w.id}`, { session: penyelenggara, body: { status: 'selesai' } });
  assert.equal(selesai.status, 200, selesai.body.message + ' ' + JSON.stringify(selesai.body.errors));
  assert.equal(selesai.body.data.statusPresensi, 'dibuka');
  const [notif] = await query(
    "SELECT n.deskripsi FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'peserta@unand.ac.id' AND n.judul = 'Absensi sudah dibuka' ORDER BY n.id DESC LIMIT 1"
  );
  assert.match(notif.deskripsi, /unggah bukti/);

  const detail = await api('GET', `/workshops/${w.slug}`, { session: peserta });
  assert.equal(detail.body.data.buktiOnline.dibuka, true);
  assert.deepEqual(detail.body.data.buktiOnline.sesi, [hariWIB(-1), hariWIB(0)]);

  // Sesi 1 lalu sesi 2: masing-masing langsung hadir, tanpa antrean verifikasi
  assert.equal((await unggah(hariWIB(-1))).status, 200);
  assert.equal((await unggah(hariWIB(0))).status, 200);
  assert.deepEqual((await presensiPeserta()).map((a) => [a.tanggal, a.status, a.method]), [[hariWIB(-1), 'hadir', 'upload'], [hariWIB(0), 'hadir', 'upload']]);
  // Sesi yang sudah hadir tidak diisi dua kali; sesi di luar jadwal ditolak
  assert.equal((await unggah(hariWIB(0))).status, 422);
  assert.equal((await unggah(hariWIB(5))).status, 400);
  // Check-in kode tidak berlaku untuk kegiatan online
  assert.equal((await api('POST', '/attendance/check-in', { session: peserta, body: { workshopId: w.slug, code: 'ABC' } })).status, 422);

  const adaFoto = (data) => (data.peserta || []).some((p) => p.fileUrl && /\.png$/.test(p.fileUrl));
  const humasView = await api('GET', `/workshops/${w.id}`, { session: humas });
  assert.ok(adaFoto(humasView.body.data), 'Humas melihat foto bukti');
  const [akunMitra] = await query("SELECT email FROM users WHERE partner_id = ? AND status = 'aktif' LIMIT 1", [w.partner_id]);
  if (akunMitra) {
    const mitra = await login(akunMitra.email);
    const mitraView = await api('GET', `/workshops/${w.id}`, { session: mitra });
    assert.equal(mitraView.status, 200, mitraView.body.message);
    assert.ok(adaFoto(mitraView.body.data), 'Mitra penyelenggara melihat foto bukti');
  }
});

test('absensi online tidak tutup otomatis; ditutup & dibuka lagi manual oleh penyelenggara', async () => {
  await aturOnline('selesai', 'dibuka');
  await kosongkanPresensi();
  const svc = require('../src/modules/workshops/workshops.service');
  await svc.closeExpiredAttendance();
  await api('GET', `/workshops/${w.slug}`, { session: peserta }); // detail juga tidak menutup otomatis
  assert.equal((await query('SELECT status_presensi FROM workshops WHERE id = ?', [w.id]))[0].status_presensi, 'dibuka');

  const tutup = await api('PUT', `/workshops/${w.id}`, { session: humas, body: { statusPresensi: 'ditutup' } });
  assert.equal(tutup.status, 200, tutup.body.message);
  const res = await unggah(hariWIB(0));
  assert.equal(res.status, 422);
  assert.equal(res.body.errors[0].state, 'closed');
  // Kegiatan selesai tetap terkunci untuk perubahan lain
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: humas, body: { nama: 'Ubah' } })).status, 422);

  const buka = await api('PUT', `/workshops/${w.id}`, { session: humas, body: { statusPresensi: 'dibuka' } });
  assert.equal(buka.status, 200, buka.body.message);
  assert.equal((await unggah(hariWIB(0))).status, 200);
});

test('scheduler: kegiatan online yang jadwalnya lewat otomatis selesai & absensinya dibuka', async () => {
  await aturOnline('berlangsung', 'ditutup');
  const svc = require('../src/modules/workshops/workshops.service');
  await svc.autoCompleteFinished();
  const [row] = await query('SELECT status, status_presensi FROM workshops WHERE id = ?', [w.id]);
  assert.equal(row.status, 'selesai');
  assert.equal(row.status_presensi, 'dibuka');
});
