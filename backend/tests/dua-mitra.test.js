/**
 * Kegiatan dengan 2 mitra: Humas membuat draf → kedua mitra mengedit & menyetujui → Humas menyetujui / menolak.
 * Mitra mengelola presensi & sertifikat (template oleh mitra pertama yang mengunggah, TTD kedua pimpinan,
 * diterbitkan mitra tanpa Sekretariat/Rektor). Humas hanya memantau.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, login, loginAs, query, PIN } = require('./helpers');

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const besok = new Date(Date.now() + 7 * 3600000 + 5 * 86400000).toISOString().slice(0, 10);
let humas; let semen; let nagari; let telkom; let peserta; let sekretariat;
let w; // data kegiatan dari API

const baris = async () => (await query('SELECT * FROM workshops WHERE id = ?', [w.id]))[0];

before(async () => {
  await setup();
  [humas, semen, peserta, sekretariat] = await Promise.all(['humas', 'mitra', 'peserta', 'sekretariat'].map(loginAs));
  nagari = await login('mitra.banknagari@unand.ac.id');
  telkom = await login('mitra.telkom@unand.ac.id');
});
after(teardown);

test('Humas membuat kegiatan 2 mitra → selalu draf, kedua mitra diberi tahu, peserta belum melihat', async () => {
  const res = await api('POST', '/workshops', { session: humas, body: {
    nama: 'Klinik Hukum Bisnis Bersama', jenis: 'Seminar', tanggalMulai: besok, tanggalSelesai: besok, mode: 'online',
    penyelenggara: 'PT Semen Padang', penyelenggara2: 'Bank Nagari', status: 'publik',
  } });
  assert.equal(res.status, 201, res.body.message);
  w = res.body.data;
  assert.equal(w.status, 'draft', 'kegiatan bermitra tidak langsung terbit');
  assert.equal(w.mitraList.length, 2);
  assert.equal(w.penyelenggara, 'PT Semen Padang & Bank Nagari');
  assert.equal(w.dikelolaMitra, true);
  const notif = await query("SELECT partner_id FROM notifications WHERE judul = 'Draf Kegiatan Baru dari Humas' AND link = ?", [`/mitra/kegiatan-kerja-sama/${w.id}`]);
  assert.equal(notif.length, 2);

  assert.equal((await api('GET', `/workshops/${w.slug}`, { session: peserta })).status, 404);
  assert.equal((await api('GET', `/workshops/${w.id}`, { session: telkom })).status, 403, 'mitra lain tidak dapat melihat');
  const daftarNagari = await api('GET', '/workshops', { session: nagari });
  assert.ok(daftarNagari.body.data.some((x) => x.id === w.id), 'mitra kedua melihat kegiatannya');
});

test('mitra pertama & kedua sama-sama bisa mengedit draf; mitra tidak bisa mengganti penyelenggara', async () => {
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: semen, body: { tema: 'Hukum & Perbankan' } })).status, 200);
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: nagari, body: { deskripsi: 'Diskusi kontrak bisnis' } })).status, 200);
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: semen, body: { penyelenggara2: 'Telkom Indonesia' } })).status, 403);
  assert.equal((await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: humas })).status, 403);
});

test('perubahan setelah satu mitra setuju mengulang persetujuan; keduanya setuju → diajukan ke Humas', async () => {
  const s1 = await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: semen });
  assert.equal(s1.status, 200, s1.body.message);
  assert.equal(s1.body.data.status, 'draft');
  assert.ok((await baris()).setuju_mitra1_at);

  // Mitra kedua mengubah isi → persetujuan mitra pertama harus diulang
  await api('PUT', `/workshops/${w.id}`, { session: nagari, body: { manfaat: 'Sertifikat & relasi' } });
  assert.equal((await baris()).setuju_mitra1_at, null);

  await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: semen });
  const s2 = await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: nagari });
  assert.equal(s2.status, 200, s2.body.message);
  assert.equal(s2.body.data.status, 'diajukan');
  const [notif] = await query("SELECT id FROM notifications WHERE role_code = 'humas' AND judul = 'Kegiatan Mitra Menunggu Persetujuan' AND link = ?", [`/humas/kelola-kegiatan/${w.id}`]);
  assert.ok(notif, 'Humas diberi tahu');

  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: semen, body: { tema: 'Lain' } })).status, 422, 'menunggu Humas → tidak bisa diedit');
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: humas, body: { tema: 'Lain' } })).status, 403);
  assert.equal((await api('GET', `/workshops/${w.slug}`, { session: peserta })).status, 404, 'belum tampil ke peserta');
});

test('Humas menolak dengan catatan → kembali draf, persetujuan mitra direset', async () => {
  assert.equal((await api('POST', `/workshops/${w.id}/keputusan`, { session: humas, body: { keputusan: 'tolak', catatan: '' } })).status, 400);
  const res = await api('POST', `/workshops/${w.id}/keputusan`, { session: humas, body: { keputusan: 'tolak', catatan: 'Lengkapi profil pemateri' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.status, 'draft');
  assert.equal(res.body.data.catatanRevisi, 'Lengkapi profil pemateri');
  const r = await baris();
  assert.equal(r.setuju_mitra1_at, null);
  assert.equal(r.setuju_mitra2_at, null);
});

test('diajukan ulang lalu disetujui Humas → tampil ke peserta; Humas tidak bisa mengedit kegiatan bermitra', async () => {
  await api('PUT', `/workshops/${w.id}`, { session: semen, body: { pemateri: 'Dr. Andi, S.H., M.H.' } });
  await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: semen });
  await api('POST', `/workshops/${w.id}/setujui-mitra`, { session: nagari });
  const res = await api('POST', `/workshops/${w.id}/keputusan`, { session: humas, body: { keputusan: 'setujui' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.status, 'publik');
  assert.equal((await api('GET', `/workshops/${w.slug}`, { session: peserta })).status, 200);
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: humas, body: { tema: 'Diubah Humas' } })).status, 403);
  assert.equal((await api('PUT', `/workshops/${w.id}`, { session: nagari, body: { tema: 'Diubah' } })).status, 422, 'detail terkunci setelah terbit');
  assert.equal((await api('PATCH', `/workshops/${w.id}/status`, { session: nagari, body: { statusPresensi: 'dibuka' } })).status, 200, 'operasional tetap oleh mitra');
});

test('presensi dikelola kedua mitra; Humas hanya melihat', async () => {
  assert.equal((await api('POST', '/attendance/generate-qr', { session: nagari, body: { workshopId: w.id } })).status, 201);
  assert.equal((await api('POST', '/attendance/generate-qr', { session: humas, body: { workshopId: w.id } })).status, 403);
  assert.equal((await api('GET', `/workshops/${w.id}`, { session: humas })).status, 200);
});

test('template: mitra pertama yang mengunggah memegang template; mitra lain tidak bisa mengunggah', async () => {
  const t = await api('POST', '/certificates/templates', { session: semen, body: { nama: 'Template Klinik Hukum', workshopId: w.id } });
  assert.equal(t.status, 201, t.body.message);
  const lain = await api('POST', '/certificates/templates', { session: nagari, body: { nama: 'Template Nagari', workshopId: w.id } });
  assert.equal(lain.status, 422);
  assert.match(lain.body.message, /PT Semen Padang/);
  // Mitra kedua tetap bisa melihat template tersebut, tidak bisa mengubah
  const daftar = await api('GET', '/certificates/templates', { session: nagari });
  assert.ok(daftar.body.data.some((x) => x.id === t.body.data.id));
  assert.equal((await api('PUT', `/certificates/templates/${t.body.data.id}`, { session: nagari, body: { nama: 'Ubah' } })).status, 403);
});

test('sertifikat: TTD pimpinan kedua mitra lalu diterbitkan mitra (tanpa Sekretariat/Rektor)', async () => {
  // Satu peserta hadir, kegiatan selesai → pengajuan dibuat otomatis
  const [u] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  const reg = await query("INSERT INTO registrations (workshop_id, user_id, status) VALUES (?, ?, 'selesai')", [w.id, u.id]);
  await query("INSERT INTO attendances (registration_id, tanggal, status, method) VALUES (?, ?, 'hadir', 'upload')", [reg.insertId, besok]);
  const svc = require('../src/modules/certificates/certificates.service');
  const id = await svc.ensureSubmission(w.id);
  const [s] = await query('SELECT status, perlu_mitra, perlu_rektor FROM certificate_submissions WHERE id = ?', [id]);
  assert.equal(s.status, 'menunggu-mitra');
  assert.equal(Number(s.perlu_rektor), 0);

  const ttd1 = await api('POST', `/certificates/submissions/${id}/sign`, { session: semen, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(ttd1.status, 200, ttd1.body.message);
  assert.equal(ttd1.body.data.status, 'menunggu-mitra', 'masih menunggu mitra kedua');
  assert.equal(ttd1.body.data.statusTandaTangan, 'menunggu-mitra-lain');
  assert.equal((await api('GET', `/certificates/submissions/${id}`, { session: nagari })).body.data.statusTandaTangan, 'menunggu-ttd');
  assert.equal((await api('POST', `/certificates/submissions/${id}/sign`, { session: semen, body: { pin: PIN, signature: SIGNATURE } })).status, 422, 'tidak bisa dua kali');

  const ttd2 = await api('POST', `/certificates/submissions/${id}/sign`, { session: nagari, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(ttd2.status, 200, ttd2.body.message);
  assert.equal(ttd2.body.data.status, 'siap-dikirim');

  const daftarSek = await api('GET', '/certificates/submissions', { session: sekretariat });
  assert.ok(!daftarSek.body.data.some((x) => x.id === id), 'tidak masuk Sekretariat');
  assert.equal((await api('POST', `/certificates/submissions/${id}/send`, { session: sekretariat })).status, 403);

  const kirim = await api('POST', `/certificates/submissions/${id}/send`, { session: nagari });
  assert.equal(kirim.status, 200, kirim.body.message);
  const [c] = await query('SELECT code FROM certificates WHERE workshop_id = ? AND user_id = ?', [w.id, u.id]);
  assert.ok(c, 'sertifikat peserta terbit');
  const pdf = await api('GET', `/certificates/issued/${c.code}/pdf`, { session: semen });
  assert.equal(pdf.status, 200);
  const verif = await api('GET', `/certificates/verify/${c.code}`);
  assert.equal(verif.body.data.penandatangan.length, 2, 'kedua pimpinan mitra tercatat sebagai penandatangan');
});

test('mitra tanpa akun aktif tidak dapat dipilih sebagai penyelenggara', async () => {
  const body = { nama: 'Seminar Tanpa Akun Mitra', tanggalMulai: besok, tanggalSelesai: besok, mode: 'online' };
  // Fakultas Ekonomi dan Bisnis tidak punya akun mitra di data seed
  const res = await api('POST', '/workshops', { session: humas, body: { ...body, penyelenggara: 'Fakultas Ekonomi dan Bisnis UNAND' } });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /belum memiliki akun mitra aktif/);
  const res2 = await api('POST', '/workshops', { session: humas, body: { ...body, penyelenggara: 'PT Semen Padang', penyelenggara2: 'Fakultas Ekonomi dan Bisnis UNAND' } });
  assert.equal(res2.status, 422, 'berlaku juga untuk mitra kedua');
  // Fakultas Teknologi Informasi punya akun → boleh, dan daftar mitra menampilkan jumlah akun aktif
  const ok = await api('POST', '/workshops', { session: humas, body: { ...body, penyelenggara: 'Fakultas Teknologi Informasi UNAND', penyelenggara2: 'Telkom Indonesia' } });
  assert.equal(ok.status, 201, ok.body.message);
  const daftar = await api('GET', '/partners', { session: humas });
  const feb = daftar.body.data.find((p) => p.nama === 'Fakultas Ekonomi dan Bisnis UNAND');
  assert.equal(feb.jumlahAkunAktif, 0);
});
