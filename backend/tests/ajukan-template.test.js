/** Kegiatan UNAND saja: Humas mengajukan template → Sekretariat tolak (catatan) / terima → Rektor menandatangani */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, PIN } = require('./helpers');

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let humas; let sekretariat; let rektor;
let workshop; let template; let submissionId;

const statusPengajuan = async () => (await query('SELECT * FROM certificate_submissions WHERE workshop_id = ?', [workshop.id]))[0];

before(async () => {
  await setup();
  humas = await loginAs('humas');
  sekretariat = await loginAs('sekretariat');
  rektor = await loginAs('rektor');
  [workshop] = await query(
    "SELECT id, nama FROM workshops WHERE partner_id IS NULL AND status NOT IN ('draft','dibatalkan') ORDER BY id LIMIT 1"
  );
  assert.ok(workshop, 'seed harus memiliki kegiatan UNAND tanpa mitra');
  await query('DELETE FROM certificate_submissions WHERE workshop_id = ?', [workshop.id]);
  const res = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Uji Ajukan', workshopId: workshop.id } });
  assert.equal(res.status, 201, res.body.message);
  template = res.body.data;
});
after(teardown);

test('template tanpa kegiatan terkait tidak bisa diajukan', async () => {
  const t = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Tanpa Kegiatan' } });
  const res = await api('POST', `/certificates/templates/${t.body.data.id}/ajukan`, { session: humas });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /kegiatan terkait/);
});

test('template kegiatan bersama mitra tidak diajukan dari Humas', async () => {
  const [w] = await query("SELECT id FROM workshops WHERE partner_id IS NOT NULL AND status NOT IN ('draft','dibatalkan') LIMIT 1");
  const t = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Kegiatan Mitra', workshopId: w.id } });
  const res = await api('POST', `/certificates/templates/${t.body.data.id}/ajukan`, { session: humas });
  assert.equal(res.status, 422);
  assert.match(res.body.message, /mitra/i);
});

test('Humas mengajukan template → Sekretariat; belum terlihat di Rektor', async () => {
  const res = await api('POST', `/certificates/templates/${template.id}/ajukan`, { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const s = await statusPengajuan();
  submissionId = s.id;
  assert.equal(s.status, 'menunggu-sekretariat');
  assert.equal(s.template_id, template.id);
  assert.ok(s.diajukan_at);
  const [notif] = await query("SELECT id FROM notifications WHERE role_code = 'sekretariat' AND link = ?", [`/sekretariat/sertifikat/${s.id}`]);
  assert.ok(notif, 'Sekretariat menerima notifikasi');

  const daftarSek = await api('GET', '/certificates/submissions', { session: sekretariat });
  assert.ok(daftarSek.body.data.some((x) => x.id === s.id));
  const daftarRektor = await api('GET', '/certificates/submissions', { session: rektor });
  assert.ok(!daftarRektor.body.data.some((x) => x.id === s.id), 'Rektor belum melihat sebelum diterima Sekretariat');

  const lagi = await api('POST', `/certificates/templates/${template.id}/ajukan`, { session: humas });
  assert.equal(lagi.status, 422, 'tidak bisa diajukan dua kali');
});

test('Sekretariat menolak wajib dengan catatan; pengajuan kembali ke Humas', async () => {
  const kosong = await api('POST', `/certificates/submissions/${submissionId}/reject`, { session: sekretariat, body: { catatan: '' } });
  assert.equal(kosong.status, 400);
  assert.equal((await api('POST', `/certificates/submissions/${submissionId}/reject`, { session: humas, body: { catatan: 'Nama rektor salah' } })).status, 403);

  const res = await api('POST', `/certificates/submissions/${submissionId}/reject`, { session: sekretariat, body: { catatan: 'Nama rektor salah ketik' } });
  assert.equal(res.status, 200, res.body.message);
  const s = await statusPengajuan();
  assert.equal(s.status, 'ditolak-sekretariat');
  assert.equal(s.catatan_tolak, 'Nama rektor salah ketik');

  const [notif] = await query("SELECT deskripsi FROM notifications WHERE role_code = 'humas' AND judul = 'Pengajuan Sertifikat Ditolak' ORDER BY id DESC LIMIT 1");
  assert.match(notif.deskripsi, /Nama rektor salah ketik/);

  // Template kembali bisa diedit; tampil dengan catatan penolakan di daftar template Humas
  const list = await api('GET', '/certificates/templates?library=0', { session: humas });
  const t = (list.body.data || []).find((x) => x.id === template.id);
  assert.equal(t.status, 'dapat-dipakai');
  assert.equal(t.pengajuan.status, 'ditolak-sekretariat');
  assert.equal(t.pengajuan.catatanTolak, 'Nama rektor salah ketik');

  assert.equal((await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: {} })).status, 422, 'yang ditolak tidak bisa diteruskan');
  const daftarRektor = await api('GET', '/certificates/submissions', { session: rektor });
  assert.ok(!daftarRektor.body.data.some((x) => x.id === submissionId));
});

test('Humas mengajukan ulang → Sekretariat menerima → Rektor menandatangani', async () => {
  assert.equal((await api('PUT', `/certificates/templates/${template.id}`, { session: humas, body: { nama: 'Template Uji Ajukan (perbaikan)' } })).status, 200);
  const ulang = await api('POST', `/certificates/templates/${template.id}/ajukan`, { session: humas });
  assert.equal(ulang.status, 200, ulang.body.message);
  assert.equal((await statusPengajuan()).status, 'menunggu-sekretariat');

  const tanpaNomor = await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: {} });
  assert.equal(tanpaNomor.status, 400, 'tidak bisa diteruskan tanpa mengisi nomor sertifikat');

  const terima = await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: { nomorMode: 'urut', nomorFormat: '{n}/UN16/TEST/2026', nomorAwal: 1 } });
  assert.equal(terima.status, 200, terima.body.message);
  assert.equal((await statusPengajuan()).status, 'menunggu-rektor');

  const daftarRektor = await api('GET', '/certificates/submissions', { session: rektor });
  assert.ok(daftarRektor.body.data.some((x) => x.id === submissionId), 'masuk ke Rektor setelah diterima');
  const ttd = await api('POST', `/certificates/submissions/${submissionId}/sign`, { session: rektor, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(ttd.status, 200, ttd.body.message);
  assert.equal((await statusPengajuan()).status, 'siap-dikirim');
});

test('pengajuan otomatis kegiatan UNAND dibuat sebagai draf (tidak langsung ke Sekretariat)', async () => {
  const [w] = await query(
    `SELECT w.id FROM workshops w WHERE w.partner_id IS NULL AND w.status NOT IN ('draft','dibatalkan') AND w.id <> ?
     ORDER BY w.id LIMIT 1`, [workshop.id]
  );
  await query('DELETE FROM certificate_submissions WHERE workshop_id = ?', [w.id]);
  const svc = require('../src/modules/certificates/certificates.service');
  const id = await svc.ensureSubmission(w.id);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [id]);
  assert.equal(s.status, 'draf');
  const daftarSek = await api('GET', '/certificates/submissions', { session: sekretariat });
  assert.ok(!daftarSek.body.data.some((x) => x.id === id), 'draf belum tampil di Sekretariat');
});
