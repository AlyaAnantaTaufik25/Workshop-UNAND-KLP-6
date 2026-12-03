/** Status kegiatan otomatis mengikuti jadwal: berlangsung saat jam mulai, selesai saat jam selesai lewat */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, query } = require('./helpers');
const workshopsService = require('../src/modules/workshops/workshops.service');

const ymd = (offsetDays) => new Date(Date.now() + 7 * 3600000 + offsetDays * 86400000).toISOString().slice(0, 10);
let lewat; let hariIni; let mendatang; let dibatalkan; let mulaiHariIni;

before(async () => {
  await setup();
  const rows = await query("SELECT id FROM workshops WHERE status IN ('publik','berlangsung') ORDER BY id LIMIT 4");
  [lewat, hariIni, mendatang, mulaiHariIni] = rows.map((r) => r.id);
  // Lewat kemarin → harus selesai; berakhir hari ini & mendatang → tetap
  await query("UPDATE workshops SET status = 'berlangsung', status_presensi = 'dibuka', tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = NULL WHERE id = ?", [ymd(-3), ymd(-1), lewat]);
  await query("UPDATE workshops SET status = 'berlangsung', tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = NULL, waktu_selesai = '23:59:59' WHERE id = ?", [ymd(-1), ymd(0), hariIni]);
  // Publik, dimulai hari ini pukul 00.00 & berakhir 23.59 → otomatis berlangsung
  await query("UPDATE workshops SET status = 'publik', tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = NULL, waktu_mulai = '00:00:00', waktu_selesai = '23:59:59' WHERE id = ?", [ymd(0), ymd(0), mulaiHariIni]);
  await query("UPDATE workshops SET status = 'publik', tanggal_mulai = ?, tanggal_selesai = ?, tanggal_list = NULL WHERE id = ?", [ymd(5), ymd(6), mendatang]);
  [{ id: dibatalkan }] = await query("SELECT id FROM workshops WHERE status = 'dibatalkan' LIMIT 1").then((r) => (r.length ? r : [{ id: null }]));
  if (dibatalkan) await query('UPDATE workshops SET tanggal_selesai = ? WHERE id = ?', [ymd(-10), dibatalkan]);
  const [demo] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  await query("INSERT INTO registrations (workshop_id, user_id, status) VALUES (?, ?, 'terdaftar') ON DUPLICATE KEY UPDATE status = 'terdaftar'", [lewat, demo.id]);
  await query('DELETE FROM certificate_submissions WHERE workshop_id = ?', [lewat]);
});
after(teardown);

test('tanggal pelaksanaan lewat → selesai: presensi ditutup, pendaftaran selesai, pengajuan sertifikat dibuat', async () => {
  const n = await workshopsService.autoCompleteFinished();
  assert.ok(n >= 1);
  const [w] = await query('SELECT status, status_presensi FROM workshops WHERE id = ?', [lewat]);
  assert.equal(w.status, 'selesai');
  assert.equal(w.status_presensi, 'ditutup');
  const regs = await query("SELECT status FROM registrations WHERE workshop_id = ? AND status IN ('terdaftar','selesai')", [lewat]);
  assert.ok(regs.length >= 1 && regs.every((r) => r.status === 'selesai'), 'pendaftaran terdaftar → selesai');
  const subs = await query('SELECT id FROM certificate_submissions WHERE workshop_id = ?', [lewat]);
  assert.equal(subs.length, 1, 'permintaan tanda tangan sertifikat dibuat otomatis');
  const [log] = await query("SELECT description FROM audit_logs WHERE action = 'workshop.auto_complete' ORDER BY id DESC LIMIT 1");
  assert.ok(log, 'tercatat di log audit');
});

test('kegiatan yang berakhir hari ini, mendatang, atau dibatalkan tidak diubah', async () => {
  const [a] = await query('SELECT status FROM workshops WHERE id = ?', [hariIni]);
  const [b] = await query('SELECT status FROM workshops WHERE id = ?', [mendatang]);
  assert.equal(a.status, 'berlangsung');
  assert.equal(b.status, 'publik');
  if (dibatalkan) {
    const [c] = await query('SELECT status FROM workshops WHERE id = ?', [dibatalkan]);
    assert.equal(c.status, 'dibatalkan');
  }
  // Dijalankan ulang tidak membuat pengajuan ganda
  await workshopsService.autoCompleteFinished();
  const subs = await query('SELECT id FROM certificate_submissions WHERE workshop_id = ?', [lewat]);
  assert.equal(subs.length, 1);
});

test('jam mulai tiba → kegiatan publik otomatis berlangsung; jam selesai lewat → selesai', async () => {
  const [c] = await query('SELECT status FROM workshops WHERE id = ?', [mulaiHariIni]);
  assert.equal(c.status, 'berlangsung');
  // Jam selesai hari ini sudah lewat (sesi tunggal) → selesai
  await query("UPDATE workshops SET waktu_mulai = '00:00:00', waktu_selesai = '00:01:00' WHERE id = ?", [mulaiHariIni]);
  const besok = new Date(Date.now() + 86400000);
  await workshopsService.autoCompleteFinished(besok);
  const [d] = await query('SELECT status, status_presensi FROM workshops WHERE id = ?', [mulaiHariIni]);
  assert.equal(d.status, 'selesai');
  assert.equal(d.status_presensi, 'ditutup');
});
