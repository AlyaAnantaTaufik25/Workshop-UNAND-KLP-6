/** Fitur baru: ulasan kegiatan, pengumuman ke peserta, laporan evaluasi, tren tahunan, TTE massal */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, login, loginAs, query, createPeserta, PIN } = require('./helpers');

let humas; let peserta; let rektor; let mitra;
let selesai; // kegiatan selesai yang dihadiri peserta demo
let belumSelesai; // kegiatan yang belum berakhir

before(async () => {
  await setup();
  [humas, peserta, rektor, mitra] = await Promise.all(['humas', 'peserta', 'rektor', 'mitra'].map(loginAs));
  const [demo] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  [selesai] = await query(
    `SELECT w.id, w.slug, w.nama FROM workshops w JOIN registrations r ON r.workshop_id = w.id
      WHERE r.user_id = ? AND w.status = 'selesai' AND r.status IN ('terdaftar','selesai')
        AND EXISTS (SELECT 1 FROM attendances a WHERE a.registration_id = r.id AND a.status = 'hadir') LIMIT 1`, [demo.id]);
  assert.ok(selesai, 'seed harus punya kegiatan selesai yang dihadiri peserta demo');
  [belumSelesai] = await query("SELECT id, slug FROM workshops WHERE status = 'publik' AND tanggal_selesai > CURDATE() + INTERVAL 2 DAY LIMIT 1");
});
after(teardown);

test('ulasan: peserta yang hadir dapat menilai kegiatan selesai & memperbaruinya', async () => {
  const my = await api('GET', '/feedback/reviews/my', { session: peserta });
  assert.equal(my.status, 200);
  assert.ok(my.body.data.eligible.includes(selesai.slug), 'kegiatan selesai yang dihadiri boleh diulas');

  const res = await api('PUT', `/feedback/reviews/${selesai.slug}`, { session: peserta, body: { rating: 4, ratingPemateri: 5, komentar: 'Materinya jelas' } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.rating, 4);
  const ubah = await api('PUT', `/feedback/reviews/${selesai.slug}`, { session: peserta, body: { rating: 5, komentar: 'Sangat bermanfaat' } });
  assert.equal(ubah.body.data.rating, 5);
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM workshop_reviews WHERE workshop_id = ?', [selesai.id]);
  assert.equal(Number(n), 1, 'satu ulasan per peserta per kegiatan');
});

test('ulasan: ditolak bila rating tidak valid, kegiatan belum selesai, atau peserta tidak hadir', async () => {
  for (const rating of [0, 6, 'abc', 3.5]) {
    const r = await api('PUT', `/feedback/reviews/${selesai.slug}`, { session: peserta, body: { rating } });
    assert.equal(r.status, 400);
  }
  if (belumSelesai) {
    const r = await api('PUT', `/feedback/reviews/${belumSelesai.slug}`, { session: peserta, body: { rating: 5 } });
    assert.equal(r.status, 422);
  }
  const baru = await createPeserta('Peserta Tanpa Hadir', `nohadir.${Date.now()}@mail.test`);
  const baruSesi = await login(baru.user.email, 'rahasia123');
  const r = await api('PUT', `/feedback/reviews/${selesai.slug}`, { session: baruSesi, body: { rating: 5 } });
  assert.equal(r.status, 422);
  const humasReview = await api('PUT', `/feedback/reviews/${selesai.slug}`, { session: humas, body: { rating: 5 } });
  assert.equal(humasReview.status, 403);
});

test('ulasan tidak menjadi syarat unduh sertifikat', async () => {
  const my = await api('GET', '/certificates/my', { session: peserta });
  assert.equal(my.status, 200);
  const cert = (Array.isArray(my.body.data) ? my.body.data : my.body.data.items || [])[0];
  if (!cert) return;
  const code = cert.code || cert.kode || cert.id;
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM workshop_reviews rv JOIN certificates c ON c.workshop_id = rv.workshop_id WHERE c.code = ?', [code]);
  if (Number(n) === 0) {
    const pdf = await api('GET', `/certificates/issued/${code}/pdf`, { session: peserta });
    assert.equal(pdf.status, 200, 'sertifikat tanpa ulasan tetap bisa diunduh');
  }
});

test('panitia melihat ringkasan ulasan; laporan evaluasi merekap per kegiatan & pemateri', async () => {
  const r = await api('GET', `/feedback/reviews/workshop/${selesai.slug}`, { session: humas });
  assert.equal(r.status, 200);
  assert.equal(r.body.data.ringkasan.jumlahUlasan, 1);
  assert.equal(r.body.data.ringkasan.rataRata, 5);
  assert.equal(r.body.data.items[0].komentar, 'Sangat bermanfaat');

  const ev = await api('GET', '/reports/evaluations', { session: humas });
  assert.equal(ev.status, 200);
  const row = ev.body.data.kegiatan.find((k) => k.id === selesai.slug);
  assert.equal(row.jumlahUlasan, 1);
  assert.equal(row.rataRata, 5);
  assert.ok(ev.body.data.ringkasan.totalUlasan >= 1);
  assert.ok(ev.body.data.komentarTerbaru.some((c) => c.komentar === 'Sangat bermanfaat'));

  const evMitra = await api('GET', '/reports/evaluations', { session: mitra });
  const [m] = await query("SELECT partner_id FROM users WHERE email = 'mitra@unand.ac.id'");
  const own = await query('SELECT slug FROM workshops WHERE partner_id = ?', [m.partner_id]);
  const slugs = new Set(own.map((o) => o.slug));
  assert.ok(evMitra.body.data.kegiatan.every((k) => slugs.has(k.id)), 'mitra hanya melihat kegiatan instansinya');
  const pesertaEv = await api('GET', '/reports/evaluations', { session: peserta });
  assert.equal(pesertaEv.status, 403);
});

test('pengumuman: terkirim sebagai notifikasi ke peserta terdaftar & tercatat di riwayat', async () => {
  const [w] = await query(
    `SELECT w.id, w.slug FROM workshops w WHERE w.partner_id IS NULL AND w.status <> 'draft'
       AND (SELECT COUNT(*) FROM registrations r WHERE r.workshop_id = w.id AND r.status = 'terdaftar') > 0 LIMIT 1`);
  const [{ n: terdaftar }] = await query(
    "SELECT COUNT(DISTINCT r.user_id) AS n FROM registrations r JOIN users u ON u.id = r.user_id WHERE r.workshop_id = ? AND r.status IN ('terdaftar','selesai') AND u.status = 'Aktif'", [w.id]);
  const [{ n: sebelum }] = await query("SELECT COUNT(*) AS n FROM notifications WHERE judul = 'Pengumuman: Ruangan pindah'");
  const res = await api('POST', `/feedback/announcements/${w.slug}`, { session: humas, body: { judul: 'Ruangan pindah', pesan: 'Kegiatan dipindah ke Aula Lantai 2.' } });
  assert.equal(res.status, 201, res.body.message);
  assert.equal(res.body.data.jumlahPenerima, Number(terdaftar));
  const [{ n: sesudah }] = await query("SELECT COUNT(*) AS n FROM notifications WHERE judul = 'Pengumuman: Ruangan pindah'");
  assert.equal(Number(sesudah) - Number(sebelum), Number(terdaftar));

  const riwayat = await api('GET', `/feedback/announcements/${w.slug}`, { session: humas });
  assert.equal(riwayat.body.data[0].judul, 'Ruangan pindah');

  const pendek = await api('POST', `/feedback/announcements/${w.slug}`, { session: humas, body: { judul: 'A', pesan: 'x' } });
  assert.equal(pendek.status, 400);
  const olehPeserta = await api('POST', `/feedback/announcements/${w.slug}`, { session: peserta, body: { judul: 'Halo semua', pesan: 'Pesan dari peserta' } });
  assert.equal(olehPeserta.status, 403);
  const olehMitra = await api('POST', `/feedback/announcements/${w.slug}`, { session: mitra, body: { judul: 'Halo semua', pesan: 'Bukan kegiatan mitra' } });
  assert.equal(olehMitra.status, 403, 'mitra tidak bisa mengumumkan kegiatan instansi lain');
});

test('tren: rekap per tahun & semester konsisten dengan jumlah kegiatan', async () => {
  const res = await api('GET', '/reports/trend', { session: rektor });
  assert.equal(res.status, 200);
  const { perTahun, perSemester } = res.body.data;
  assert.ok(perTahun.length >= 1 && perSemester.length >= 1);
  const total = (arr) => arr.reduce((n, b) => n + b.kegiatan, 0);
  assert.equal(total(perTahun), total(perSemester));
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM workshops WHERE status NOT IN ('draft','dibatalkan')");
  assert.equal(total(perTahun), Number(n));
  assert.ok(perSemester.every((s) => /^(Ganjil|Genap) \d{4}\/\d{4}$/.test(s.label)));
});

test('TTE massal Rektor: satu PIN untuk beberapa pengajuan; PIN salah menolak semuanya', async () => {
  const pending = await query("SELECT id FROM certificate_submissions WHERE status = 'menunggu-rektor'");
  if (pending.length < 1) {
    const [s] = await query("SELECT id FROM certificate_submissions WHERE status = 'menunggu-sekretariat' LIMIT 2");
    if (s) await query("UPDATE certificate_submissions SET status = 'menunggu-rektor' WHERE id = ?", [s.id]);
  }
  const ids = (await query("SELECT id FROM certificate_submissions WHERE status = 'menunggu-rektor'")).map((r) => r.id);
  assert.ok(ids.length >= 1);
  const salah = await api('POST', '/certificates/submissions/sign-batch', { session: rektor, body: { ids, pin: '000000' } });
  assert.equal(salah.status, 400);
  const masih = await query("SELECT COUNT(*) AS n FROM certificate_submissions WHERE status = 'menunggu-rektor'");
  assert.equal(Number(masih[0].n), ids.length, 'PIN salah tidak mengubah apa pun');

  const [lain] = await query("SELECT id FROM certificate_submissions WHERE status = 'diterbitkan' LIMIT 1");
  const body = { ids: lain ? [...ids, lain.id] : ids, pin: PIN, signature: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' };
  const ok = await api('POST', '/certificates/submissions/sign-batch', { session: rektor, body });
  assert.equal(ok.status, 200, ok.body.message);
  assert.equal(ok.body.data.berhasil, ids.length);
  if (lain) assert.equal(ok.body.data.gagal, 1, 'pengajuan yang tidak menunggu Rektor dilewati, bukan menggagalkan semua');
  const rows = await query(`SELECT status, rektor_signature FROM certificate_submissions WHERE id IN (${ids.join(',')})`);
  assert.ok(rows.every((r) => r.status === 'siap-dikirim' && r.rektor_signature));

  const kosong = await api('POST', '/certificates/submissions/sign-batch', { session: rektor, body: { ids: [], pin: PIN } });
  assert.equal(kosong.status, 400);
  const olehPeserta = await api('POST', '/certificates/submissions/sign-batch', { session: peserta, body: { ids, pin: PIN } });
  assert.equal(olehPeserta.status, 403);
});
