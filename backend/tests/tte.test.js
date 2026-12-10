/** Alur tanda tangan elektronik: PIN, penguncian PIN, Mitra → Sekretariat → Rektor → Sekretariat kirim, nomor, stempel, audit + hash, PDF & verifikasi */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login, query, PIN } = require('./helpers');

const SIGNATURE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const STAMP = SIGNATURE;
let submission;
let mitra;
let rektor;
let sekretariat;

before(async () => {
  await setup();
  [submission] = await query("SELECT id, workshop_id, perlu_rektor FROM certificate_submissions WHERE status = 'menunggu-mitra' AND perlu_rektor = 1 LIMIT 1");
  assert.ok(submission, 'seed harus memiliki pengajuan yang menunggu TTE mitra');
  mitra = await loginAs('mitra');
  rektor = await loginAs('rektor');
  sekretariat = await loginAs('sekretariat');
});
after(teardown);

test('PIN salah ditolak dengan sisa percobaan, status tidak berubah', async () => {
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: '000000', signature: SIGNATURE } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /Sisa 4 percobaan/);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'menunggu-mitra');
});

test('Rektor tidak bisa menandatangani sebelum Mitra', async () => {
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: rektor, body: { pin: PIN } });
  assert.equal(res.status, 422);
});

test('stempel bukan PNG/JPG ditolak dengan pesan jelas (tidak diabaikan diam-diam)', async () => {
  const gif = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: PIN, signature: SIGNATURE, stamp: gif } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /PNG atau JPG/);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'menunggu-mitra', 'belum ditandatangani');
});

test('stempel tanpa tanda tangan ditolak (stempel hanya dipakai setelah ada TTD)', async () => {
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: PIN, stamp: STAMP, namaPenandatangan: 'Ir. Budi Santoso' } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /Stempel hanya dapat dipakai setelah tanda tangan/);
});

test('nama penandatangan mitra wajib diisi (bukan nama peserta / akun)', async () => {
  await query('UPDATE partners p JOIN workshops w ON w.partner_id = p.id SET p.ttd_nama = NULL, p.ttd_jabatan = NULL WHERE w.id = ?', [submission.workshop_id]);
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /Nama penandatangan wajib diisi/);
  const pendek = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: PIN, signature: SIGNATURE, namaPenandatangan: 'ab' } });
  assert.equal(pendek.status, 400);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'menunggu-mitra');
});

test('Mitra menandatangani (+stempel) → Sekretariat; tanda tangan tersimpan di disk; audit dengan hash dokumen', async () => {
  const posisi = { ttd: { x: 120, y: 30, s: 1.4 }, stempel: { x: 999, y: -5, s: 9 } };
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: mitra, body: { pin: PIN, signature: SIGNATURE, stamp: STAMP, posisi, namaPenandatangan: '  Ir. Budi   Santoso, M.T. ', jabatanPenandatangan: 'Direktur Utama' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.penandatanganMitra, 'Ir. Budi Santoso, M.T.');
  assert.equal(res.body.data.jabatanMitra, 'Direktur Utama');
  // Isian diingat per instansi untuk tanda tangan berikutnya
  const [pt] = await query('SELECT p.ttd_nama, p.ttd_jabatan FROM partners p JOIN workshops w ON w.partner_id = p.id WHERE w.id = ?', [submission.workshop_id]);
  assert.deepEqual({ ...pt }, { ttd_nama: 'Ir. Budi Santoso, M.T.', ttd_jabatan: 'Direktur Utama' });
  const [s] = await query('SELECT status, mitra_signature, mitra_stamp, mitra_ttd_posisi FROM certificate_submissions WHERE id = ?', [submission.id]);
  // Posisi TTD & stempel tersimpan (dibatasi ke area slot)
  assert.deepEqual(JSON.parse(s.mitra_ttd_posisi), { ttd: { x: 120, y: 30, s: 1.4 }, stempel: { x: 190, y: 0, s: 2 } });
  assert.equal(s.status, 'menunggu-sekretariat');
  assert.match(s.mitra_signature, /^\/uploads\/signatures\//);
  assert.match(s.mitra_stamp, /^\/uploads\/stamps\//);
  const [log] = await query("SELECT doc_hash, ip FROM audit_logs WHERE action = 'certificate.sign' AND entity_id = ? ORDER BY id DESC LIMIT 1", [submission.id]);
  assert.match(log.doc_hash, /^[0-9a-f]{64}$/);
  assert.ok(log.ip);
});

test('Rektor belum bisa TTD sebelum diteruskan Sekretariat; nomor sertifikat wajib diisi', async () => {
  assert.equal((await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: rektor, body: { pin: PIN, signature: SIGNATURE } })).status, 422);
  const badUrut = await api('POST', `/certificates/submissions/${submission.id}/forward`, { session: sekretariat, body: { nomorMode: 'urut', nomorFormat: '' } });
  assert.equal(badUrut.status, 400);
  const bad = await api('POST', `/certificates/submissions/${submission.id}/forward`, { session: sekretariat, body: { nomorMode: 'sama', nomorFormat: '' } });
  assert.equal(bad.status, 400);
  assert.equal((await api('POST', `/certificates/submissions/${submission.id}/forward`, { session: mitra, body: {} })).status, 403);
});

test('Sekretariat menyimpan nomor urut lalu meneruskan ke Rektor', async () => {
  const res = await api('POST', `/certificates/submissions/${submission.id}/forward`, { session: sekretariat, body: { nomorMode: 'urut', nomorFormat: '{n}/UJI/TTE/2026', nomorAwal: 7 } });
  assert.equal(res.status, 200, res.body.message);
  const [s] = await query('SELECT status, nomor_mode, nomor_format, nomor_awal, diteruskan_at FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'menunggu-rektor');
  assert.equal(s.nomor_format, '{n}/UJI/TTE/2026');
  assert.equal(Number(s.nomor_awal), 7);
  assert.ok(s.diteruskan_at);
});

test('Rektor menandatangani → kembali ke Sekretariat (siap dikirim), belum terbit', async () => {
  const res = await api('POST', `/certificates/submissions/${submission.id}/sign`, { session: rektor, body: { pin: PIN, signature: SIGNATURE } });
  assert.equal(res.status, 200, res.body.message);
  const [s] = await query('SELECT status FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'siap-dikirim');
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM certificates WHERE workshop_id = ?', [submission.workshop_id]);
  assert.equal(Number(n), 0);
});

test('Sekretariat mengirim → sertifikat terbit dengan nomor urut sesuai format', async () => {
  // Kegiatan yang melibatkan UNAND diterbitkan Sekretariat Rektor, bukan mitra
  const olehMitra = await api('POST', `/certificates/submissions/${submission.id}/send`, { session: mitra });
  assert.equal(olehMitra.status, 403, 'mitra tidak boleh menerbitkan sertifikat kegiatan bersama UNAND');
  const res = await api('POST', `/certificates/submissions/${submission.id}/send`, { session: sekretariat });
  assert.equal(res.status, 200, res.body.message);
  const [s] = await query('SELECT status, dikirim_at FROM certificate_submissions WHERE id = ?', [submission.id]);
  assert.equal(s.status, 'diterbitkan');
  assert.ok(s.dikirim_at);
  const nomor = (await query('SELECT nomor FROM certificates WHERE workshop_id = ? ORDER BY nomor', [submission.workshop_id])).map(r => r.nomor);
  assert.ok(nomor.length > 0);
  assert.equal(nomor[0], '007/UJI/TTE/2026');
  assert.equal(new Set(nomor).size, nomor.length);
  assert.equal((await api('POST', `/certificates/submissions/${submission.id}/send`, { session: sekretariat })).status, 422);
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM certificates WHERE workshop_id = ?', [submission.workshop_id]);
  assert.ok(Number(n) > 0);
  const [issue] = await query("SELECT description FROM audit_logs WHERE action = 'certificate.issue' AND entity_id = ?", [submission.id]);
  assert.ok(issue);
});

test('PDF sertifikat: pemilik boleh, peserta lain ditolak; verifikasi publik sah', async () => {
  const [cert] = await query(
    `SELECT c.code, c.nomor, u.nim FROM certificates c JOIN users u ON u.id = c.user_id WHERE c.workshop_id = ? LIMIT 1`, [submission.workshop_id]
  );
  const owner = await login(cert.nim);
  const pdf = await api('GET', `/certificates/issued/${encodeURIComponent(cert.code)}/pdf`, { session: owner });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  const [other] = await query(
    "SELECT u.nim FROM users u JOIN roles r ON r.id = u.role_id WHERE r.code = 'peserta' AND u.nim <> ? LIMIT 1", [cert.nim]
  );
  const intruder = await login(other.nim);
  assert.equal((await api('GET', `/certificates/issued/${encodeURIComponent(cert.code)}/pdf`, { session: intruder })).status, 403);
  const verify = await api('GET', `/certificates/verify/${encodeURIComponent(cert.nomor)}`);
  assert.equal(verify.status, 200);
  assert.equal(verify.body.data.valid, true);
  assert.match(verify.body.data.kodeKeaslian, /^[0-9A-F]{12}$/);
  assert.equal(verify.body.data.penandatangan.length, 2);
  assert.ok(verify.body.data.penandatangan.some((p) => p.nama === 'Ir. Budi Santoso, M.T.' && p.peran === 'Direktur Utama'), 'nama & jabatan isian mitra tampil di verifikasi');
  assert.equal((await api('GET', '/certificates/verify/NOMOR-PALSU')).status, 404);
});

test('PIN dikunci setelah 5 kali salah, PIN benar pun ditolak selama terkunci', async () => {
  let res;
  for (let i = 0; i < 5; i++) res = await api('POST', '/auth/me/pin/verify', { session: rektor, body: { pin: '999999' } });
  assert.equal(res.status, 429);
  const blocked = await api('POST', '/auth/me/pin/verify', { session: rektor, body: { pin: PIN } });
  assert.equal(blocked.status, 429);
  const actions = (await query("SELECT action FROM audit_logs WHERE action LIKE 'tte.pin_%'")).map((r) => r.action);
  assert.ok(actions.includes('tte.pin_locked'));
  assert.ok(actions.includes('tte.pin_blocked'));
});

test('Sekretariat membubuhkan TTD a.n. Rektor (diwakilkan): validasi mandat, kata sandi, tercatat & diverifikasi', async () => {
  const [w] = await query(
    `SELECT s.id, s.workshop_id FROM certificate_submissions s WHERE s.perlu_rektor = 1 AND s.id <> ? ORDER BY s.id LIMIT 1`, [submission.id]
  );
  assert.ok(w, 'butuh pengajuan lain');
  await query("UPDATE certificate_submissions SET status = 'menunggu-rektor', rektor_signed_at = NULL, rektor_signed_by = NULL, nomor_mode = 'sama', nomor_format = 'WAKIL/2026' WHERE id = ?", [w.id]);
  const url = `/certificates/submissions/${w.id}/sign-wakil`;
  const base = { password: 'password123', signature: SIGNATURE, stamp: STAMP, mandat: 'Surat Kuasa Rektor No. 12/UN16/2026', setuju: true };
  assert.equal((await api('POST', url, { session: rektor, body: base })).status, 403, 'hanya Sekretariat');
  assert.equal((await api('POST', url, { session: sekretariat, body: { ...base, setuju: false } })).status, 400);
  assert.equal((await api('POST', url, { session: sekretariat, body: { ...base, mandat: '' } })).status, 400);
  assert.equal((await api('POST', url, { session: sekretariat, body: { ...base, signature: '' } })).status, 400);
  const salah = await api('POST', url, { session: sekretariat, body: { ...base, password: 'salah-sekali' } });
  assert.equal(salah.status, 400);
  assert.match(salah.body.message, /Kata sandi salah/);
  const ok = await api('POST', url, { session: sekretariat, body: base });
  assert.equal(ok.status, 200, ok.body.message);
  assert.equal(ok.body.data.ttdRektorDiwakilkan, true);
  const [s] = await query(
    `SELECT s.status, s.rektor_mandat, s.rektor_stamp, r.code AS penandatangan, w.code AS pewakil FROM certificate_submissions s
     JOIN users u ON u.id = s.rektor_signed_by JOIN roles r ON r.id = u.role_id
     JOIN users uw ON uw.id = s.rektor_diwakilkan_by JOIN roles w ON w.id = uw.role_id WHERE s.id = ?`, [w.id]);
  assert.equal(s.status, 'siap-dikirim');
  assert.equal(s.penandatangan, 'rektor', 'penandatangan tetap Rektor');
  assert.equal(s.pewakil, 'sekretariat');
  assert.match(s.rektor_stamp, /^\/uploads\/stamps\//);
  const [log] = await query("SELECT doc_hash FROM audit_logs WHERE action = 'certificate.sign_wakil' AND entity_id = ?", [w.id]);
  assert.match(log.doc_hash, /^[0-9a-f]{64}$/);
  const [notif] = await query("SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id JOIN roles r ON r.id = u.role_id WHERE r.code = 'rektor' AND n.judul = 'TTD Anda Dibubuhkan Sekretariat'");
  assert.ok(notif, 'Rektor diberi tahu');
  assert.equal((await api('POST', url, { session: sekretariat, body: base })).status, 422, 'tidak bisa dua kali');
  assert.equal((await api('POST', `/certificates/submissions/${w.id}/send`, { session: sekretariat })).status, 200);
  const [cert] = await query('SELECT nomor FROM certificates WHERE workshop_id = ? LIMIT 1', [w.workshop_id]);
  if (cert) {
    const v = await api('GET', `/certificates/verify/${encodeURIComponent(cert.nomor)}`);
    const r = v.body.data.penandatangan.find((x) => /Rektor/.test(x.peran));
    assert.match(r.diwakilkan, /a\.n\. Rektor/);
  }
});
