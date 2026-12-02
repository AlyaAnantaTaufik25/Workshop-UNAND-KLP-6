/** Pengingat harian link pertemuan kegiatan online: H-7 s.d. H-1 ke mitra, mulai H-3 juga ke Humas */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');
const { sendMeetingLinkReminders } = require('../src/services/scheduler.service');

const hari = (n) => new Date(Date.now() + 7 * 3600000 + n * 86400000).toISOString().slice(0, 10);
let humas;
const ids = {};

async function buat(kunci, offset, body) {
  const res = await api('POST', '/workshops', { session: humas, body: {
    nama: `Uji Link ${kunci}`, jenis: 'Seminar', mode: 'online', tanggalMulai: hari(offset), tanggalSelesai: hari(offset), ...body,
  } });
  assert.equal(res.status, 201, res.body.message);
  ids[kunci] = res.body.data.id;
}
const notifUntuk = (id, roleCode) => query(
  "SELECT partner_id, judul, deskripsi FROM notifications WHERE role_code = ? AND link LIKE ? AND judul LIKE '%link pertemuan%'",
  [roleCode, `%/${id}`]
);

before(async () => {
  await setup();
  humas = await loginAs('humas');
  await buat('mitraH5', 5, { penyelenggara: 'PT Semen Padang', penyelenggara2: 'Bank Nagari' });
  await buat('mitraH2', 2, { penyelenggara: 'PT Semen Padang', penyelenggara2: 'Bank Nagari' });
  await buat('unandH6', 6, { status: 'publik' });
  await buat('adaLink', 2, { penyelenggara: 'PT Semen Padang', meetingUrl: 'https://zoom.us/j/123' });
  await buat('jauh', 10, { penyelenggara: 'PT Semen Padang' });
});
after(teardown);

test('H-5 bermitra: kedua mitra diingatkan, Humas belum', async () => {
  const n = await sendMeetingLinkReminders();
  assert.ok(n >= 3);
  const mitra = await notifUntuk(ids.mitraH5, 'mitra');
  assert.equal(mitra.length, 2, 'satu notifikasi per mitra');
  assert.match(mitra[0].deskripsi, /H-5/);
  assert.equal((await notifUntuk(ids.mitraH5, 'humas')).length, 0);
});

test('H-2 bermitra: mitra & Humas diingatkan', async () => {
  assert.equal((await notifUntuk(ids.mitraH2, 'mitra')).length, 2);
  const h = await notifUntuk(ids.mitraH2, 'humas');
  assert.equal(h.length, 1);
  assert.match(h[0].judul, /H-2/);
  assert.match(h[0].deskripsi, /ingatkan mitra/);
});

test('kegiatan UNAND online diingatkan ke Humas sejak H-7; yang sudah ada link / > H-7 tidak', async () => {
  assert.equal((await notifUntuk(ids.unandH6, 'humas')).length, 1);
  assert.equal((await notifUntuk(ids.adaLink, 'mitra')).length, 0);
  assert.equal((await notifUntuk(ids.jauh, 'mitra')).length, 0);
});

test('hanya sekali per hari; link diisi → pengingat berhenti', async () => {
  assert.equal(await sendMeetingLinkReminders(), 0, 'dijalankan ulang di hari yang sama tidak mengirim lagi');
  // Hari berikutnya (simulasi: hapus catatan hari ini) — kegiatan yang sudah diisi linknya tidak diingatkan lagi
  await query("UPDATE workshops SET meeting_url = 'https://zoom.us/j/999' WHERE id = ?", [ids.mitraH5]);
  await query('DELETE FROM meeting_link_reminders');
  await query('DELETE FROM notifications WHERE link LIKE ?', [`%/${ids.mitraH5}`]);
  await sendMeetingLinkReminders();
  assert.equal((await notifUntuk(ids.mitraH5, 'mitra')).length, 0);
});

test('daftar kegiatan menandai link yang belum diisi', async () => {
  const res = await api('GET', `/workshops/${ids.mitraH2}`, { session: humas });
  assert.equal(res.body.data.linkBelumDiisi, true);
  assert.equal(res.body.data.sisaHariMulai, 2);
});
