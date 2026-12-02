/** Notifikasi pendaftaran & memastikan fitur perbaikan sertifikat sudah dihapus */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let peserta;

before(async () => {
  await setup();
  peserta = await loginAs('peserta');
});
after(teardown);

test('endpoint perbaikan sertifikat & dokumen pengganti sudah dihapus (404)', async () => {
  assert.equal((await api('GET', '/certificates/corrections', { session: peserta })).status, 404);
  assert.equal((await api('GET', '/certificates/replacements', { session: await loginAs('rektor') })).status, 404);
  // Tabelnya juga sudah dihapus oleh migrasi 008
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'certificate_corrections'");
  assert.equal(Number(n), 0, 'tabel certificate_corrections harus sudah tidak ada');
  // Dashboard tidak lagi menghitung perbaikan / dokumen pengganti
  const dash = await api('GET', '/reports/dashboard', { session: await loginAs('humas') });
  assert.equal(dash.status, 200);
  assert.ok(!('perbaikanAktif' in dash.body.data.tasks) && !('penggantiTertunda' in dash.body.data.tasks));
  assert.ok(!('perbaikanAktif' in dash.body.data.summary));
});

test('pendaftaran workshop mengirim notifikasi konfirmasi', async () => {
  const [w] = await query(
    `SELECT w.id FROM workshops w WHERE w.status_pendaftaran IN ('dibuka', 'segera-ditutup') AND w.status NOT IN ('dibatalkan', 'selesai', 'draft')
     AND w.id NOT IN (SELECT r.workshop_id FROM registrations r JOIN users u ON u.id = r.user_id WHERE u.email = 'peserta@unand.ac.id' AND r.status <> 'dibatalkan')
     AND (w.kuota IS NULL OR w.waiting_list = 1 OR w.kuota > (SELECT COUNT(*) FROM registrations r2 WHERE r2.workshop_id = w.id AND r2.status = 'terdaftar'))
     LIMIT 1`
  );
  if (!w) return;
  const res = await api('POST', '/registrations', { session: peserta, body: { workshopId: w.id } });
  assert.equal(res.status, 200, res.body.message);
  const notif = await api('GET', '/notifications', { session: peserta });
  assert.ok(notif.body.data.some((n) => /Pendaftaran dikonfirmasi|waiting list/i.test(n.judul)));
});
