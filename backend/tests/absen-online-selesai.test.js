/** Absensi kegiatan ONLINE: unggah bukti selama absensi dibuka Humas, tutup otomatis tepat pada jam selesai kegiatan */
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
/** Atur kegiatan online pada hari `tanggal` dengan jam selesai `selesai`, absensi dibuka Humas */
const aturOnline = (tanggal, selesai, statusPresensi = 'dibuka') => query(
  `UPDATE workshops SET mode = 'online', status = 'berlangsung', status_presensi = ?, tanggal_list = NULL,
     tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '00:00:00', waktu_selesai = ? WHERE id = ?`,
  [statusPresensi, tanggal, tanggal, selesai, w.id]
);
const unggah = () => api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'zoom.png', fileData: PNG } });

before(async () => {
  await setup();
  [w] = await query(
    `SELECT w.id, w.slug, w.partner_id FROM workshops w JOIN registrations r ON r.workshop_id = w.id JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status IN ('terdaftar', 'selesai') AND w.status <> 'dibatalkan' AND w.partner_id IS NOT NULL LIMIT 1`
  );
  assert.ok(w, 'seed punya kegiatan mitra yang diikuti peserta demo');
  await query("UPDATE registrations r JOIN users u ON u.id = r.user_id SET r.status = 'terdaftar' WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'", [w.id]);
  [peserta, humas] = await Promise.all(['peserta', 'humas'].map(loginAs));
});
after(teardown);

test('sebelum jam selesai: bukti masuk antrean verifikasi + notifikasi Humas/Mitra, foto dapat dilihat', async () => {
  await aturOnline(hariWIB(0), '23:59:59');
  await kosongkanPresensi();
  const detail = await api('GET', `/workshops/${w.slug}`, { session: peserta });
  assert.equal(detail.body.data.buktiOnline.dibuka, true);

  await query("DELETE FROM notifications WHERE judul = 'Bukti presensi online baru'");
  const res = await unggah();
  assert.equal(res.status, 200, res.body.message);
  const [att] = await query(
    `SELECT a.status, a.method FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
     WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]
  );
  assert.equal(att.status, 'pending');
  assert.equal(att.method, 'upload');

  const notif = await query("SELECT role_code, user_id FROM notifications WHERE judul = 'Bukti presensi online baru'");
  assert.ok(notif.some((n) => n.role_code === 'humas'), 'Humas diberi tahu');
  const [mitraUser] = await query("SELECT id FROM users WHERE partner_id = ? LIMIT 1", [w.partner_id]);
  if (mitraUser) assert.ok(notif.some((n) => n.role_code === 'mitra' || n.user_id === mitraUser.id), 'Mitra pemilik kegiatan diberi tahu');

  // Humas & mitra penyelenggara sama-sama menerima URL foto bukti (untuk pratinjau foto)
  const adaFoto = (data) => (data.peserta || []).some((p) => p.fileUrl && /\.png$/.test(p.fileUrl));
  const humasView = await api('GET', `/workshops/${w.id}`, { session: humas });
  assert.ok(adaFoto(humasView.body.data), 'Humas melihat foto bukti');
  assert.ok(humasView.body.data.menungguVerifikasi >= 1);
  const [akunMitra] = await query("SELECT email FROM users WHERE partner_id = ? AND status = 'aktif' LIMIT 1", [w.partner_id]);
  if (akunMitra) {
    const mitra = await login(akunMitra.email);
    const mitraView = await api('GET', `/workshops/${w.id}`, { session: mitra });
    assert.equal(mitraView.status, 200, mitraView.body.message);
    assert.ok(adaFoto(mitraView.body.data), 'Mitra penyelenggara melihat foto bukti');
  }

  assert.equal((await unggah()).status, 422, 'tidak bisa mengirim dua kali');
});

test('jam selesai kegiatan sudah lewat → absensi online ditolak (tutup otomatis)', async () => {
  await aturOnline(hariWIB(-1), '12:00:00');
  await kosongkanPresensi();
  const detail = await api('GET', `/workshops/${w.slug}`, { session: peserta });
  assert.equal(detail.body.data.buktiOnline.dibuka, false);
  const res = await unggah();
  assert.equal(res.status, 422);
  assert.equal(res.body.errors[0].state, 'closed');
});

test('scheduler menutup absensi online yang jam selesainya sudah lewat', async () => {
  await aturOnline(hariWIB(-1), '12:00:00');
  const svc = require('../src/modules/workshops/workshops.service');
  assert.ok((await svc.closeExpiredOnlineAttendance()) >= 1);
  const [row] = await query('SELECT status_presensi FROM workshops WHERE id = ?', [w.id]);
  assert.equal(row.status_presensi, 'ditutup');

  // Kegiatan yang masih berlangsung tidak ikut ditutup
  await aturOnline(hariWIB(0), '23:59:59');
  await svc.closeExpiredOnlineAttendance();
  const [masih] = await query('SELECT status_presensi FROM workshops WHERE id = ?', [w.id]);
  assert.equal(masih.status_presensi, 'dibuka');
});

test('kegiatan selesai: tidak ada lagi absensi susulan setelah jam selesai', async () => {
  await query(
    `UPDATE workshops SET mode = 'online', status = 'selesai', status_presensi = 'ditutup', tanggal_list = NULL,
       tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '09:00:00', waktu_selesai = '12:00:00' WHERE id = ?`,
    [hariWIB(-1), hariWIB(-1), w.id]
  );
  await kosongkanPresensi();
  const res = await unggah();
  assert.equal(res.status, 422);
});
