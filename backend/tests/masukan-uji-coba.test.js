/**
 * Masukan uji coba (Des 2026):
 *  - jadwal yang sudah lewat tidak dapat dipakai saat membuat/mengedit kegiatan,
 *  - status selesai tepat pada jam selesai yang tampil (tanpa "batas_selesai"),
 *  - satu template sertifikat hanya untuk satu kegiatan; daftar hanya kegiatan yang dapat dipilih,
 *  - akun mitra di Kelola Pengguna hanya dapat diubah status akunnya; penanggung jawab (kontak Humas) diatur
 *    di Kelola Mitra dan TIDAK mengubah nama akun mitra (nama penandatangan sertifikat diatur mitra sendiri).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

const ymd = (offsetDays) => new Date(Date.now() + 7 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);
const jamLalu = () => {
  // Jam WIB 1 menit lalu (dibatasi 00:00 bila baru lewat tengah malam)
  const d = new Date(Date.now() + 7 * 3600000 - 60000);
  return d.toISOString().slice(0, 10) === ymd(0) ? d.toISOString().slice(11, 16) : '00:00';
};
let humas;
const body = (nama, extra = {}) => ({
  nama, jenis: 'Workshop', mode: 'online', meetingUrl: '', tanggalMulai: ymd(3), tanggalSelesai: ymd(3),
  waktuMulai: '09:00', waktuSelesai: '12:00', kuotaJenis: 'Tidak Terbatas', status: 'draft', ...extra,
});

before(async () => {
  await setup();
  humas = await loginAs('humas');
});
after(teardown);

test('kegiatan baru tidak boleh memakai jam yang sudah lewat hari ini', async () => {
  const jam = jamLalu();
  if (jam === '00:00') return; // tepat tengah malam: tidak ada jam lampau di hari ini
  const res = await api('POST', '/workshops', { session: humas, body: body('Uji Jam Lewat', { tanggalMulai: ymd(0), tanggalSelesai: ymd(0), waktuMulai: jam, waktuSelesai: '23:59' }) });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /sudah lewat/);
  // Jadwal per sesi: sesi pertama hari ini dengan jam lampau juga ditolak
  const sesi = await api('POST', '/workshops', { session: humas, body: body('Uji Sesi Lewat', {
    tanggalMulai: ymd(0), tanggalSelesai: ymd(1), waktuMulai: '23:58', waktuSelesai: '23:59',
    jadwalSesi: [{ tanggal: ymd(0), mulai: jam, selesai: '23:59' }, { tanggal: ymd(1), mulai: '09:00', selesai: '10:00' }],
  }) });
  assert.equal(sesi.status, 400);
});

test('mengedit: jadwal dipindah ke jam lampau ditolak; sesi berjalan boleh dipertahankan', async () => {
  const buat = await api('POST', '/workshops', { session: humas, body: body('Uji Edit Jadwal') });
  assert.equal(buat.status, 201, buat.body.message);
  const id = buat.body.data.id;
  const jam = jamLalu();
  if (jam !== '00:00') {
    const ubah = await api('PUT', `/workshops/${id}`, { session: humas, body: { tanggalMulai: ymd(0), tanggalSelesai: ymd(0), waktuMulai: jam, waktuSelesai: '23:59' } });
    assert.equal(ubah.status, 400);
  }
  // Kegiatan yang sedang berlangsung (dimulai kemarin) tetap bisa diedit tanpa mengubah jadwal
  await query("UPDATE workshops SET status = 'berlangsung', tanggal_mulai = ?, tanggal_selesai = ?, waktu_mulai = '08:00', waktu_selesai = '23:59' WHERE id = ?", [ymd(-1), ymd(1), id]);
  const judul = await api('PUT', `/workshops/${id}`, { session: humas, body: { nama: 'Uji Edit Jadwal (diubah)', tanggalMulai: ymd(-1), tanggalSelesai: ymd(1), waktuMulai: '08:00', waktuSelesai: '23:59' } });
  assert.equal(judul.status, 200, judul.body.message);
});

test('status selesai mengikuti jam selesai yang tampil, walau jadwal pernah dimajukan', async () => {
  const workshopsService = require('../src/modules/workshops/workshops.service');
  const [w] = await query("SELECT id FROM workshops WHERE status IN ('publik','berlangsung') ORDER BY id DESC LIMIT 1");
  // batas_selesai lama (sisa aturan lama) tidak lagi menunda status selesai
  await query("UPDATE workshops SET status = 'berlangsung', tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = NULL, jadwal_sesi = NULL, waktu_mulai = '00:00:00', waktu_selesai = '00:01:00', batas_selesai = ? WHERE id = ?",
    [ymd(-1), ymd(-1), `${ymd(2)} 20:00:00`, w.id]);
  await workshopsService.autoCompleteFinished();
  const [s] = await query('SELECT status FROM workshops WHERE id = ?', [w.id]);
  assert.equal(s.status, 'selesai');
});

test('satu template hanya untuk satu kegiatan', async () => {
  const unand = await query(
    "SELECT id FROM workshops WHERE partner_id IS NULL AND status NOT IN ('draft','dibatalkan','diajukan','ditolak') ORDER BY id DESC LIMIT 2"
  );
  const ids = unand.map((w) => w.id);
  await query("UPDATE workshops SET status = 'selesai' WHERE id IN (?)", [ids]);
  await query('DELETE FROM certificate_submissions WHERE workshop_id IN (?)', [ids]);
  const tpl = (await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Satu Kegiatan' } })).body.data;
  const dua = await api('POST', `/certificates/templates/${tpl.id}/pakai`, { session: humas, body: { workshopIds: ids } });
  assert.equal(dua.status, 400, 'tidak bisa sekaligus dua kegiatan');
  const satu = await api('POST', `/certificates/templates/${tpl.id}/pakai`, { session: humas, body: { workshopIds: [ids[0]] } });
  assert.equal(satu.status, 200, satu.body.message);
  assert.equal(satu.body.data.results[0].ok, true, satu.body.data.results[0].message);
  const lain = await api('POST', `/certificates/templates/${tpl.id}/pakai`, { session: humas, body: { workshopIds: [ids[1]] } });
  assert.equal(lain.body.data.results[0].ok, false);
  assert.match(lain.body.data.results[0].message, /sudah dipakai/);
  // Daftar pilihan: hanya kegiatan yang bisa dipilih (kegiatan lain tidak ditampilkan)
  const daftar = await api('GET', `/certificates/templates/${tpl.id}/kegiatan`, { session: humas });
  assert.equal(daftar.status, 200);
  assert.ok(daftar.body.data.every((w) => w.bisa), 'tidak ada kegiatan yang tidak dapat dipilih');
  assert.ok(!daftar.body.data.some((w) => w.id === ids[1]));
});

test('akun mitra di Kelola Pengguna: hanya status akun; penanggung jawab dari Kelola Mitra', async () => {
  const [akun] = await query("SELECT u.id, u.nama, u.email, u.partner_id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'mitra' AND u.email = 'mitra.telkom@unand.ac.id'");
  const res = await api('PUT', `/users/${akun.id}`, { session: humas, body: { nama: 'Diganti', email: 'ganti@example.com', status: 'Nonaktif' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.status, 'Nonaktif');
  assert.equal(res.body.data.nama, akun.nama, 'nama tidak berubah dari Kelola Pengguna');
  assert.equal(res.body.data.email, akun.email, 'email tidak berubah dari Kelola Pengguna');
  assert.ok(res.body.data.penanggungJawab, 'penanggung jawab instansi ikut ditampilkan');
  await api('PUT', `/users/${akun.id}`, { session: humas, body: { status: 'Aktif' } });
  // Penanggung jawab diubah di Kelola Mitra → nama akun mitra (nama penandatangan) TIDAK ikut berubah
  const pj = await api('PUT', `/partners/${akun.partner_id}`, { session: humas, body: { penanggungJawab: 'Budi Santoso' } });
  assert.equal(pj.status, 200, pj.body.message);
  assert.equal(pj.body.data.penanggungJawab, 'Budi Santoso');
  const [baru] = await query('SELECT nama FROM users WHERE id = ?', [akun.id]);
  assert.equal(baru.nama, akun.nama);
  // Mitra baru: akun instansi memakai nama instansi, bukan nama penanggung jawab
  const m = await api('POST', '/partners', { session: humas, body: { nama: 'CV Uji PJ', jenis: 'Eksternal', penanggungJawab: 'Sinta Lestari', emailPenanggungJawab: 'Sinta@CVUji.co.id', email: 'cv.uji.pj@example.com' } });
  assert.equal(m.status, 201, m.body.message);
  assert.equal(m.body.data.emailPenanggungJawab, 'sinta@cvuji.co.id');
  const salah = await api('PUT', `/partners/${m.body.data.id}`, { session: humas, body: { emailPenanggungJawab: 'bukan-email' } });
  assert.equal(salah.status, 400);
  const [u] = await query('SELECT nama FROM users WHERE email = ?', ['cv.uji.pj@example.com']);
  assert.equal(u.nama, 'CV Uji PJ');
});
