/** Kegiatan ONLINE selesai → peserta mengisi absensi dengan unggah bukti, masuk ke verifikasi Humas & Mitra */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const hariWIB = (offset) => new Date(Date.now() + 7 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
let w; let peserta; let humas;

const kosongkanPresensi = () => query(
  `DELETE a FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
   WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]
);
/** Jadikan kegiatan online yang sudah selesai `hariLalu` hari yang lalu (presensi live sudah ditutup) */
const selesaiOnline = (hariLalu) => query(
  `UPDATE workshops SET mode = 'online', status = 'selesai', status_presensi = 'ditutup', tanggal_list = NULL,
     tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '09:00:00', waktu_selesai = '12:00:00' WHERE id = ?`,
  [hariWIB(-hariLalu), hariWIB(-hariLalu), w.id]
);

before(async () => {
  await setup();
  [w] = await query(
    `SELECT w.id, w.slug, w.partner_id FROM workshops w JOIN registrations r ON r.workshop_id = w.id JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status IN ('terdaftar', 'selesai') AND w.status <> 'dibatalkan' AND w.partner_id IS NOT NULL LIMIT 1`
  );
  assert.ok(w, 'seed punya kegiatan mitra yang diikuti peserta demo');
  await query("UPDATE registrations r JOIN users u ON u.id = r.user_id SET r.status = 'selesai' WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'", [w.id]);
  [peserta, humas] = await Promise.all(['peserta', 'humas'].map(loginAs));
});
after(teardown);

test('kegiatan online baru selesai: jendela absensi terbuka & bukti masuk antrean verifikasi + notifikasi Humas/Mitra', async () => {
  await selesaiOnline(1);
  await kosongkanPresensi();
  const detail = await api('GET', `/workshops/${w.slug}`, { session: peserta });
  assert.equal(detail.body.data.buktiOnline.dibuka, true);
  assert.equal(detail.body.data.buktiOnline.tanggal, hariWIB(-1));

  await query("DELETE FROM notifications WHERE judul = 'Bukti presensi online baru'");
  const res = await api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'zoom.png', fileData: PNG } });
  assert.equal(res.status, 200, res.body.message);
  const [att] = await query(
    `SELECT a.status, a.method, a.tanggal FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
     WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]
  );
  assert.equal(att.status, 'pending');
  assert.equal(att.method, 'upload');

  const notif = await query("SELECT role_code, user_id FROM notifications WHERE judul = 'Bukti presensi online baru'");
  // Kegiatan bermitra: presensi dikelola mitra, jadi mitra (bukan Humas) yang diberi tahu
  assert.ok(!notif.some((n) => n.role_code === 'humas'), 'Humas tidak perlu memverifikasi kegiatan bermitra');
  const [mitra] = await query("SELECT id FROM users WHERE partner_id = ? LIMIT 1", [w.partner_id]);
  if (mitra) assert.ok(notif.some((n) => n.role_code === 'mitra' || n.user_id === mitra.id), 'Mitra pemilik kegiatan diberi tahu');

  // Humas tetap dapat memantau rekap: muncul sebagai menunggu verifikasi
  const humasView = await api('GET', `/workshops/${w.id}`, { session: humas });
  assert.ok(humasView.body.data.menungguVerifikasi >= 1);

  const lagi = await api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'zoom.png', fileData: PNG } });
  assert.equal(lagi.status, 422);
});

test('lewat batas (lebih dari 3 hari setelah selesai) → absensi ditutup', async () => {
  await selesaiOnline(5);
  await kosongkanPresensi();
  const res = await api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'zoom.png', fileData: PNG } });
  assert.equal(res.status, 422);
  assert.equal(res.body.errors[0].state, 'closed');
});

test('kegiatan offline yang sudah selesai tidak membuka unggah bukti', async () => {
  await selesaiOnline(1);
  await query("UPDATE workshops SET mode = 'offline' WHERE id = ?", [w.id]);
  await kosongkanPresensi();
  const res = await api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'zoom.png', fileData: PNG } });
  assert.equal(res.status, 422);
});
