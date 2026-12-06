/**
 * Otomasi lanjutan & riwayat:
 *  - status pendaftaran mengikuti periode pendaftaran (belum dibuka → dibuka → segera ditutup → ditutup)
 *  - absensi OFFLINE ikut ditutup otomatis pada jam selesai kegiatan
 *  - riwayat perubahan per kegiatan (log audit + selisih per kolom)
 *  - antrean "Perlu tindakan" Humas di dashboard
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const workshopsService = require('../src/modules/workshops/workshops.service');

const hari = (offset) => new Date(Date.now() + 7 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
let humas;
let ids;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  ids = (await query("SELECT id FROM workshops WHERE partner_id IS NULL AND status IN ('publik', 'selesai', 'berlangsung') ORDER BY id LIMIT 4")).map((r) => r.id);
  assert.equal(ids.length, 4, 'seed punya cukup kegiatan UNAND');
});
after(teardown);

test('status pendaftaran otomatis mengikuti periode pendaftaran', async () => {
  const [belum, buka, segera, lewat] = ids;
  const atur = (id, pembukaan, penutupan, statusPendaftaran) => query(
    `UPDATE workshops SET status = 'publik', status_pendaftaran = ?, pembukaan = ?, penutupan = ?, tanggal_list = NULL,
       tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '09:00:00', waktu_selesai = '12:00:00' WHERE id = ?`,
    [statusPendaftaran, pembukaan, penutupan, hari(20), hari(20), id]
  );
  await atur(belum, hari(3), hari(10), 'dibuka');
  await atur(buka, hari(-3), hari(10), 'belum-dibuka');
  await atur(segera, hari(-3), hari(1), 'dibuka');
  await atur(lewat, hari(-10), hari(-1), 'dibuka');

  assert.ok((await workshopsService.syncRegistrationStatus()) >= 4);
  const status = async (id) => (await query('SELECT status_pendaftaran AS s FROM workshops WHERE id = ?', [id]))[0].s;
  assert.equal(await status(belum), 'belum-dibuka');
  assert.equal(await status(buka), 'dibuka');
  assert.equal(await status(segera), 'segera-ditutup');
  assert.equal(await status(lewat), 'ditutup');

  // Pendaftaran yang sudah ditutup (manual/otomatis) tidak dibuka lagi oleh sistem …
  await query("UPDATE workshops SET status_pendaftaran = 'ditutup' WHERE id = ?", [buka]);
  await workshopsService.syncRegistrationStatus();
  assert.equal(await status(buka), 'ditutup');
  // … tetapi Humas mengubah periode → status dihitung ulang
  const ubah = await api('PUT', `/workshops/${lewat}`, { session: humas, body: { penutupan: hari(15) } });
  assert.equal(ubah.status, 200, ubah.body.message);
  assert.equal(await status(lewat), 'dibuka');

  const [log] = await query("SELECT meta FROM audit_logs WHERE action = 'workshop.auto_registration' ORDER BY id DESC LIMIT 1");
  assert.ok(log, 'perubahan otomatis tercatat di log audit');
});

test('absensi offline ditutup otomatis pada jam selesai kegiatan', async () => {
  const id = ids[0];
  await query(
    `UPDATE workshops SET mode = 'offline', status = 'berlangsung', status_presensi = 'dibuka', tanggal_list = NULL,
       tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '00:00:00', waktu_selesai = '00:01:00' WHERE id = ?`,
    [hari(0), hari(0), id]
  );
  assert.ok((await workshopsService.closeExpiredAttendance(new Date(`${hari(0)}T00:05:00+07:00`))) >= 1);
  const [w] = await query('SELECT status_presensi FROM workshops WHERE id = ?', [id]);
  assert.equal(w.status_presensi, 'ditutup');
});

test('perubahan kegiatan tetap tersimpan; endpoint riwayat sudah dihapus', async () => {
  const id = ids[1];
  const [awal] = await query('SELECT nama, kuota FROM workshops WHERE id = ?', [id]);
  const res = await api('PUT', `/workshops/${id}`, { session: humas, body: { nama: `${awal.nama} (Revisi)`, kuota: 77 } });
  assert.equal(res.status, 200, res.body.message);

  // Tab/endpoint riwayat perubahan sudah dihapus
  assert.equal((await api('GET', `/workshops/${id}/riwayat`, { session: humas })).status, 404);
  const [baru] = await query('SELECT nama, kuota FROM workshops WHERE id = ?', [id]);
  assert.equal(baru.nama, `${awal.nama} (Revisi)`);
  assert.equal(Number(baru.kuota), 77);
});

test('dashboard Humas: antrean perlu tindakan', async () => {
  const id = ids[2];
  await query(
    `UPDATE workshops SET mode = 'online', meeting_url = NULL, status = 'publik', tanggal_list = NULL,
       tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?`, [hari(3), hari(3), id]
  );
  const [baru] = await query("SELECT id FROM partners WHERE nama = 'PT Semen Padang'");
  const p = await api('POST', '/partners', { session: humas, body: { nama: 'CV Tanpa Akun', jenis: 'Eksternal', email: 'cv.tanpa.akun@example.com' } });
  assert.equal(p.status, 201, p.body.message);
  // Akun instansi dibuat otomatis — nonaktifkan agar mitra tercatat "tanpa akun aktif"
  await query("UPDATE users SET status = 'Nonaktif' WHERE email = 'cv.tanpa.akun@example.com'");

  const res = await api('GET', '/reports/dashboard', { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const t = res.body.data.tasks;
  for (const k of ['menungguPersetujuan', 'linkBelumAda', 'mitraTanpaAkun', 'templateBelumDikirim', 'permintaanAktivasi']) {
    assert.ok(t[k] && typeof t[k].total === 'number', `tugas ${k} tersedia`);
  }
  assert.ok(t.linkBelumAda.items.some((w) => w.id === id), 'kegiatan online tanpa link ≤ 7 hari tampil');
  assert.ok(t.mitraTanpaAkun.items.some((m) => m.nama === 'CV Tanpa Akun'));
  assert.ok(!t.mitraTanpaAkun.items.some((m) => m.id === baru.id), 'mitra dengan akun aktif tidak tampil');

  const mitra = await loginAs('mitra');
  const dm = await api('GET', '/reports/dashboard', { session: mitra });
  assert.equal(dm.body.data.tasks.mitraTanpaAkun, undefined, 'antrean Humas tidak bocor ke mitra');
});

test('absensi hanya dapat dibuka saat jadwal kegiatan sedang berlangsung', async () => {
  const id = ids[3];
  const atur = (tanggal, mulai, selesai) => query(
    `UPDATE workshops SET status = 'publik', status_presensi = 'belum-dibuka', tanggal_list = NULL,
       tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = ?, waktu_selesai = ? WHERE id = ?`,
    [tanggal, tanggal, mulai, selesai, id]
  );
  const buka = () => api('PATCH', `/workshops/${id}/status`, { session: humas, body: { statusPresensi: 'dibuka' } });

  await atur(hari(5), '09:00:00', '12:00:00');
  const sebelum = await buka();
  assert.equal(sebelum.status, 422);
  assert.match(sebelum.body.message, /baru dapat dibuka/);
  const detail = await api('GET', `/workshops/${id}`, { session: humas });
  assert.equal(detail.body.data.absensiBisaDibuka, false);

  await atur(hari(-5), '09:00:00', '12:00:00');
  assert.equal((await buka()).status, 422, 'jadwal sudah lewat');

  await atur(hari(0), '00:00:00', '23:59:00');
  const saatIni = await buka();
  assert.equal(saatIni.status, 200, saatIni.body.message);

  // Absensi terbuka tetapi jam selesai sudah lewat → ditutup saat detail dibuka (tanpa menunggu scheduler)
  await query("UPDATE workshops SET status_presensi = 'dibuka', tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?", [hari(-2), hari(-2), id]);
  await api('GET', `/workshops/${id}`, { session: humas });
  const [w] = await query('SELECT status_presensi FROM workshops WHERE id = ?', [id]);
  assert.equal(w.status_presensi, 'ditutup');
});

test('Kelola Mitra menampilkan nama akun penanggung jawab yang terhubung', async () => {
  const res = await api('GET', '/partners', { session: humas });
  const semen = res.body.data.find((p) => p.nama === 'PT Semen Padang');
  assert.ok(semen.akun.some((a) => a.nama === 'Ahmad Rizal' && a.status === 'Aktif'));
});
