/** Filter katalog (kategori/jenis/mode/tanggal/kuota), rekomendasi kegiatan, & push notification mobile (FCM) */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query, createPeserta } = require('./helpers');
const push = require('../src/services/push.service');

let humas;
const slug = {};
let ani; // peserta mahasiswa (punya riwayat kategori "Uji Robotika")
let bara; // peserta dosen tanpa riwayat
const terkirim = [];

const bearer = (t) => ({ Authorization: `Bearer ${t}` });
const sebagai = (t, method, url, body) => api(method, url, { origin: null, headers: bearer(t), body });
const tunggu = (ms) => new Promise((r) => setTimeout(r, ms));

async function buat(nama, extra) {
  const res = await api('POST', '/workshops', {
    session: humas,
    body: {
      nama, jenis: 'Workshop', mode: 'offline', tanggalMulai: '2030-03-10', tanggalSelesai: '2030-03-10', tempat: 'Aula',
      kuotaJenis: 'Tidak Terbatas', status: 'publik', statusPendaftaran: 'dibuka', ...extra,
    },
  });
  assert.equal(res.status, 201, res.body.message);
  return res.body.data.slug;
}

before(async () => {
  await setup();
  push.setTransportUji(async (token, pesan) => {
    terkirim.push({ token, ...pesan });
    return token.includes('kedaluwarsa') ? 'invalid' : 'ok';
  });
  humas = await loginAs('humas');
  slug.robot1 = await buat('Uji Robot Dasar', { tema: 'Uji Robotika', tanggalMulai: '2030-03-01', tanggalSelesai: '2030-03-01' });
  slug.robot2 = await buat('Uji Robot Lanjut', { tema: 'Uji Robotika', jenis: 'Pelatihan', mode: 'online', tanggalMulai: '2030-04-05', tanggalSelesai: '2030-04-06', meetingUrl: '' });
  slug.seni = await buat('Uji Seni Digital', { tema: 'Uji Seni', jenis: 'Seminar', targetPeserta: 'Dosen dan peneliti', tanggalMulai: '2030-05-01', tanggalSelesai: '2030-05-01' });
  slug.penuh = await buat('Uji Kuota Penuh', { tema: 'Uji Seni', kuotaJenis: 'Terbatas', kuota: 1, tanggalMulai: '2030-05-02', tanggalSelesai: '2030-05-02' });
  ani = (await createPeserta('Ani Uji', 'ani.katalog@example.com', 'rahasia123', { jenis: 'Mahasiswa' })).token;
  bara = (await createPeserta('Bara Uji', 'bara.katalog@example.com', 'rahasia123', { jenis: 'Dosen' })).token;
  assert.equal((await sebagai(ani, 'POST', '/registrations', { workshopId: slug.robot1 })).status, 201);
  assert.equal((await sebagai(ani, 'POST', '/registrations', { workshopId: slug.penuh })).status, 201);
});
after(async () => { push.setTransportUji(null); await teardown(); });

const namaDari = (res) => res.body.data.map((w) => w.nama).filter((n) => n.startsWith('Uji '));

test('pilihan filter: kategori (tema) & jenis beserta jumlahnya, tanpa login', async () => {
  const res = await api('GET', '/workshops/kategori');
  assert.equal(res.status, 200);
  const robot = res.body.data.tema.find((t) => t.nama === 'Uji Robotika');
  assert.equal(robot.jumlah, 2);
  assert.ok(res.body.data.jenis.some((j) => j.nama === 'Pelatihan'));
  assert.deepEqual(res.body.data.mode, ['offline', 'online']);
});

test('filter katalog: kategori, jenis, mode, rentang tanggal, masih ada kuota', async () => {
  assert.deepEqual(namaDari(await api('GET', '/workshops?tema=Uji%20Robotika')).sort(), ['Uji Robot Dasar', 'Uji Robot Lanjut']);
  assert.deepEqual(namaDari(await api('GET', '/workshops?kategori=Uji%20Robotika,Uji%20Seni&jenis=Seminar')), ['Uji Seni Digital']);
  assert.deepEqual(namaDari(await api('GET', '/workshops?tema=Uji%20Robotika&mode=online')), ['Uji Robot Lanjut']);
  // Rentang beririsan: kegiatan 5–6 April masuk rentang 6–30 April
  assert.deepEqual(namaDari(await api('GET', '/workshops?dari=2030-04-06&sampai=2030-04-30')), ['Uji Robot Lanjut']);
  const kuota = namaDari(await api('GET', '/workshops?tema=Uji%20Seni&adaKuota=1'));
  assert.deepEqual(kuota, ['Uji Seni Digital'], 'kegiatan yang kuotanya penuh disembunyikan');
  // Nilai tidak valid diabaikan, bukan error
  assert.equal((await api('GET', '/workshops?mode=hybrid&dari=kemarin')).status, 200);
});

test('rekomendasi: berdasarkan kategori yang pernah diikuti & jenis peserta; hanya peserta', async () => {
  const resAni = await sebagai(ani, 'GET', '/workshops/rekomendasi?limit=20');
  assert.equal(resAni.status, 200, resAni.body.message);
  const itemsAni = resAni.body.data.items;
  assert.ok(!itemsAni.some((w) => w.nama === 'Uji Robot Dasar'), 'yang sudah didaftari tidak direkomendasikan');
  assert.equal(itemsAni[0].nama, 'Uji Robot Lanjut', 'kategori yang pernah diikuti di urutan teratas');
  assert.match(itemsAni[0].alasanRekomendasi, /Uji Robotika/);
  assert.ok(resAni.body.data.dasar.kategori.includes('Uji Robotika'));

  const resBara = await sebagai(bara, 'GET', '/workshops/rekomendasi');
  const seni = resBara.body.data.items.find((w) => w.nama === 'Uji Seni Digital');
  assert.ok(seni, 'peserta baru tetap mendapat rekomendasi');
  assert.match(seni.alasanRekomendasi, /Dosen/);
  assert.equal(resBara.body.data.items[0].nama, 'Uji Seni Digital', 'sasaran cocok jenis peserta diutamakan');

  assert.equal((await api('GET', '/workshops/rekomendasi', { session: humas })).status, 403);
  assert.equal((await api('GET', '/workshops/rekomendasi')).status, 401);
});

test('push: token perangkat didaftarkan & notifikasi pribadi terkirim ke perangkat; token mati dihapus', async () => {
  assert.equal((await sebagai(ani, 'POST', '/notifications/devices', { token: 'pendek' })).status, 400);
  const ok = await sebagai(ani, 'POST', '/notifications/devices', { token: 'token-ani-perangkat-1234567890', platform: 'android' });
  assert.equal(ok.status, 200, ok.body.message);
  await sebagai(ani, 'POST', '/notifications/devices', { token: 'token-ani-kedaluwarsa-1234567890' });
  // Mendaftar ulang token yang sama tidak menggandakan baris
  await sebagai(ani, 'POST', '/notifications/devices', { token: 'token-ani-perangkat-1234567890' });
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM device_tokens WHERE token LIKE 'token-ani-%'");
  assert.equal(Number(n), 2);

  terkirim.length = 0;
  const { notify } = require('../src/services/notifier.service');
  const [u] = await query("SELECT id FROM users WHERE email = 'ani.katalog@example.com'");
  await notify({ userId: u.id }, { judul: 'Sertifikat sudah bisa diunduh', deskripsi: 'Uji', link: '/peserta/sertifikat' }, { email: false });
  await tunggu(200);
  const keAni = terkirim.filter((m) => m.token.startsWith('token-ani-'));
  assert.equal(keAni.length, 2);
  assert.equal(keAni[0].judul, 'Sertifikat sudah bisa diunduh');
  assert.equal(keAni[0].link, '/peserta/sertifikat');
  const sisa = (await query("SELECT token FROM device_tokens WHERE token LIKE 'token-ani-%'")).map((r) => r.token);
  assert.deepEqual(sisa, ['token-ani-perangkat-1234567890'], 'token yang tidak berlaku dihapus');
});

test('push: link pertemuan diisi saat masa dibagikan (H-1) → peserta terdaftar diberi tahu', async () => {
  // Kegiatan online besok, ani terdaftar
  const besok = new Date(Date.now() + 7 * 3600000 + 86400000).toISOString().slice(0, 10);
  const s = await buat('Uji Link Besok', { mode: 'online', tanggalMulai: besok, tanggalSelesai: besok, tempat: '' });
  assert.equal((await sebagai(ani, 'POST', '/registrations', { workshopId: s })).status, 201);
  terkirim.length = 0;
  const res = await api('PUT', `/workshops/${s}`, { session: humas, body: { meetingUrl: 'https://meet.example.com/uji-link' } });
  assert.equal(res.status, 200, res.body.message);
  await tunggu(200);
  assert.ok(terkirim.some((m) => m.judul === 'Link Pertemuan Tersedia' && m.token === 'token-ani-perangkat-1234567890'));
  const [notif] = await query("SELECT n.id FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.email = 'ani.katalog@example.com' AND n.judul = 'Link Pertemuan Tersedia'");
  assert.ok(notif);
});

test('push: logout melepas perangkat', async () => {
  assert.equal((await sebagai(ani, 'DELETE', '/notifications/devices', { token: 'token-ani-perangkat-1234567890' })).status, 200);
  const [{ n }] = await query("SELECT COUNT(*) AS n FROM device_tokens WHERE token LIKE 'token-ani-%'");
  assert.equal(Number(n), 0);
});
