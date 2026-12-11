/**
 * Satu template hanya untuk satu kegiatan, dan hanya untuk kegiatan yang SUDAH SELESAI.
 * Kegiatan UNAND: Humas "Pakai untuk kegiatan" → langsung diajukan ke Sekretariat → tolak (catatan) / terima → Rektor.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, PIN } = require('./helpers');

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let humas; let sekretariat; let rektor; let mitra;
let workshop; let workshop2; let template; let submissionId;

const statusPengajuan = async (wid = workshop.id) => (await query('SELECT * FROM certificate_submissions WHERE workshop_id = ?', [wid]))[0];
const pakai = (tplId, workshopIds, session = humas) => api('POST', `/certificates/templates/${tplId}/pakai`, { session, body: { workshopIds } });

before(async () => {
  await setup();
  [humas, sekretariat, rektor, mitra] = await Promise.all(['humas', 'sekretariat', 'rektor', 'mitra'].map(loginAs));
  const unand = await query(
    "SELECT id, nama FROM workshops WHERE partner_id IS NULL AND status NOT IN ('draft','dibatalkan','diajukan','ditolak') ORDER BY id LIMIT 3"
  );
  assert.ok(unand.length >= 3, 'seed harus memiliki minimal 3 kegiatan UNAND');
  [workshop, workshop2] = unand;
  await query("UPDATE workshops SET status = 'selesai' WHERE id IN (?)", [[workshop.id, workshop2.id]]);
  await query("UPDATE workshops SET status = 'publik' WHERE id = ?", [unand[2].id]);
  await query('DELETE FROM certificate_submissions WHERE workshop_id IN (?)', [unand.map((w) => w.id)]);
  const res = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Uji Ajukan', workshopId: workshop.id } });
  assert.equal(res.status, 201, res.body.message);
  template = res.body.data;
});
after(teardown);

test('template berdiri sendiri; daftar kegiatan yang bisa dipakai hanya kegiatan selesai', async () => {
  assert.deepEqual(template.pemakaian, [], 'template baru belum terikat kegiatan mana pun');
  const res = await api('GET', `/certificates/templates/${template.id}/kegiatan`, { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const ids = res.body.data.map((w) => w.id);
  assert.ok(ids.includes(workshop.id) && ids.includes(workshop2.id));
  const [belum] = await query("SELECT id FROM workshops WHERE status = 'publik' AND partner_id IS NULL LIMIT 1");
  assert.ok(!ids.includes(belum.id), 'kegiatan yang belum selesai tidak ditawarkan');
  const ditolak = await pakai(template.id, [belum.id]);
  assert.equal(ditolak.body.data.results[0].ok, false);
  assert.match(ditolak.body.data.results[0].message, /belum selesai/);
  assert.equal(await statusPengajuan(belum.id), undefined, 'tidak ada pengajuan untuk kegiatan yang belum selesai');
});

test('form Tambah Template: daftar kegiatan untuk template baru (sebelum template dibuat)', async () => {
  const res = await api('GET', '/certificates/templates/baru/kegiatan', { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const ids = res.body.data.map((w) => w.id);
  assert.ok(ids.includes(workshop.id) && ids.includes(workshop2.id), 'kegiatan selesai ditawarkan');
  const [belum] = await query("SELECT id FROM workshops WHERE status = 'publik' AND partner_id IS NULL LIMIT 1");
  assert.ok(!ids.includes(belum.id), 'kegiatan yang belum selesai tidak ditawarkan');
  const mitraRes = await api('GET', '/certificates/templates/baru/kegiatan', { session: mitra });
  assert.equal(mitraRes.status, 200, mitraRes.body.message);
  assert.ok(!mitraRes.body.data.some((w) => w.id === workshop.id), 'mitra hanya melihat kegiatan instansinya');
});

test('satu template untuk satu kegiatan UNAND → langsung diajukan ke Sekretariat; kegiatan lain ditolak', async () => {
  assert.equal((await pakai(template.id, [workshop.id, workshop2.id])).status, 400, 'tidak bisa sekaligus dua kegiatan');
  const res = await pakai(template.id, [workshop.id]);
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.berhasil, 1);
  assert.equal(res.body.data.template.pemakaian.length, 1);
  const s1 = await statusPengajuan(workshop.id);
  assert.equal(s1.status, 'menunggu-sekretariat');
  assert.equal(s1.template_id, template.id);
  const kedua = await pakai(template.id, [workshop2.id]);
  assert.equal(kedua.body.data.results[0].ok, false);
  assert.match(kedua.body.data.results[0].message, /sudah dipakai/);
  const s = await statusPengajuan();
  submissionId = s.id;
  const [notif] = await query("SELECT id FROM notifications WHERE role_code = 'sekretariat' AND link = ?", [`/sekretariat/sertifikat/${s.id}`]);
  assert.ok(notif, 'Sekretariat menerima notifikasi');
  const daftarRektor = await api('GET', '/certificates/submissions', { session: rektor });
  assert.ok(!daftarRektor.body.data.some((x) => x.id === s.id), 'Rektor belum melihat sebelum diterima Sekretariat');

  const lagi = await pakai(template.id, [workshop.id]);
  assert.equal(lagi.body.data.results[0].ok, false, 'tidak bisa diajukan dua kali');
  // Mitra tidak bisa memakai template milik UNAND
  assert.equal((await pakai(template.id, [workshop.id], mitra)).status, 403);
});

test('Sekretariat menolak wajib dengan catatan; pengajuan kembali ke Humas', async () => {
  const kosong = await api('POST', `/certificates/submissions/${submissionId}/reject`, { session: sekretariat, body: { catatan: '' } });
  assert.equal(kosong.status, 400);
  const res = await api('POST', `/certificates/submissions/${submissionId}/reject`, { session: sekretariat, body: { catatan: 'Nama rektor salah ketik' } });
  assert.equal(res.status, 200, res.body.message);
  const s = await statusPengajuan();
  assert.equal(s.status, 'ditolak-sekretariat');

  const list = await api('GET', '/certificates/templates?library=0', { session: humas });
  const t = (list.body.data || []).find((x) => x.id === template.id);
  const p = t.pemakaian.find((x) => x.workshopId === workshop.id);
  assert.equal(p.status, 'ditolak-sekretariat');
  assert.equal(p.catatanTolak, 'Nama rektor salah ketik');
  assert.equal((await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: {} })).status, 422, 'yang ditolak tidak bisa diteruskan');
});

test('Humas mengajukan ulang → Sekretariat menerima → Rektor menandatangani', async () => {
  const ulang = await pakai(template.id, [workshop.id]);
  assert.equal(ulang.body.data.results[0].ok, true, ulang.body.data.results[0].message);
  assert.equal((await statusPengajuan()).status, 'menunggu-sekretariat');

  const tanpaNomor = await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: {} });
  assert.equal(tanpaNomor.status, 400, 'tidak bisa diteruskan tanpa mengisi nomor sertifikat');
  const terima = await api('POST', `/certificates/submissions/${submissionId}/forward`, { session: sekretariat, body: { nomorMode: 'urut', nomorFormat: '{n}/UN16/TEST/2026', nomorAwal: 1 } });
  assert.equal(terima.status, 200, terima.body.message);
  const ttd = await api('POST', `/certificates/submissions/${submissionId}/sign`, { session: rektor, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(ttd.status, 200, ttd.body.message);
  assert.equal((await statusPengajuan()).status, 'siap-dikirim');

  // Template yang sudah ditandatangani desainnya terkunci
  const edit = await api('PUT', `/certificates/templates/${template.id}`, { session: humas, body: { nama: 'Ubah' } });
  assert.equal(edit.status, 422);
});

test('pengajuan otomatis hanya untuk kegiatan selesai, dibuat sebagai draf', async () => {
  const svc = require('../src/modules/certificates/certificates.service');
  const [belum] = await query("SELECT id FROM workshops WHERE status = 'publik' AND partner_id IS NULL LIMIT 1");
  assert.equal(await svc.ensureSubmission(belum.id), null, 'kegiatan belum selesai tidak dibuatkan pengajuan');
  const [w] = await query(
    `SELECT w.id FROM workshops w WHERE w.partner_id IS NULL AND w.status NOT IN ('draft','dibatalkan','diajukan','ditolak') AND w.id NOT IN (?, ?, ?)
     ORDER BY w.id LIMIT 1`, [workshop.id, workshop2.id, belum.id]
  );
  await query("UPDATE workshops SET status = 'selesai' WHERE id = ?", [w.id]);
  await query('DELETE FROM certificate_submissions WHERE workshop_id = ?', [w.id]);
  const id = await svc.ensureSubmission(w.id);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [id]);
  assert.equal(s.status, 'draf');
});
