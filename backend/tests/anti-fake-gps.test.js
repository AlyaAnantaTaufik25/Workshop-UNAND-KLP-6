/** Anti fake GPS: deteksi lokasi palsu saat presensi offline */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const { bacaLokasi, periksaLokasi } = require('../src/utils/antiFakeGps.util');

const LOKASI = { lat: -0.9145123, lng: 100.4602456 };
let workshop;
let peserta;
let humas;
let kode;
let pesertaId;

// ---------- Unit: aturan deteksi ----------

test('mock location dari perangkat ditolak', () => {
  const h = periksaLokasi(bacaLokasi({ latitude: 1.1234567, longitude: 2.1234567, accuracy: 10, mock: true }));
  assert.equal(h.tolak.alasan, 'mock-location');
});

test('akurasi 0 m tidak wajar → ditolak', () => {
  const h = periksaLokasi(bacaLokasi({ latitude: 1.1234567, longitude: 2.1234567, accuracy: 0 }));
  assert.equal(h.tolak.alasan, 'akurasi-tidak-wajar');
});

test('lokasi diambil > 5 menit sebelum dikirim → usang', () => {
  const now = Date.now();
  const h = periksaLokasi(bacaLokasi({ latitude: 1.1234567, longitude: 2.1234567, accuracy: 8, posisiAt: now - 10 * 60000, dikirimAt: now }));
  assert.equal(h.tolak.alasan, 'lokasi-usang');
});

test('perpindahan mustahil dari presensi terakhir → ditolak, perjalanan wajar diterima', () => {
  const sekarang = new Date();
  const lokasi = bacaLokasi({ latitude: -0.9145123, longitude: 100.4602456, accuracy: 12 });
  // Jakarta → Padang dalam 10 menit
  const teleport = periksaLokasi(lokasi, { terakhir: { latitude: -6.2, longitude: 106.8, submitted_at: new Date(sekarang - 10 * 60000) }, sekarang });
  assert.equal(teleport.tolak.alasan, 'perpindahan-mustahil');
  // ±5 km dalam 1 jam → wajar
  const wajar = periksaLokasi(lokasi, { terakhir: { latitude: -0.87, longitude: 100.46, submitted_at: new Date(sekarang - 3600000) }, sekarang });
  assert.equal(wajar.tolak, null);
});

test('tanda lunak: akurasi kosong, koordinat bulat, identik dengan peserta lain', () => {
  const h = periksaLokasi(bacaLokasi({ latitude: -0.9145, longitude: 100.46 }), { identikLain: true });
  assert.equal(h.tolak, null);
  assert.deepEqual(h.curiga, ['akurasi tidak dikirim', 'koordinat identik dengan peserta lain', 'koordinat bulat (kemungkinan diketik manual)']);
  const bersih = periksaLokasi(bacaLokasi({ latitude: -0.9145123, longitude: 100.4602456, accuracy: 9 }));
  assert.deepEqual(bersih.curiga, []);
});

// ---------- Integrasi: check-in ----------

before(async () => {
  await setup();
  const [w] = await query(
    `SELECT w.id, w.slug FROM workshops w JOIN registrations r ON r.workshop_id = w.id
     JOIN users u ON u.id = r.user_id
     WHERE u.email = 'peserta@unand.ac.id' AND r.status = 'terdaftar' AND w.mode = 'offline' AND w.status <> 'dibatalkan' AND w.location_id IS NOT NULL
     LIMIT 1`
  );
  assert.ok(w, 'seed harus memiliki kegiatan offline yang diikuti peserta demo');
  workshop = w;
  await query("UPDATE workshops SET status_presensi = 'dibuka', tanggal_list = NULL, tanggal_mulai = LEAST(tanggal_mulai, CURDATE()), tanggal_selesai = GREATEST(tanggal_selesai, CURDATE()), waktu_selesai = '23:59:59' WHERE id = ?", [w.id]);
  await query('UPDATE locations l JOIN workshops w ON w.location_id = l.id SET l.latitude = ?, l.longitude = ?, l.radius = 100 WHERE w.id = ?', [LOKASI.lat, LOKASI.lng, w.id]);
  await query(`DELETE a FROM attendances a JOIN registrations r ON r.id = a.registration_id JOIN users u ON u.id = r.user_id
               WHERE u.email = 'peserta@unand.ac.id'`);
  await query("DELETE FROM audit_logs WHERE action = 'attendance.fake_gps'");
  peserta = await loginAs('peserta');
  [{ id: pesertaId }] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  humas = await loginAs('humas');
  const res = await api('POST', '/attendance/generate-qr', { session: humas, body: { workshopId: workshop.id, minutes: 15 } });
  assert.equal(res.status, 201, res.body.message);
  kode = res.body.data.token;
});
after(teardown);

const checkIn = (extra) => api('POST', '/attendance/check-in', {
  session: peserta,
  body: { workshopId: workshop.slug, code: kode, latitude: LOKASI.lat + 0.0001234, longitude: LOKASI.lng, ...extra },
});

test('check-in dengan mock=true ditolak (state fake-gps) dan dicatat di audit log', async () => {
  const res = await checkIn({ accuracy: 8, mock: true, sumber: 'android' });
  assert.ok(res.status >= 400 && res.status < 500, `status ${res.status}`);
  assert.equal(res.body.errors?.[0]?.state, 'fake-gps');
  assert.match(res.body.message, /lokasi palsu/i);
  const log = await query("SELECT meta FROM audit_logs WHERE action = 'attendance.fake_gps' AND entity_id = ?", [workshop.id]);
  assert.equal(log.length, 1);
  assert.match(JSON.stringify(log[0].meta), /mock-location/);
});

test('check-in dengan akurasi 0 ditolak sebagai fake-gps', async () => {
  const res = await checkIn({ accuracy: 0, sumber: 'web' });
  assert.equal(res.body.errors?.[0]?.state, 'fake-gps');
});

test('lokasi usang ditolak dengan state stale-location', async () => {
  const now = Date.now();
  const res = await checkIn({ accuracy: 10, posisiAt: now - 10 * 60000, dikirimAt: now, sumber: 'web' });
  assert.equal(res.body.errors?.[0]?.state, 'stale-location');
});

test('tidak ada presensi tersimpan dari percobaan yang ditolak', async () => {
  const rows = await query(`SELECT a.id FROM attendances a JOIN registrations r ON r.id = a.registration_id
                            WHERE r.workshop_id = ? AND r.user_id = ?`, [workshop.id, pesertaId]);
  assert.equal(rows.length, 0);
});

test('lokasi asli diterima; akurasi & sumber disimpan', async () => {
  const now = Date.now();
  const res = await checkIn({ accuracy: 12.5, mock: false, posisiAt: now - 3000, dikirimAt: now, sumber: 'android' });
  assert.equal(res.status, 200, res.body.message);
  const [row] = await query(`SELECT a.status, a.lokasi_akurasi, a.lokasi_sumber, a.lokasi_curiga FROM attendances a
                             JOIN registrations r ON r.id = a.registration_id WHERE r.workshop_id = ? AND r.user_id = ?`, [workshop.id, pesertaId]);
  assert.equal(row.status, 'hadir');
  assert.equal(Number(row.lokasi_akurasi), 12.5);
  assert.equal(row.lokasi_sumber, 'android');
  assert.equal(row.lokasi_curiga, null);
});

test('humas melihat jumlah percobaan lokasi palsu per peserta di detail kegiatan', async () => {
  const res = await api('GET', `/workshops/${workshop.id}`, { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const w = res.body.data;
  assert.equal(w.percobaanLokasiPalsu, 3);
  const p = w.peserta.find((x) => x.userId === pesertaId);
  assert.equal(p.percobaanLokasiPalsu, 3);
  assert.ok(p.lokasiPalsuTerakhir);
});
