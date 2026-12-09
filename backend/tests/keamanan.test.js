/** Temuan pengujian: kebocoran log audit, kebocoran tautan rapat, template yang dipakai terhapus */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

const LINK = 'https://zoom.us/j/9876543210';
const ymd = (offsetDays) => new Date(Date.now() + 7 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);

let humas;
let rektor;
let sekretariat;
let peserta;
let online;

before(async () => {
  await setup();
  [humas, rektor, sekretariat, peserta] = await Promise.all(['humas', 'rektor', 'sekretariat', 'peserta'].map(loginAs));
  // Kegiatan online publik yang diikuti peserta demo, dengan tautan rapat
  [online] = await query("SELECT id, slug FROM workshops WHERE mode = 'online' AND status <> 'dibatalkan' ORDER BY id LIMIT 1");
  assert.ok(online, 'seed harus memiliki kegiatan online');
  await query("UPDATE workshops SET meeting_url = ?, status = 'publik', tanggal_list = NULL WHERE id = ?", [LINK, online.id]);
  const [demo] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  await query(
    "INSERT INTO registrations (workshop_id, user_id, status) VALUES (?, ?, 'terdaftar') ON DUPLICATE KEY UPDATE status = 'terdaftar'",
    [online.id, demo.id]
  );
});
after(teardown);

test('log audit: halaman/endpoint sudah dihapus untuk semua peran', async () => {
  for (const session of [rektor, sekretariat, humas]) {
    assert.equal((await api('GET', '/audit-logs?action=auth&limit=5', { session })).status, 404);
  }
});

test('tautan rapat: tanpa login tidak pernah dikirim (daftar, detail, kalender)', async () => {
  await query('UPDATE workshops SET tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?', [ymd(1), ymd(1), online.id]);
  const list = await api('GET', '/workshops');
  assert.equal(list.body.data.find((w) => w.slug === online.slug).meetingUrl, null);
  const detail = await api('GET', `/workshops/${online.slug}`);
  assert.equal(detail.body.data.meetingUrl, null);
  const ics = await api('GET', `/workshops/${online.slug}/calendar.ics`);
  assert.ok(!String(ics.body).includes(LINK), 'kalender publik tidak boleh memuat tautan');
});

test('tautan rapat: peserta terdaftar baru menerima tautan mulai H-1', async () => {
  // H-7: belum boleh
  await query('UPDATE workshops SET tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?', [ymd(7), ymd(7), online.id]);
  let res = await api('GET', `/workshops/${online.slug}`, { session: peserta });
  assert.equal(res.body.data.meetingUrl, null);
  assert.equal(res.body.data.meetingUrlTersediaMulai, ymd(6));
  // H-1: boleh
  await query('UPDATE workshops SET tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?', [ymd(1), ymd(1), online.id]);
  res = await api('GET', `/workshops/${online.slug}`, { session: peserta });
  assert.equal(res.body.data.meetingUrl, LINK);
});

test('tautan rapat: peserta yang belum terdaftar tidak menerima tautan; staf selalu menerima', async () => {
  await query('UPDATE workshops SET tanggal_mulai = ?, tanggal_selesai = ? WHERE id = ?', [ymd(1), ymd(1), online.id]);
  const [lain] = await query(
    `SELECT u.nim FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'peserta'
     AND u.id NOT IN (SELECT user_id FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar','selesai')) LIMIT 1`, [online.id]
  );
  const { login } = require('./helpers');
  const orangLain = await login(lain.nim);
  assert.equal((await api('GET', `/workshops/${online.slug}`, { session: orangLain })).body.data.meetingUrl, null);
  assert.equal((await api('GET', `/workshops/${online.slug}`, { session: humas })).body.data.meetingUrl, LINK);
});

test('template yang dipilih saat "Ajukan sertifikat" ditandai dipakai dan tidak bisa dihapus', async () => {
  // Kegiatan UNAND tanpa pengajuan sertifikat → dijadikan selesai agar bisa diajukan
  const [w] = await query(
    `SELECT w.id FROM workshops w WHERE w.partner_id IS NULL AND w.status <> 'draft'
     AND NOT EXISTS (SELECT 1 FROM certificate_submissions s WHERE s.workshop_id = w.id) LIMIT 1`
  );
  assert.ok(w, 'seed harus memiliki kegiatan UNAND tanpa pengajuan sertifikat');
  await query("UPDATE workshops SET status = 'selesai' WHERE id = ?", [w.id]);
  const created = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Uji Hapus', desainKey: 'klasik' } });
  assert.equal(created.status, 201, created.body.message);
  const tplId = created.body.data.id;
  const sub = await api('POST', '/certificates/submissions', { session: humas, body: { workshopId: w.id, templateId: tplId } });
  assert.equal(sub.status, 201, sub.body.message);
  const [t] = await query('SELECT status FROM certificate_templates WHERE id = ?', [tplId]);
  assert.equal(t.status, 'dipakai');
  assert.equal((await api('DELETE', `/certificates/templates/${tplId}`, { session: humas })).status, 422);

  // Sekretariat tidak dapat mengganti template pengajuan ke template lain
  const lain = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Lain', desainKey: 'klasik' } });
  const ganti = await api('PATCH', `/certificates/submissions/${sub.body.data.id}/verify`, { session: sekretariat, body: { templateId: lain.body.data.id } });
  assert.equal(ganti.status, 422, ganti.body.message);
  const [cek] = await query('SELECT template_id FROM certificate_submissions WHERE id = ?', [sub.body.data.id]);
  assert.equal(cek.template_id, tplId);

  // Satu template hanya untuk satu kegiatan: kegiatan selesai lain ditolak
  const [w2] = await query(
    `SELECT w.id FROM workshops w WHERE w.partner_id IS NULL AND w.status <> 'draft' AND w.id <> ?
     AND NOT EXISTS (SELECT 1 FROM certificate_submissions s WHERE s.workshop_id = w.id) LIMIT 1`, [w.id]
  );
  if (w2) {
    await query("UPDATE workshops SET status = 'selesai' WHERE id = ?", [w2.id]);
    const res = await api('POST', '/certificates/submissions', { session: humas, body: { workshopId: w2.id, templateId: tplId } });
    assert.equal(res.status, 422, res.body.message);
    assert.match(res.body.message, /satu kegiatan/);
  }
});

test('template berstatus "dapat-dipakai" tetapi terpasang di pengajuan tetap tidak bisa dihapus (data lama)', async () => {
  const created = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Uji Data Lama', desainKey: 'klasik' } });
  const tplId = created.body.data.id;
  const [s] = await query('SELECT id FROM certificate_submissions ORDER BY id LIMIT 1');
  await query("UPDATE certificate_templates SET status = 'dapat-dipakai' WHERE id = ?", [tplId]);
  await query('UPDATE certificate_submissions SET template_id = ? WHERE id = ?', [tplId, s.id]);
  assert.equal((await api('DELETE', `/certificates/templates/${tplId}`, { session: humas })).status, 422);
});
