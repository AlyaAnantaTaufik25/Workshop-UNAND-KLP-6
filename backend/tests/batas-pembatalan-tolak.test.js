/** Batas pembatalan pendaftaran (H-24 jam) & penolakan kehadiran setelah sertifikat terbit */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let peserta;
let humas;

before(async () => {
  await setup();
  peserta = await loginAs('peserta');
  humas = await loginAs('humas');
});
after(teardown);

/** Pendaftaran terkonfirmasi milik peserta demo pada kegiatan yang jadwalnya diatur ulang */
async function regDenganJadwal(mode, jamDariSekarang) {
  const [reg] = await query(
    `SELECT r.id, r.workshop_id FROM registrations r JOIN users u ON u.id = r.user_id JOIN workshops w ON w.id = r.workshop_id
     WHERE u.email = 'peserta@unand.ac.id' AND w.status <> 'dibatalkan' ORDER BY r.id LIMIT 1`
  );
  assert.ok(reg, 'seed harus memiliki pendaftaran peserta demo');
  const mulai = new Date(Date.now() + jamDariSekarang * 3600 * 1000 + 7 * 3600 * 1000); // jam WIB
  const tgl = mulai.toISOString().slice(0, 10);
  const jam = mulai.toISOString().slice(11, 19);
  await query(`UPDATE workshops SET mode = ?, status = 'publik', tanggal_list = NULL, tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = ?, waktu_selesai = '23:59:00' WHERE id = ?`,
    [mode, tgl, tgl, jam, reg.workshop_id]);
  await query("UPDATE registrations SET status = 'terdaftar', queue_no = NULL, cancelled_at = NULL WHERE id = ?", [reg.id]);
  return reg;
}

test('offline: pembatalan ditolak bila kegiatan dimulai kurang dari 24 jam', async () => {
  const reg = await regDenganJadwal('offline', 20);
  const res = await api('PATCH', `/registrations/${reg.id}/cancel`, { session: peserta });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /24 jam/);
  const det = await api('GET', `/workshops/${reg.workshop_id}`, { session: peserta });
  assert.ok(Date.parse(det.body.data.batasPembatalan) <= Date.now(), 'batasPembatalan dikirim ke portal');
});

test('offline: pembatalan masih bisa lebih dari 24 jam sebelum kegiatan', async () => {
  const reg = await regDenganJadwal('offline', 72);
  const res = await api('PATCH', `/registrations/${reg.id}/cancel`, { session: peserta });
  assert.equal(res.status, 200, res.body.message);
});

test('online: pembatalan ditutup saat link pertemuan dibagikan (00.00 WIB H-1)', async () => {
  const reg = await regDenganJadwal('online', 72);
  // Kegiatan besok pukul 23.00 WIB: batas H-24 jam = hari ini 23.00 WIB,
  // tetapi link pertemuan sudah dibagikan sejak hari ini 00.00 WIB (H-1).
  const besok = new Date(Date.now() + 7 * 3600 * 1000 + 24 * 3600 * 1000).toISOString().slice(0, 10);
  await query("UPDATE workshops SET tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '23:00:00' WHERE id = ?", [besok, besok, reg.workshop_id]);
  const res = await api('PATCH', `/registrations/${reg.id}/cancel`, { session: peserta });
  assert.equal(res.status, 422, 'peserta online yang sudah menerima link tidak bisa membatalkan');

  await query("UPDATE workshops SET mode = 'offline' WHERE id = ?", [reg.workshop_id]);
  const jamWIB = new Date(Date.now() + 7 * 3600 * 1000).getUTCHours();
  const off = await api('PATCH', `/registrations/${reg.id}/cancel`, { session: peserta });
  assert.equal(off.status, jamWIB < 23 ? 200 : 422, 'kegiatan offline yang sama mengikuti aturan H-24 jam');
});

test('kehadiran tidak bisa ditolak setelah sertifikat peserta terbit', async () => {
  const [c] = await query(
    `SELECT a.id AS attendance_id, r.id AS registration_id FROM certificates c
     JOIN registrations r ON r.workshop_id = c.workshop_id AND r.user_id = c.user_id
     JOIN attendances a ON a.registration_id = r.id AND a.status = 'hadir'
     JOIN workshops w ON w.id = r.workshop_id AND w.partner_id IS NULL LIMIT 1`
  );
  assert.ok(c, 'seed harus memiliki sertifikat terbit untuk peserta yang hadir');
  // Penolakan hanya berlaku untuk kegiatan online
  const [{ workshop_id: wid, mode }] = await query('SELECT r.workshop_id, w.mode FROM registrations r JOIN workshops w ON w.id = r.workshop_id WHERE r.id = ?', [c.registration_id]);
  await query("UPDATE workshops SET mode = 'online' WHERE id = ?", [wid]);
  after(() => query('UPDATE workshops SET mode = ? WHERE id = ?', [mode, wid]));
  const res = await api('PATCH', `/attendance/${c.attendance_id}/verify`, { session: humas, body: { status: 'ditolak', reason: 'Bukti janggal' } });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /Sertifikat/);

  // Tanpa sertifikat → penolakan tetap bisa
  await query('DELETE c FROM certificates c JOIN registrations r ON r.workshop_id = c.workshop_id AND r.user_id = c.user_id WHERE r.id = ?', [c.registration_id]);
  const ok = await api('PATCH', `/attendance/${c.attendance_id}/verify`, { session: humas, body: { status: 'ditolak', reason: 'Bukti janggal' } });
  assert.equal(ok.status, 200, ok.body.message);
});

test('kehadiran kegiatan offline juga bisa ditolak panitia', async () => {
  const [att] = await query(
    `SELECT a.*, r.workshop_id FROM attendances a
     JOIN registrations r ON r.id = a.registration_id
     JOIN workshops w ON w.id = r.workshop_id AND w.partner_id IS NULL
     WHERE a.status = 'hadir' AND NOT EXISTS (
       SELECT 1 FROM certificates c WHERE c.workshop_id = r.workshop_id AND c.user_id = r.user_id)
     LIMIT 1`
  );
  assert.ok(att, 'seed harus memiliki presensi hadir tanpa sertifikat');
  const { workshop_id: wid, ...row } = att;
  const [{ mode }] = await query('SELECT mode FROM workshops WHERE id = ?', [wid]);
  await query("UPDATE workshops SET mode = 'offline' WHERE id = ?", [wid]);
  try {
    const res = await api('PATCH', `/attendance/${att.id}/verify`, { session: humas, body: { status: 'ditolak', reason: 'Lokasi tidak sesuai' } });
    assert.equal(res.status, 200, res.body.message);
    // Peserta menerima notifikasi penolakan beserta alasannya
    const [reg] = await query('SELECT user_id FROM registrations WHERE id = ?', [att.registration_id]);
    const notif = await query(
      "SELECT * FROM notifications WHERE user_id = ? AND judul = 'Presensi kamu ditolak' AND deskripsi LIKE '%Lokasi tidak sesuai%'",
      [reg.user_id]
    );
    assert.ok(notif.length > 0, 'notifikasi penolakan harus masuk ke peserta');
    await query("DELETE FROM notifications WHERE user_id = ? AND judul = 'Presensi kamu ditolak'", [reg.user_id]);
  } finally {
    await query('UPDATE workshops SET mode = ? WHERE id = ?', [mode, wid]);
    const { id, ...rest } = row;
    await query('UPDATE attendances SET ? WHERE id = ?', [rest, id]);
  }
});
