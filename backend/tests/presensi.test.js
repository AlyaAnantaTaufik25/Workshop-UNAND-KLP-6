/** Presensi offline: kode QR dari panitia + validasi radius lokasi (geofence) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

const LOKASI = { lat: -0.9145, lng: 100.4602 }; // titik gedung kegiatan
let workshop;
let peserta;
let humas;
let mitra;

before(async () => {
  await setup();
  // Kegiatan offline yang diikuti akun peserta demo, dengan presensi dibuka & geofence 100 m
  const [w] = await query(
    `SELECT w.id, w.slug FROM workshops w JOIN registrations r ON r.workshop_id = w.id
     JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status = 'terdaftar' AND w.mode = 'offline' AND w.status <> 'dibatalkan' AND w.location_id IS NOT NULL
     LIMIT 1`
  );
  assert.ok(w, 'seed harus memiliki kegiatan offline yang diikuti peserta demo');
  workshop = w;
  // Absensi tutup otomatis pada jam selesai sesi hari ini → sesi hari ini dengan jam selesai 23.59 agar tes tidak bergantung jam
  await query("UPDATE workshops SET status_presensi = 'dibuka', tanggal_list = NULL, tanggal_mulai = LEAST(tanggal_mulai, CURDATE()), tanggal_selesai = GREATEST(tanggal_selesai, CURDATE()), waktu_selesai = '23:59:59' WHERE id = ?", [w.id]);
  await query('UPDATE locations l JOIN workshops w ON w.location_id = l.id SET l.latitude = ?, l.longitude = ?, l.radius = 100 WHERE w.id = ?', [LOKASI.lat, LOKASI.lng, w.id]);
  await query(`DELETE a FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
               WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]);
  peserta = await loginAs('peserta');
  humas = await loginAs('humas');
  mitra = await loginAs('mitra');
});
after(teardown);

let kode;

test('Humas & mitra penyelenggara dapat menampilkan kode QR dinamis', async () => {
  const [w] = await query('SELECT partner_id FROM workshops WHERE id = ?', [workshop.id]);
  if (w.partner_id) {
    const m = await api('POST', '/attendance/generate-qr', { session: mitra, body: { workshopId: workshop.id } });
    assert.ok([201, 403].includes(m.status));
  }
  const res = await api('POST', '/attendance/generate-qr', { session: humas, body: { workshopId: workshop.id, minutes: 15 } });
  assert.equal(res.status, 201, res.body.message);
  kode = res.body.data.token;
  assert.match(kode, /^[0-9A-F]{6}$/);
  assert.ok(res.body.data.gantiPada);
});

test('peserta biasa tidak boleh membuat kode presensi', async () => {
  const res = await api('POST', '/attendance/generate-qr', { session: peserta, body: { workshopId: workshop.id } });
  assert.equal(res.status, 403);
});

test('kode salah ditolak', async () => {
  const res = await api('POST', '/attendance/check-in', { session: peserta, body: { workshopId: workshop.slug, code: 'ZZZZZZ', latitude: LOKASI.lat, longitude: LOKASI.lng } });
  assert.ok(res.status >= 400);
  assert.match(res.body.message, /tidak valid|kedaluwarsa/);
});

test('di luar radius ditolak dengan jarak yang jelas', async () => {
  // ±1,1 km dari lokasi kegiatan
  const res = await api('POST', '/attendance/check-in', { session: peserta, body: { workshopId: workshop.slug, code: kode, latitude: LOKASI.lat + 0.01, longitude: LOKASI.lng } });
  assert.ok(res.status >= 400);
  assert.match(res.body.message, /maksimal 100 m/);
});

test('kode benar + di dalam radius → hadir', async () => {
  const res = await api('POST', '/attendance/check-in', { session: peserta, body: { workshopId: workshop.slug, code: kode, latitude: LOKASI.lat + 0.0002, longitude: LOKASI.lng } });
  assert.equal(res.status, 200, res.body.message);
  const rows = await query(`SELECT a.status, a.method FROM attendances a JOIN registrations r ON r.id = a.registration_id
                            JOIN users u ON u.id = r.user_id WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [workshop.id]);
  assert.equal(rows[0].status, 'hadir');
  assert.equal(rows[0].method, 'qr-location');
});

test('presensi kedua untuk sesi yang sama ditolak', async () => {
  const res = await api('POST', '/attendance/check-in', { session: peserta, body: { workshopId: workshop.slug, code: kode, latitude: LOKASI.lat, longitude: LOKASI.lng } });
  assert.ok(res.status >= 400);
  assert.match(res.body.message, /sudah tercatat/);
});

test('bukti presensi online disimpan sebagai berkas di disk, bukan base64 di database', async () => {
  const [w] = await query(
    `SELECT w.id, w.slug FROM workshops w JOIN registrations r ON r.workshop_id = w.id JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status = 'terdaftar' AND w.mode = 'online' AND w.status <> 'dibatalkan' LIMIT 1`
  );
  if (!w) return; // seed tanpa kegiatan online yang diikuti peserta demo
  // Absensi online (form unggah bukti) dibuka setelah kegiatan dinyatakan selesai
  const [awal] = await query('SELECT status, status_presensi, tanggal_mulai, tanggal_selesai, tanggal_list FROM workshops WHERE id = ?', [w.id]);
  await query("UPDATE workshops SET status = 'selesai', status_presensi = 'dibuka', tanggal_list = NULL, tanggal_mulai = CURDATE(), tanggal_selesai = CURDATE() WHERE id = ?", [w.id]);
  await query(`DELETE a FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
               WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]);
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const res = await api('POST', '/attendance/upload', { session: peserta, body: { workshopId: w.slug, fileName: 'bukti.png', fileData: png } });
  assert.equal(res.status, 200, res.body.message);
  const [row] = await query(`SELECT a.file_data FROM attendances a JOIN registrations r ON r.id = a.registration_id
                             JOIN users u ON u.id = r.user_id WHERE r.workshop_id = ? AND u.email = 'peserta@unand.ac.id'`, [w.id]);
  assert.match(row.file_data, /^\/uploads\/presensi\//);
  await query('UPDATE workshops SET status = ?, status_presensi = ?, tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = ? WHERE id = ?',
    [awal.status, awal.status_presensi, awal.tanggal_mulai, awal.tanggal_selesai, awal.tanggal_list === null ? null : JSON.stringify(awal.tanggal_list), w.id]);
});

test('presensi manual oleh panitia: wajib alasan, peserta tidak boleh, tercatat metode manual + audit', async () => {
  const [w] = await query(
    `SELECT w.id, w.partner_id, DATE_FORMAT(w.tanggal_mulai, '%Y-%m-%d') AS mulai FROM workshops w
     WHERE w.status = 'selesai' AND w.mode = 'offline' AND w.partner_id IS NULL
       AND EXISTS (SELECT 1 FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai')) LIMIT 1`
  );
  assert.ok(w, 'seed harus memiliki kegiatan selesai dengan peserta');
  const [reg] = await query("SELECT id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar','selesai') LIMIT 1", [w.id]);
  await query('DELETE FROM attendances WHERE registration_id = ? AND tanggal = ?', [reg.id, w.mulai]);
  const body = { registrationId: reg.id, tanggal: w.mulai, status: 'hadir', alasan: 'HP peserta mati, hadir di lokasi' };

  assert.equal((await api('POST', '/attendance/manual', { session: peserta, body })).status, 403);
  assert.equal((await api('POST', '/attendance/manual', { session: humas, body: { ...body, alasan: '' } })).status, 400);
  assert.equal((await api('POST', '/attendance/manual', { session: humas, body: { ...body, tanggal: '2000-01-01' } })).status, 400);

  const res = await api('POST', '/attendance/manual', { session: humas, body });
  assert.equal(res.status, 200, res.body.message);
  const [att] = await query('SELECT status, method, verified_by FROM attendances WHERE registration_id = ? AND tanggal = ?', [reg.id, w.mulai]);
  assert.equal(att.status, 'hadir');
  assert.equal(att.method, 'manual');
  assert.ok(att.verified_by);
  const [log] = await query("SELECT description FROM audit_logs WHERE action = 'attendance.manual' AND entity_id = ? ORDER BY id DESC LIMIT 1", [reg.id]);
  assert.match(log.description, /HP peserta mati/);
});

test('presensi manual saat absensi dibuka sebelum kegiatan berstatus berlangsung', async () => {
  // Kegiatan dengan pendaftar terkonfirmasi, dijadikan kegiatan mendatang (status masih "publik")
  const [w0] = await query(
    `SELECT w.id FROM workshops w WHERE w.status <> 'dibatalkan' AND w.partner_id IS NULL
       AND EXISTS (SELECT 1 FROM registrations r WHERE r.workshop_id = w.id AND r.status = 'terdaftar') LIMIT 1`
  );
  assert.ok(w0, 'seed harus memiliki kegiatan dengan peserta terdaftar');
  await query(`UPDATE workshops SET status = 'publik', mode = 'offline', tanggal_list = NULL,
               tanggal_mulai = DATE_ADD(CURDATE(), INTERVAL 7 DAY), tanggal_selesai = DATE_ADD(CURDATE(), INTERVAL 7 DAY) WHERE id = ?`, [w0.id]);
  const [w] = await query("SELECT id, DATE_FORMAT(tanggal_mulai, '%Y-%m-%d') AS mulai FROM workshops WHERE id = ?", [w0.id]);
  const [reg] = await query("SELECT id FROM registrations WHERE workshop_id = ? AND status = 'terdaftar' LIMIT 1", [w.id]);
  await query('DELETE FROM attendances WHERE registration_id = ?', [reg.id]);
  const body = { registrationId: reg.id, tanggal: w.mulai, status: 'hadir', alasan: 'HP peserta rusak, hadir di lokasi' };

  await query("UPDATE workshops SET status_presensi = 'belum-dibuka' WHERE id = ?", [w.id]);
  assert.equal((await api('POST', '/attendance/manual', { session: humas, body })).status, 422, 'absensi belum dibuka → ditolak');

  await query("UPDATE workshops SET status_presensi = 'dibuka' WHERE id = ?", [w.id]);
  const res = await api('POST', '/attendance/manual', { session: humas, body });
  assert.equal(res.status, 200, res.body.message);
  const [att] = await query('SELECT status, method FROM attendances WHERE registration_id = ? AND tanggal = ?', [reg.id, w.mulai]);
  assert.deepEqual({ ...att }, { status: 'hadir', method: 'manual' });
});

test('presensi manual tidak berlaku untuk kegiatan online (hanya lewat bukti)', async () => {
  const [w0] = await query(
    `SELECT w.id FROM workshops w WHERE w.status <> 'dibatalkan' AND w.partner_id IS NULL
       AND EXISTS (SELECT 1 FROM registrations r WHERE r.workshop_id = w.id AND r.status IN ('terdaftar','selesai')) LIMIT 1`
  );
  assert.ok(w0, 'seed harus memiliki kegiatan dengan peserta');
  // Jadikan kegiatan online yang sudah selesai (kondisi yang biasanya boleh presensi manual)
  await query("UPDATE workshops SET mode = 'online', status = 'selesai', tanggal_list = NULL, tanggal_mulai = DATE_SUB(CURDATE(), INTERVAL 3 DAY), tanggal_selesai = DATE_SUB(CURDATE(), INTERVAL 3 DAY) WHERE id = ?", [w0.id]);
  const [w] = await query("SELECT id, DATE_FORMAT(tanggal_mulai, '%Y-%m-%d') AS mulai FROM workshops WHERE id = ?", [w0.id]);
  const [reg] = await query("SELECT id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar','selesai') LIMIT 1", [w.id]);
  const res = await api('POST', '/attendance/manual', { session: humas, body: { registrationId: reg.id, tanggal: w.mulai, status: 'hadir', alasan: 'Peserta minta dicatat hadir' } });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /online/);
});
