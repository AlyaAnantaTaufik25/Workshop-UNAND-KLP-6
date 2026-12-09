/** Form pendaftaran kustom per kegiatan & pendaftaran rombongan */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, createPeserta } = require('./helpers');

const PDF = 'data:application/pdf;base64,JVBERi0xLjQKJcOkw7zDtsOfCjEgMCBvYmoKPDw+PgplbmRvYmoKdHJhaWxlcgo8PD4+CiUlRU9GCg==';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let humas;
let w;
const bearer = (t) => ({ origin: null, headers: { Authorization: `Bearer ${t}` } });
const sebagai = (t, method, url, body) => api(method, url, { ...bearer(t), body });
const p = {};

const FORM = [
  { id: 'laptop', label: 'Bawa laptop?', tipe: 'ya-tidak', wajib: true },
  { id: 'level', label: 'Tingkat pengalaman', tipe: 'pilihan', wajib: true, opsi: ['Pemula', 'Menengah', 'Mahir'] },
  { id: 'topik', label: 'Topik yang diminati', tipe: 'centang', opsi: ['AI', 'Web', 'Data'] },
  { id: 'ktm', label: 'Unggah KTM', tipe: 'berkas', wajib: true, terima: ['jpg', 'png', 'pdf'] },
  { id: 'cv', label: 'CV (opsional)', tipe: 'berkas', terima: ['pdf'] },
];

before(async () => {
  await setup();
  humas = await loginAs('humas');
  const res = await api('POST', '/workshops', {
    session: humas,
    body: {
      nama: 'Uji Form Kustom', jenis: 'Workshop', mode: 'online', meetingUrl: '', tanggalMulai: '2031-05-10', tanggalSelesai: '2031-05-10',
      kuotaJenis: 'Terbatas', kuota: 3, status: 'publik', statusPendaftaran: 'dibuka', formPendaftaran: FORM,
    },
  });
  assert.equal(res.status, 201, res.body.message);
  w = res.body.data;
  for (const [k, nama, nim] of [['ketua', 'Ketua Hima', '2211598001'], ['a', 'Anggota A', '2211598002'], ['b', 'Anggota B', '2211598003'], ['c', 'Anggota C', '2211598004'], ['d', 'Anggota D', '2211598005']]) {
    p[k] = await createPeserta(nama, `${k}.rombongan@example.com`, 'rahasia123', { jenis: 'Mahasiswa', nim });
  }
});
after(async () => {
  const storage = require('../src/services/storage.service');
  for (const f of await query('SELECT file_path FROM registration_answers WHERE file_path IS NOT NULL')) storage.removeFile(f.file_path);
  await teardown();
});

test('definisi form: tampil di detail kegiatan & divalidasi', async () => {
  assert.deepEqual(w.formPendaftaran.map((q) => q.id), ['laptop', 'level', 'topik', 'ktm', 'cv']);
  assert.equal(w.izinkanRombongan, true);
  const salah = await api('POST', '/workshops', {
    session: humas,
    body: { nama: 'Uji Form Salah', tanggalMulai: '2031-05-11', mode: 'online', formPendaftaran: [{ label: 'Pilih satu', tipe: 'pilihan', opsi: ['Hanya satu'] }] },
  });
  assert.equal(salah.status, 400);
  assert.match(salah.body.message, /minimal 2 pilihan/);
});

test('daftar: jawaban wajib, pilihan & berkas divalidasi; humas melihat jawaban & berkas privat', async () => {
  const tanpa = await sebagai(p.d.token, 'POST', '/registrations', { workshopId: w.slug, jawaban: { laptop: 'ya' } });
  assert.equal(tanpa.status, 422);
  assert.match(tanpa.body.message, /Tingkat pengalaman/);
  const pilihanSalah = await sebagai(p.d.token, 'POST', '/registrations', { workshopId: w.slug, jawaban: { laptop: 'ya', level: 'Dewa', ktm: { dataUrl: PNG, nama: 'ktm.png' } } });
  assert.equal(pilihanSalah.status, 400);
  const cvBukanPdf = await sebagai(p.d.token, 'POST', '/registrations', { workshopId: w.slug, jawaban: { laptop: 'ya', level: 'Mahir', ktm: { dataUrl: PNG, nama: 'ktm.png' }, cv: { dataUrl: PNG, nama: 'cv.png' } } });
  assert.equal(cvBukanPdf.status, 400);
  // Tidak ada kursi yang terpakai oleh percobaan gagal
  assert.equal((await query('SELECT COUNT(*) AS n FROM registrations WHERE workshop_id = ?', [w.id]))[0].n, 0);

  const ok = await sebagai(p.d.token, 'POST', '/registrations', {
    workshopId: w.slug, jawaban: { laptop: 'ya', level: 'Menengah', topik: ['AI', 'Data'], ktm: { dataUrl: PNG, nama: 'ktm-d.png' }, cv: { dataUrl: PDF, nama: 'cv.pdf' } },
  });
  assert.equal(ok.status, 201, ok.body.message);
  const mine = ok.body.data.myRegistration;
  assert.equal(mine.formBelumLengkap, false);
  assert.deepEqual(mine.jawaban.map((j) => [j.questionId, j.jawaban]), [['laptop', 'Ya'], ['level', 'Menengah'], ['topik', 'AI, Data'], ['ktm', null], ['cv', null]]);

  const detail = await api('GET', `/workshops/${w.id}`, { session: humas });
  const peserta = detail.body.data.peserta.find((x) => x.nama === 'Anggota D');
  assert.equal(peserta.jawaban.find((j) => j.questionId === 'ktm').berkas.nama, 'ktm-d.png');

  // Berkas hanya lewat endpoint berizin; folder unggahan pendaftaran tidak bisa diakses langsung
  const berkas = await api('GET', `/registrations/${peserta.registrationId}/berkas/ktm`, { session: humas });
  assert.equal(berkas.status, 200);
  assert.match(berkas.headers.get('content-type'), /image\/png/);
  assert.equal((await sebagai(p.a.token, 'GET', `/registrations/${peserta.registrationId}/berkas/ktm`)).status, 403);
  const [f] = await query("SELECT file_path FROM registration_answers WHERE question_id = 'ktm'");
  assert.ok(f.file_path.startsWith('/uploads/pendaftaran/'), 'disimpan di folder privat');
});

test('rombongan: ketua mendaftarkan anggota lewat email/NIM; kuota penuh ditolak; anggota melengkapi form', async () => {
  const res = await sebagai(p.ketua.token, 'POST', '/registrations/rombongan', {
    workshopId: w.slug, namaRombongan: 'HIMA Sistem Informasi', ikutSertakanSaya: true,
    anggota: ['a.rombongan@example.com', '2211598003', 'c.rombongan@example.com', 'd.rombongan@example.com', 'tidakada@example.com'],
  });
  assert.equal(res.status, 201, res.body.message);
  const st = Object.fromEntries(res.body.data.hasil.map((h) => [h.kunci, h.status]));
  // Kuota 3: D sudah terdaftar (1) → ketua & A dapat kursi, B & C ditolak (kuota penuh, tanpa waiting list)
  assert.equal(st['2211598001'], 'terdaftar');
  assert.equal(st['a.rombongan@example.com'], 'terdaftar');
  assert.equal(st['2211598003'], 'gagal');
  assert.equal(st['c.rombongan@example.com'], 'gagal');
  assert.match(res.body.data.hasil.find((h) => h.kunci === '2211598003').pesan, /penuh/i);
  assert.equal(st['d.rombongan@example.com'], 'sudah-terdaftar');
  assert.equal(st['tidakada@example.com'], 'tidak-ditemukan');
  assert.equal(res.body.data.perluLengkapiForm, true);
  assert.equal(res.body.data.rombongan.nama, 'HIMA Sistem Informasi');
  assert.equal(res.body.data.rombongan.anggota.length, 2);

  // Anggota mendapat notifikasi & penanda form belum lengkap
  const [notif] = await query("SELECT judul FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1", [p.a.user.id]);
  assert.match(notif.judul, /Didaftarkan ke Uji Form Kustom/);
  const myA = (await sebagai(p.a.token, 'GET', '/registrations/my')).body.data.find((r) => r.workshopDbId === w.id);
  assert.equal(myA.formBelumLengkap, true);
  assert.equal(myA.rombongan.nama, 'HIMA Sistem Informasi');
  assert.equal(myA.rombongan.ketua, 'Ketua Hima');

  // Melengkapi form: wajib tetap diperiksa
  assert.equal((await sebagai(p.a.token, 'PUT', `/registrations/${myA.registrationId}/jawaban`, { jawaban: { laptop: 'tidak' } })).status, 422);
  const lengkap = await sebagai(p.a.token, 'PUT', `/registrations/${myA.registrationId}/jawaban`, { jawaban: { laptop: 'tidak', level: 'Pemula', ktm: { dataUrl: PDF, nama: 'ktm-a.pdf' } } });
  assert.equal(lengkap.status, 200, lengkap.body.message);
  assert.equal(lengkap.body.data.myRegistration.formBelumLengkap, false);
  // Ubah sebagian tanpa mengunggah ulang berkas yang sudah ada
  const ubah = await sebagai(p.a.token, 'PUT', `/registrations/${myA.registrationId}/jawaban`, { jawaban: { laptop: 'ya', level: 'Mahir' } });
  assert.equal(ubah.status, 200, ubah.body.message);
  assert.equal(ubah.body.data.myRegistration.jawaban.find((j) => j.questionId === 'ktm').berkas.nama, 'ktm-a.pdf');
  // Bukan pemilik
  assert.equal((await sebagai(p.b.token, 'PUT', `/registrations/${myA.registrationId}/jawaban`, { jawaban: {} })).status, 403);

  // Ketua melihat rombongannya; Humas melihat label rombongan di daftar peserta
  const rb = await sebagai(p.ketua.token, 'GET', `/registrations/rombongan/${w.slug}`);
  assert.equal(rb.body.data.anggota.length, 2);
  const detail = await api('GET', `/workshops/${w.id}`, { session: humas });
  assert.equal(detail.body.data.peserta.find((x) => x.nama === 'Anggota A').rombongan.nama, 'HIMA Sistem Informasi');
  assert.equal(detail.body.data.peserta.find((x) => x.nama === 'Anggota A').formBelumLengkap, false);
});

test('rombongan dapat dimatikan per kegiatan & validasi input', async () => {
  await api('PUT', `/workshops/${w.id}`, { session: humas, body: { izinkanRombongan: false } });
  const tolak = await sebagai(p.ketua.token, 'POST', '/registrations/rombongan', { workshopId: w.slug, namaRombongan: 'X', anggota: ['a.rombongan@example.com'] });
  assert.equal(tolak.status, 422);
  await api('PUT', `/workshops/${w.id}`, { session: humas, body: { izinkanRombongan: true } });
  assert.equal((await sebagai(p.ketua.token, 'POST', '/registrations/rombongan', { workshopId: w.slug, anggota: ['x@example.com'] })).status, 400, 'nama rombongan wajib');
  const banyak = Array.from({ length: 31 }, (_, i) => `orang${i}@example.com`);
  assert.equal((await sebagai(p.ketua.token, 'POST', '/registrations/rombongan', { workshopId: w.slug, namaRombongan: 'X', anggota: banyak })).status, 400);
  // Humas tidak bisa memakai endpoint rombongan peserta
  assert.equal((await api('POST', '/registrations/rombongan', { session: humas, body: { workshopId: w.slug } })).status, 403);
});
