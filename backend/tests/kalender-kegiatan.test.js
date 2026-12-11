/** Kalender kegiatan (Humas & Mitra) + penyamaran kegiatan instansi lain yang belum dipublikasikan */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, login } = require('./helpers');

let humas;
let mitra;
let draf;
let online;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  mitra = await login('mitra@unand.ac.id');
  const buat = async (body) => {
    const res = await api('POST', '/workshops', { session: humas, body: { jenis: 'Workshop', kuotaJenis: 'Terbatas', kuota: 20, ...body } });
    assert.equal(res.status, 201, res.body.message);
    return res.body.data;
  };
  // Draf Humas (tanpa mitra) di Convention Hall · Ruang A
  draf = await buat({
    nama: 'Rapat Internal Rahasia', mode: 'offline', gedung: 'Convention Hall', ruangan: 'Ruang A',
    tanggalMulai: '2031-07-01', tanggalSelesai: '2031-07-02', waktuMulai: '09:00', waktuSelesai: '12:00', status: 'draft',
  });
  online = await buat({
    nama: 'Webinar Kalender', mode: 'online', meetingUrl: 'https://meet.google.com/abc-defg-hij',
    tanggalMulai: '2031-07-01', tanggalSelesai: '2031-07-01', waktuMulai: '13:00', waktuSelesai: '15:00', status: 'publik',
  });
});
after(teardown);

const RENTANG = '?dari=2031-06-29&sampai=2031-07-05';

test('kalender kegiatan: semua mode per sesi dengan gedung/ruangan; validasi rentang', async () => {
  const res = await api('GET', `/workshops/kalender${RENTANG}`, { session: humas });
  assert.equal(res.status, 200, res.body.message);
  const milikDraf = res.body.data.kegiatan.filter((k) => k.workshopId === draf.id);
  assert.deepEqual(milikDraf.map((k) => k.tanggal), ['2031-07-01', '2031-07-02'], 'satu baris per sesi/hari');
  assert.equal(milikDraf[0].gedung, 'Convention Hall');
  assert.equal(milikDraf[0].ruangan, 'Ruang A');
  assert.equal(milikDraf[0].nama, 'Rapat Internal Rahasia');
  const web = res.body.data.kegiatan.find((k) => k.workshopId === online.id);
  assert.equal(web.mode, 'online');
  assert.equal(web.gedung, null);
  assert.equal(web.bentrok, false);

  assert.equal((await api('GET', '/workshops/kalender?dari=2031-07-01', { session: humas })).status, 400);
  assert.equal((await api('GET', '/workshops/kalender?dari=2031-01-01&sampai=2031-06-01', { session: humas })).status, 400);
  // Sekretariat Rektor (internal UNAND) melihat seluruh kegiatan
  const sekretariat = await login('sekretariat@unand.ac.id');
  const sek = await api('GET', `/workshops/kalender${RENTANG}`, { session: sekretariat });
  assert.equal(sek.status, 200);
  assert.ok(sek.body.data.kegiatan.some((k) => k.nama === 'Rapat Internal Rahasia'));
  const peserta = await login('2111522017').catch(() => null);
  if (peserta) assert.equal((await api('GET', `/workshops/kalender${RENTANG}`, { session: peserta })).status, 403);
});

test('mitra: kegiatan instansi lain disamarkan di kalender kegiatan & kalender gedung', async () => {
  const kal = (await api('GET', `/workshops/kalender${RENTANG}`, { session: mitra })).body.data.kegiatan;
  assert.ok(!kal.some((k) => k.nama === 'Rapat Internal Rahasia'), 'nama draf instansi lain tidak bocor');
  const samar = kal.filter((k) => k.gedung === 'Convention Hall' && k.ruangan === 'Ruang A' && k.tanggal === '2031-07-01');
  assert.equal(samar.length, 1, 'ruangan tetap terlihat terpakai');
  assert.equal(samar[0].workshopId, null);
  assert.equal(samar[0].milik, false);
  // Data kegiatan hanya untuk penyelenggaranya: kegiatan publik instansi lain pun tidak tampil detailnya
  assert.ok(!kal.some((k) => k.nama === 'Webinar Kalender'), 'kegiatan instansi lain tidak tampil');
  assert.ok(kal.every((k) => k.milik || (k.workshopId === null && k.penyelenggara === null && /kegiatan lain/i.test(k.nama))), 'kegiatan instansi lain disamarkan (status tetap asli)');

  const ruang = (await api('GET', `/locations/jadwal${RENTANG}`, { session: mitra })).body.data.pemakaian;
  const r = ruang.filter((p) => p.tanggal === '2031-07-01' && p.gedung === 'Convention Hall' && p.ruangan === 'Ruang A');
  assert.equal(r.length, 1);
  assert.equal(r[0].workshopId, null);
  assert.ok(!('partnerIds' in r[0]), 'data internal tidak dikirim');
  assert.ok(!JSON.stringify(ruang).includes('Rapat Internal Rahasia'));

  // Humas tetap melihat nama aslinya
  const h = (await api('GET', `/locations/jadwal${RENTANG}`, { session: humas })).body.data.pemakaian;
  assert.ok(h.some((p) => p.nama === 'Rapat Internal Rahasia' && p.milik === true));
});
