/**
 * Fitur panitia setelah kegiatan:
 *  - unduh semua sertifikat terbit sebuah kegiatan dalam satu ZIP
 *  - pelacakan unduhan peserta & kirim ulang pemberitahuan ke yang belum mengunduh
 *  - laporan pertanggungjawaban kegiatan (PDF)
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { setup, teardown, api, login, loginAs, query } = require('./helpers');

let humas;
let w; // kegiatan dengan sertifikat terbit

/** Unduh biner → { status, type, buf } */
async function unduh(path, session) {
  const res = await api('GET', path, { session });
  return { status: res.status, type: res.headers.get('content-type') || '', buf: Buffer.isBuffer(res.body) ? res.body : Buffer.alloc(0) };
}

before(async () => {
  await setup();
  humas = await loginAs('humas');
  [w] = await query(
    `SELECT w.id, w.nama, w.partner_id, COUNT(c.id) AS n FROM workshops w JOIN certificates c ON c.workshop_id = w.id
      GROUP BY w.id ORDER BY n DESC LIMIT 1`
  );
  assert.ok(w && w.n > 0, 'seed memiliki kegiatan dengan sertifikat terbit');
});
after(teardown);

test('ZIP berisi seluruh sertifikat terbit kegiatan (berkas PDF valid)', async () => {
  const res = await unduh(`/certificates/workshop/${w.id}/zip`, humas);
  assert.equal(res.status, 200);
  assert.match(res.type, /zip/);
  assert.equal(res.buf.readUInt32LE(0), 0x04034b50, 'diawali tanda tangan ZIP');
  // Jumlah entri di "end of central directory"
  const eocd = res.buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.equal(res.buf.readUInt16LE(eocd + 10), Number(w.n));
  assert.ok(res.buf.includes(Buffer.from('%PDF')), 'isi berupa PDF');

  const peserta = await loginAs('peserta');
  assert.equal((await unduh(`/certificates/workshop/${w.id}/zip`, peserta)).status, 403);
});

test('unduhan peserta tercatat & kirim ulang hanya ke yang belum mengunduh (jeda 1 jam)', async () => {
  await query('UPDATE certificates SET diunduh_at = NULL, dikirim_ulang_at = NULL WHERE workshop_id = ?', [w.id]);
  const [c] = await query('SELECT c.code, u.email FROM certificates c JOIN users u ON u.id = c.user_id WHERE c.workshop_id = ? LIMIT 1', [w.id]);
  await query("UPDATE users SET status = 'Aktif', password_hash = (SELECT p FROM (SELECT password_hash AS p FROM users WHERE email = 'peserta@unand.ac.id') x) WHERE email = ?", [c.email]);
  const pemilik = await login(c.email);
  assert.equal((await unduh(`/certificates/issued/${c.code}/pdf`, pemilik)).status, 200);

  const daftar = await api('GET', `/certificates/workshop/${w.id}`, { session: humas });
  assert.equal(daftar.status, 200);
  assert.equal(daftar.body.data.diunduh, 1, 'unduhan pertama peserta tercatat');
  assert.equal(daftar.body.data.belumDiunduh, Number(w.n) - 1);

  const kirim = await api('POST', `/certificates/workshop/${w.id}/kirim-ulang`, { session: humas });
  assert.equal(kirim.status, 200, kirim.body.message);
  assert.equal(kirim.body.data.dikirim, Number(w.n) - 1, 'yang sudah mengunduh tidak dikirimi');
  const ulang = await api('POST', `/certificates/workshop/${w.id}/kirim-ulang`, { session: humas });
  assert.equal(ulang.body.data.dikirim, 0, 'tidak dikirim lagi dalam 1 jam');

  const rektor = await loginAs('rektor');
  assert.equal((await api('POST', `/certificates/workshop/${w.id}/kirim-ulang`, { session: rektor })).status, 403);
});

test('laporan pertanggungjawaban kegiatan berupa PDF; mitra hanya kegiatannya', async () => {
  const res = await unduh(`/workshops/${w.id}/laporan.pdf`, humas);
  assert.equal(res.status, 200);
  assert.match(res.type, /pdf/);
  assert.equal(res.buf.subarray(0, 4).toString(), '%PDF');

  const [lain] = await query('SELECT id FROM workshops WHERE partner_id IS NULL AND status IN (\'publik\', \'selesai\') LIMIT 1');
  const mitra = await loginAs('mitra');
  assert.equal((await unduh(`/workshops/${lain.id}/laporan.pdf`, mitra)).status, 403, 'kegiatan instansi lain');

  const [draf] = await query("SELECT id FROM workshops WHERE status = 'draft' LIMIT 1");
  if (draf) assert.equal((await unduh(`/workshops/${draf.id}/laporan.pdf`, humas)).status, 422, 'draf belum punya laporan');
});
