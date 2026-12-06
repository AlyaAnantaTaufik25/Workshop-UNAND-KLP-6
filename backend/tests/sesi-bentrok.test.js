/** Deteksi bentrok ruangan, jadwal multi-sesi, & syarat minimal kehadiran untuk sertifikat */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, createPeserta } = require('./helpers');

let humas;
const RUANG = { gedung: 'Convention Hall', ruangan: 'Ruang A' };

const body = (nama, extra = {}) => ({
  nama, jenis: 'Workshop', mode: 'offline', ...RUANG, tanggalMulai: '2031-02-10', tanggalSelesai: '2031-02-10',
  waktuMulai: '09:00', waktuSelesai: '12:00', kuotaJenis: 'Tidak Terbatas', status: 'publik', statusPendaftaran: 'dibuka', ...extra,
});

before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(teardown);

test('bentrok ruangan: jam beririsan ditolak 409, jam lain / ruangan lain / online boleh', async () => {
  const a = await api('POST', '/workshops', { session: humas, body: body('Uji Ruang Pagi') });
  assert.equal(a.status, 201, a.body.message);

  const tabrak = await api('POST', '/workshops', { session: humas, body: body('Uji Ruang Tabrak', { waktuMulai: '11:00', waktuSelesai: '13:00' }) });
  assert.equal(tabrak.status, 409);
  assert.match(tabrak.body.message, /Uji Ruang Pagi/);
  assert.match(tabrak.body.message, /Ruang A/);

  // Bersebelahan (12.00 selesai, 12.00 mulai) tidak dianggap bentrok
  const siang = await api('POST', '/workshops', { session: humas, body: body('Uji Ruang Siang', { waktuMulai: '12:00', waktuSelesai: '15:00' }) });
  assert.equal(siang.status, 201, siang.body.message);
  const lain = await api('POST', '/workshops', { session: humas, body: body('Uji Ruang Lain', { ruangan: 'Ruang Utama' }) });
  assert.equal(lain.status, 201, lain.body.message);
  const online = await api('POST', '/workshops', { session: humas, body: body('Uji Daring', { mode: 'online', meetingUrl: 'https://meet.example.com/x' }) });
  assert.equal(online.status, 201, online.body.message);

  // Ubah jadwal kegiatan siang ke jam pagi → bentrok
  const ubah = await api('PUT', `/workshops/${siang.body.data.id}`, { session: humas, body: { waktuMulai: '10:00' } });
  assert.equal(ubah.status, 409);
  // Ubah judul saja tidak memeriksa bentrok
  assert.equal((await api('PUT', `/workshops/${siang.body.data.id}`, { session: humas, body: { nama: 'Uji Ruang Siang 2' } })).status, 200);

  // Cek-bentrok sebelum menyimpan (dipakai form)
  const cek = await api('POST', '/locations/cek-bentrok', { session: humas, body: body('x', { waktuMulai: '08:00', waktuSelesai: '10:00' }) });
  assert.equal(cek.status, 200, cek.body.message);
  assert.equal(cek.body.data.bentrok, true);
  assert.equal(cek.body.data.daftar[0].kegiatan, 'Uji Ruang Pagi');

  // Dibatalkan → ruangan kosong kembali
  await query("UPDATE workshops SET status = 'dibatalkan' WHERE id = ?", [a.body.data.id]);
  const cek2 = await api('POST', '/locations/cek-bentrok', { session: humas, body: body('x', { waktuMulai: '08:00', waktuSelesai: '10:00' }) });
  assert.equal(cek2.body.data.bentrok, false);
});

test('kalender ruangan: pemakaian per sesi dalam rentang tanggal', async () => {
  const res = await api('GET', '/locations/jadwal?dari=2031-02-01&sampai=2031-02-28', { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const nama = res.body.data.pemakaian.map((p) => p.nama);
  assert.ok(nama.includes('Uji Ruang Siang 2'));
  assert.ok(!nama.includes('Uji Daring'), 'kegiatan online tidak memakai ruangan');
  assert.ok(!nama.includes('Uji Ruang Pagi'), 'kegiatan dibatalkan tidak memesan ruangan');
  assert.ok(res.body.data.ruangan.length > 0);
  // Rentang terlalu panjang ditolak
  assert.equal((await api('GET', '/locations/jadwal?dari=2031-01-01&sampai=2031-06-30', { session: humas })).status, 400);
  const peserta = (await createPeserta('Peserta Kalender', 'kalender@example.com')).token;
  assert.equal((await api('GET', '/locations/jadwal', { origin: null, headers: { Authorization: `Bearer ${peserta}` } })).status, 403);
});

test('multi-sesi: jam per sesi, bentrok per sesi, & sertifikat hanya untuk kehadiran ≥ minimal %', async () => {
  const sesi = [
    { tanggal: '2031-03-01', mulai: '08:00', selesai: '10:00', judul: 'Pengantar' },
    { tanggal: '2031-03-02', mulai: '13:00', selesai: '16:00', judul: 'Praktik' },
    { tanggal: '2031-03-03', mulai: '09:00', selesai: '11:00', judul: 'Presentasi' },
  ];
  const res = await api('POST', '/workshops', {
    session: humas,
    body: body('Uji Multi Sesi', { tanggalMulai: '2031-03-01', tanggalSelesai: '2031-03-03', jadwalSesi: sesi }),
  });
  assert.equal(res.status, 201, res.body.message);
  const w = res.body.data;
  assert.equal(w.jumlahSesi, 3);
  assert.ok(!('minKehadiranPersen' in w), 'fitur minimal kehadiran sudah dihapus');
  assert.deepEqual(w.jadwalSesi.map((s) => [s.mulai, s.selesai, s.judul]), [['08:00', '10:00', 'Pengantar'], ['13:00', '16:00', 'Praktik'], ['09:00', '11:00', 'Presentasi']]);

  // Kegiatan lain pagi 2 Maret tidak bentrok (sesi hari itu siang), tapi pagi 1 Maret bentrok
  assert.equal((await api('POST', '/workshops', { session: humas, body: body('Uji Pagi 2 Mar', { tanggalMulai: '2031-03-02', tanggalSelesai: '2031-03-02' }) })).status, 201);
  assert.equal((await api('POST', '/workshops', { session: humas, body: body('Uji Pagi 1 Mar', { tanggalMulai: '2031-03-01', tanggalSelesai: '2031-03-01' }) })).status, 409);

  // Validasi input
  assert.equal((await api('POST', '/workshops', { session: humas, body: body('Uji Salah', { ruangan: 'Ruang Utama', tanggalMulai: '2031-04-01', tanggalSelesai: '2031-04-01', jadwalSesi: [{ tanggal: '2031-04-01', mulai: '10:00', selesai: '09:00' }] }) })).status, 400);

  // 3 peserta: hadir 3/3, 2/3, 1/3 — cukup hadir 1 sesi untuk sertifikat
  const peserta = [];
  for (const [i, n] of [3, 2, 1].entries()) {
    const p = await createPeserta(`Peserta Sesi ${i}`, `sesi${i}@example.com`);
    const reg = await api('POST', '/registrations', { origin: null, headers: { Authorization: `Bearer ${p.token}` }, body: { workshopId: w.slug } });
    assert.equal(reg.status, 201, reg.body.message);
    const [r] = await query('SELECT id FROM registrations WHERE user_id = ? AND workshop_id = ?', [p.user.id, w.id]);
    for (const t of sesi.slice(0, n)) await query("INSERT INTO attendances SET registration_id = ?, tanggal = ?, status = 'hadir', method = 'manual'", [r.id, t.tanggal]);
    peserta.push({ ...p, hadir: n });
  }

  const detail = await api('GET', `/workshops/${w.id}`, { session: humas });
  const kh = Object.fromEntries(detail.body.data.peserta.map((p) => [p.nama, p.kehadiran]));
  assert.equal(kh['Peserta Sesi 0'].memenuhi, true);
  assert.equal(kh['Peserta Sesi 1'].memenuhi, true);
  assert.equal(kh['Peserta Sesi 1'].hadirSesi, 2);
  assert.equal(kh['Peserta Sesi 2'].memenuhi, true);
  assert.equal(kh['Peserta Sesi 2'].minSesi, 1);

  // Peserta melihat progres kehadirannya sendiri
  const mine = await api('GET', '/registrations/my', { origin: null, headers: { Authorization: `Bearer ${peserta[2].token}` } });
  const reg = (mine.body.data.items || mine.body.data).find((r) => r.workshopDbId === w.id);
  assert.ok(reg, 'pendaftaran muncul');
  assert.deepEqual([reg.kehadiran.hadirSesi, reg.kehadiran.totalSesi, reg.kehadiran.memenuhi], [1, 3, true]);

  // Penerima sertifikat: semua yang hadir valid minimal 1 sesi
  const repo = require('../src/modules/certificates/certificates.repository');
  const penerima = (await repo.attendeesOf(w.id)).map((x) => x.nama || x.user_nama);
  assert.equal(penerima.length, 3);
});
