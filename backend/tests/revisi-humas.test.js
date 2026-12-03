/**
 * Revisi Humas: akun mitra terhubung ke instansi, permintaan aktivasi akun nonaktif,
 * periode pendaftaran, absensi setelah jadwal lewat, pembatalan kegiatan,
 * dan template Humas yang dikirim ke mitra terkait.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, PASSWORD } = require('./helpers');

let humas;
let semenId;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  [{ id: semenId }] = await query("SELECT id FROM partners WHERE nama = 'PT Semen Padang'");
});
after(teardown);

test('akun mitra wajib terhubung ke instansi & tampil di daftar mitra', async () => {
  const tanpa = await api('POST', '/users', { session: humas, body: { nama: 'Mitra Tanpa Instansi', email: 'mitra.tanpa@example.com', role: 'Mitra' } });
  assert.equal(tanpa.status, 400);

  const res = await api('POST', '/users', { session: humas, body: { nama: 'Siti Penanggung Jawab', email: 'mitra.siti@example.com', role: 'Mitra', partnerId: semenId } });
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.partnerId, semenId);

  const mitra = await api('GET', '/partners', { session: humas });
  const semen = mitra.body.data.find((p) => p.id === semenId);
  const nama = semen.akun.map((a) => a.nama);
  assert.ok(nama.includes('Siti Penanggung Jawab'), 'akun baru tampil sebagai penanggung jawab');
  assert.ok(nama.includes('Ahmad Rizal'), 'seluruh akun instansi ditampilkan');

  // Ganti peran ke peserta → tautan instansi dilepas
  const ubah = await api('PUT', `/users/${res.body.data.id}`, { session: humas, body: { role: 'Peserta' } });
  assert.equal(ubah.status, 200, ubah.body.message);
  assert.equal(ubah.body.data.partnerId, null);

  // Akun Humas tidak dikelola dari Kelola Pengguna oleh akun lain (hanya ada satu akun Humas)
  const [h] = await query("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'humas' LIMIT 1");
  assert.ok(h);
});

test('akun nonaktif dapat meminta Humas meninjau akunnya (sekali per 24 jam)', async () => {
  await query("UPDATE users SET status = 'Nonaktif' WHERE email = 'mitra.siti@example.com'");
  const masuk = await api('POST', '/auth/login', { body: { email: 'mitra.siti@example.com', password: PASSWORD } });
  assert.equal(masuk.status, 403);
  assert.ok(masuk.body.errors.includes('ACCOUNT_INACTIVE'));

  const salah = await api('POST', '/auth/reactivation-request', { body: { email: 'mitra.siti@example.com', password: 'salah-sandi' } });
  assert.equal(salah.status, 401);

  const minta = await api('POST', '/auth/reactivation-request', { body: { email: 'mitra.siti@example.com', password: PASSWORD, alasan: 'Ada kegiatan baru' } });
  assert.equal(minta.status, 200, minta.body.message);
  assert.equal(minta.body.data.terkirim, true);
  const [notif] = await query("SELECT deskripsi FROM notifications WHERE role_code = 'humas' AND judul = 'Permintaan Aktivasi Akun' ORDER BY id DESC LIMIT 1");
  assert.match(notif.deskripsi, /mitra\.siti@example\.com/);

  const ulang = await api('POST', '/auth/reactivation-request', { body: { email: 'mitra.siti@example.com', password: PASSWORD } });
  assert.equal(ulang.body.data.terkirim, false, 'tidak mengirim ulang dalam 24 jam');
});

test('penutupan pendaftaran paling lambat tanggal kegiatan dimulai', async () => {
  const base = {
    nama: 'Uji Periode Pendaftaran', jenis: 'Workshop', jenisPelaksanaan: 'Online', status: 'draft',
    tanggalMulai: '2027-03-10', tanggalSelesai: '2027-03-10', waktuMulai: '09:00', waktuSelesai: '12:00',
  };
  const lewat = await api('POST', '/workshops', { session: humas, body: { ...base, pembukaan: '2027-03-01', penutupan: '2027-03-17' } });
  assert.equal(lewat.status, 400);
  assert.match(lewat.body.message, /paling lambat/);
  const terbalik = await api('POST', '/workshops', { session: humas, body: { ...base, pembukaan: '2027-03-09', penutupan: '2027-03-05' } });
  assert.equal(terbalik.status, 400);
  const ok = await api('POST', '/workshops', { session: humas, body: { ...base, pembukaan: '2027-03-01', penutupan: '2027-03-10' } });
  assert.equal(ok.status, 201, ok.body.message);
});

test('jadwal sudah lewat → absensi tidak dapat dibuka lagi', async () => {
  const [w] = await query("SELECT id FROM workshops WHERE status = 'selesai' AND partner_id IS NULL LIMIT 1");
  await query("UPDATE workshops SET status_presensi = 'ditutup' WHERE id = ?", [w.id]);
  const res = await api('PATCH', `/workshops/${w.id}/status`, { session: humas, body: { statusPresensi: 'dibuka' } });
  assert.equal(res.status, 422);
  const detail = await api('GET', `/workshops/${w.id}`, { session: humas });
  assert.equal(detail.body.data.jadwalBerakhir, true);
});

test('Humas membatalkan kegiatan → pendaftaran & absensi ditutup, peserta diberi tahu', async () => {
  const [w] = await query("SELECT id FROM workshops WHERE status = 'publik' AND partner_id IS NULL LIMIT 1");
  const [peserta] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  await query("INSERT INTO registrations (workshop_id, user_id, status) VALUES (?, ?, 'terdaftar') ON DUPLICATE KEY UPDATE status = 'terdaftar'", [w.id, peserta.id]);
  const res = await api('PUT', `/workshops/${w.id}`, { session: humas, body: { status: 'dibatalkan' } });
  assert.equal(res.status, 200, res.body.message);
  const [row] = await query('SELECT status, status_pendaftaran, status_presensi FROM workshops WHERE id = ?', [w.id]);
  assert.deepEqual([row.status, row.status_pendaftaran, row.status_presensi], ['dibatalkan', 'ditutup', 'ditutup']);
  const [n] = await query("SELECT id FROM notifications WHERE user_id = ? AND judul = 'Kegiatan Dibatalkan' ORDER BY id DESC LIMIT 1", [peserta.id]);
  assert.ok(n, 'peserta terdaftar diberi tahu');
});

test('template Humas untuk kegiatan bermitra dikirim ke mitra terkait → permintaan TTD masuk ke akun mitra', async () => {
  const [w] = await query(
    `SELECT w.id, w.nama FROM workshops w LEFT JOIN certificate_submissions s ON s.workshop_id = w.id
      WHERE w.partner_id = ? AND w.partner2_id IS NULL AND w.status IN ('publik', 'berlangsung', 'selesai')
        AND (s.id IS NULL OR (s.status = 'menunggu-mitra' AND s.mitra_signed_at IS NULL)) LIMIT 1`, [semenId]
  );
  assert.ok(w, 'seed memiliki kegiatan bermitra yang belum ditandatangani');
  const t = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Humas untuk Mitra', penerbit: 'UNAND', workshopId: w.id } });
  assert.equal(t.status, 201, t.body.message);
  assert.equal(t.body.data.kegiatanMitra, true);

  const kirim = await api('POST', `/certificates/templates/${t.body.data.id}/kirim-mitra`, { session: humas });
  assert.equal(kirim.status, 200, kirim.body.message);
  assert.equal(kirim.body.data.status, 'menunggu-mitra');

  const list = await api('GET', '/certificates/templates?library=0', { session: humas });
  const tpl = list.body.data.find((x) => x.id === t.body.data.id);
  assert.ok(tpl.dikirimMitraAt, 'waktu kirim tercatat');
  assert.equal(tpl.pengajuan.templateIni, true);

  const mitra = await loginAs('mitra');
  const subs = await api('GET', '/certificates/submissions', { session: mitra });
  assert.ok(subs.body.data.some((s) => s.workshopId === w.id), 'permintaan TTD tampil di akun mitra terkait');
  const lihat = await api('GET', `/certificates/templates/${t.body.data.id}/preview`, { session: mitra });
  assert.equal(lihat.status, 200, 'mitra terkait dapat melihat template');
  const ubah = await api('PUT', `/certificates/templates/${t.body.data.id}`, { session: mitra, body: { nama: 'Ubah' } });
  assert.equal(ubah.status, 403, 'mitra tidak dapat mengubah template Humas');

  // Kegiatan UNAND tidak dikirim ke mitra
  const [unand] = await query("SELECT id FROM workshops WHERE partner_id IS NULL AND status IN ('publik', 'selesai') LIMIT 1");
  const t2 = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template UNAND', penerbit: 'UNAND', workshopId: unand.id } });
  assert.equal((await api('POST', `/certificates/templates/${t2.body.data.id}/kirim-mitra`, { session: humas })).status, 422);
});

test('notifikasi lama perbaikan sertifikat sudah dibersihkan', async () => {
  const rows = await query("SELECT id FROM notifications WHERE judul LIKE '%Perbaikan Sertifikat%'");
  assert.equal(rows.length, 0);
});
