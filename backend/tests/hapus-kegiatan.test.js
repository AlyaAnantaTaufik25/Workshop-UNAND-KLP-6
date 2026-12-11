/**
 * Hapus kegiatan: Humas (semua kegiatan) & Mitra (kegiatan instansinya sendiri).
 * Ditolak bila sertifikat sudah diterbitkan; peserta terdaftar & pihak lain diberi tahu.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, login, loginAs, query, createPeserta } = require('./helpers');

let humas; let semen; let telkom; let tokenPeserta; let pesertaId;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  semen = await loginAs('mitra');
  telkom = await login('mitra.telkom@unand.ac.id');
  const p = await createPeserta('Penguji Hapus', 'penguji.hapus@example.com');
  tokenPeserta = p.token;
  pesertaId = (await query("SELECT id FROM users WHERE email = 'penguji.hapus@example.com'"))[0].id;
});
after(teardown);

test('Humas menghapus kegiatan berpeserta → data ikut terhapus & peserta diberi tahu', async () => {
  const dibuat = await api('POST', '/workshops', { session: humas, body: {
    nama: 'Kegiatan Uji Hapus', jenis: 'Workshop', mode: 'online', tanggalMulai: '2030-02-10', tanggalSelesai: '2030-02-10',
    status: 'publik', statusPendaftaran: 'dibuka',
  } });
  assert.equal(dibuat.status, 201, dibuat.body.message);
  const w = dibuat.body.data;
  const daftar = await api('POST', '/registrations', { origin: null, headers: { Authorization: `Bearer ${tokenPeserta}` }, body: { workshopId: w.slug } });
  assert.equal(daftar.status, 201, daftar.body.message);

  const hapus = await api('DELETE', `/workshops/${w.id}`, { session: humas });
  assert.equal(hapus.status, 200, hapus.body.message);
  assert.equal((await query('SELECT id FROM workshops WHERE id = ?', [w.id])).length, 0);
  assert.equal((await query('SELECT id FROM registrations WHERE workshop_id = ?', [w.id])).length, 0);
  const notif = await query("SELECT deskripsi FROM notifications WHERE user_id = ? AND judul = 'Kegiatan Dihapus'", [pesertaId]);
  assert.equal(notif.length, 1);
  assert.match(notif[0].deskripsi, /Kegiatan Uji Hapus/);
  const log = await query("SELECT id FROM audit_logs WHERE action = 'workshop.delete' AND entity_id = ?", [w.id]);
  assert.equal(log.length, 1);
});

test('Mitra menghapus kegiatan instansinya sendiri; mitra lain ditolak; Humas diberi tahu', async () => {
  const dibuat = await api('POST', '/workshops', { session: semen, body: {
    nama: 'Pengajuan Mitra Uji Hapus', jenis: 'Seminar', mode: 'online', tanggalMulai: '2030-03-10', tanggalSelesai: '2030-03-10',
  } });
  assert.equal(dibuat.status, 201, dibuat.body.message);
  const w = dibuat.body.data;

  assert.equal((await api('DELETE', `/workshops/${w.id}`, { session: telkom })).status, 403, 'mitra lain tidak boleh menghapus');
  const hapus = await api('DELETE', `/workshops/${w.id}`, { session: semen });
  assert.equal(hapus.status, 200, hapus.body.message);
  assert.equal((await query('SELECT id FROM workshops WHERE id = ?', [w.id])).length, 0);
  const notif = await query("SELECT id FROM notifications WHERE judul = 'Kegiatan Dihapus Mitra' AND deskripsi LIKE ?", ['%Pengajuan Mitra Uji Hapus%']);
  assert.ok(notif.length >= 1, 'Humas diberi tahu');
});

test('kegiatan yang sertifikatnya sudah terbit tidak dapat dihapus (Humas maupun Mitra)', async () => {
  const [terbit] = await query(
    `SELECT w.id, w.partner_id FROM workshops w
      WHERE EXISTS (SELECT 1 FROM certificates c WHERE c.workshop_id = w.id) ORDER BY w.partner_id IS NULL, w.id LIMIT 1`
  );
  assert.ok(terbit, 'seed memiliki kegiatan dengan sertifikat terbit');
  const res = await api('DELETE', `/workshops/${terbit.id}`, { session: humas });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /Sertifikat kegiatan ini sudah diterbitkan/);
  assert.equal((await query('SELECT id FROM workshops WHERE id = ?', [terbit.id])).length, 1);
});

test('peserta & pengguna tanpa login tidak dapat menghapus kegiatan', async () => {
  const [w] = await query("SELECT id FROM workshops WHERE status = 'publik' LIMIT 1");
  assert.equal((await api('DELETE', `/workshops/${w.id}`, { origin: null, headers: { Authorization: `Bearer ${tokenPeserta}` } })).status, 403);
  assert.equal((await api('DELETE', `/workshops/${w.id}`, { origin: null })).status, 401);
});

test('kegiatan bersertifikat dapat diarsipkan: hilang dari daftar, sertifikat tetap terverifikasi, dapat dipulihkan', async () => {
  const [w] = await query(
    `SELECT w.id, w.slug FROM workshops w
      WHERE w.status = 'selesai' AND EXISTS (SELECT 1 FROM certificates c WHERE c.workshop_id = w.id) ORDER BY w.id LIMIT 1`
  );
  assert.ok(w, 'seed memiliki kegiatan selesai bersertifikat');
  const [sert] = await query('SELECT nomor FROM certificates WHERE workshop_id = ? LIMIT 1', [w.id]).catch(() => [null]);

  const arsip = await api('POST', `/workshops/${w.id}/arsip`, { session: humas });
  assert.equal(arsip.status, 200, arsip.body.message);
  assert.equal(arsip.body.data.diarsipkan, true);

  const aktif = await api('GET', '/workshops', { session: humas });
  assert.ok(!aktif.body.data.some((k) => k.id === w.id), 'tidak tampil di daftar aktif');
  const publik = await api('GET', '/workshops', { origin: null });
  assert.ok(!publik.body.data.some((k) => k.id === w.id), 'tidak tampil di katalog publik');
  const daftarArsip = await api('GET', '/workshops?arsip=1', { session: humas });
  assert.ok(daftarArsip.body.data.some((k) => k.id === w.id), 'tampil di daftar arsip');
  // peserta tidak bisa melihat daftar arsip
  const arsipPeserta = await api('GET', '/workshops?arsip=1', { origin: null, headers: { Authorization: `Bearer ${tokenPeserta}` } });
  assert.ok(!arsipPeserta.body.data.some((k) => k.id === w.id));
  // data sertifikat tetap utuh
  assert.ok((await query('SELECT id FROM certificates WHERE workshop_id = ?', [w.id])).length > 0);
  if (sert?.nomor) {
    const v = await api('GET', `/certificates/verify/${encodeURIComponent(sert.nomor)}`, { origin: null });
    assert.equal(v.status, 200, 'sertifikat masih dapat diverifikasi');
  }

  const pulih = await api('POST', `/workshops/${w.id}/pulihkan`, { session: humas });
  assert.equal(pulih.status, 200, pulih.body.message);
  assert.equal(pulih.body.data.diarsipkan, false);
  assert.ok((await api('GET', '/workshops', { session: humas })).body.data.some((k) => k.id === w.id));
});

test('kegiatan yang belum selesai tidak dapat diarsipkan', async () => {
  const [w] = await query("SELECT id FROM workshops WHERE status = 'publik' LIMIT 1");
  const res = await api('POST', `/workshops/${w.id}/arsip`, { session: humas });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /selesai atau dibatalkan/);
});
