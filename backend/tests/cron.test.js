/**
 * Mode shared hosting:
 *  - tugas terjadwal dipicu endpoint /cron/run (dilindungi CRON_SECRET)
 *  - ZIP sertifikat dapat diunduh per bagian agar tiap permintaan singkat
 */
process.env.CRON_SECRET = 'kunci-cron-uji-0123456789';
process.env.BACKUP_ENABLED = 'false';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let humas;
let w;

before(async () => {
  await setup();
  humas = await loginAs('humas');
  [w] = await query(
    `SELECT w.id, COUNT(c.id) AS n FROM workshops w JOIN certificates c ON c.workshop_id = w.id
      GROUP BY w.id ORDER BY n DESC LIMIT 1`
  );
});
after(teardown);

test('cron/run menolak tanpa kunci atau kunci salah', async () => {
  assert.equal((await api('GET', '/cron/run')).status, 401);
  assert.equal((await api('GET', '/cron/run?key=salah')).status, 401);
  assert.equal((await api('POST', '/cron/run', { headers: { 'X-Cron-Key': 'kunci-cron-uji-012345678X' } })).status, 401);
});

test('cron/run menjalankan tugas terjadwal; panggilan berikutnya hanya tugas yang jatuh tempo', async () => {
  const res = await api('GET', '/cron/run', { headers: { 'X-Cron-Key': process.env.CRON_SECRET } });
  assert.equal(res.status, 200);
  const nama = res.body.data.hasil.map((h) => h.tugas);
  assert.ok(nama.includes('kirim email') && nama.includes('status kegiatan otomatis'), nama.join(', '));
  assert.ok(res.body.data.hasil.every((h) => h.ok), JSON.stringify(res.body.data.hasil));

  // Langsung dipanggil lagi: belum ada tugas yang jatuh tempo
  const lagi = await api('GET', `/cron/run?key=${process.env.CRON_SECRET}`);
  assert.equal(lagi.status, 200);
  assert.equal(lagi.body.data.hasil.length, 0);

  // ?semua=1 memaksa semua tugas
  const semua = await api('POST', '/cron/run?semua=1', { headers: { 'X-Cron-Key': process.env.CRON_SECRET } });
  assert.equal(semua.body.data.hasil.length, nama.length);
});

test('ZIP sertifikat per bagian: jumlah entri sesuai ukuran bagian', async () => {
  assert.ok(w && w.n > 0, 'seed memiliki kegiatan dengan sertifikat terbit');
  const per = 1;
  const res = await api('GET', `/certificates/workshop/${w.id}/zip?bagian=1&per=${per}`, { session: humas });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-total-bagian'), String(w.n));
  assert.equal(res.headers.get('x-jumlah'), '1');
  const eocd = res.body.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.equal(res.body.readUInt16LE(eocd + 10), 1);
  assert.match(res.headers.get('x-filename'), new RegExp(`_bagian-1-dari-${w.n}\\.zip$`));

  const lewat = await api('GET', `/certificates/workshop/${w.id}/zip?bagian=${Number(w.n) + 1}&per=${per}`, { session: humas });
  assert.equal(lewat.status, 422);
});
