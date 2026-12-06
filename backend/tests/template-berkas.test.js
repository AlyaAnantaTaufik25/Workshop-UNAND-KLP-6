/** Sertifikat memakai berkas template yang diunggah (bukan desain bawaan) + tata letak isian */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { PDFDocument } = require('pdf-lib');
const { setup, teardown, api, loginAs, query } = require('./helpers');

let humas; let peserta; let tplId; let tpl2;
let berkasPdf; // data URL PDF template (A4 lanskap) buatan tes

/** PDF template sederhana: satu halaman lanskap berukuran khas (900 × 620) */
async function templatePdf() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([900, 620]);
  page.drawText('DESAIN TEMPLATE UJI', { x: 300, y: 560, size: 24 });
  return `data:application/pdf;base64,${Buffer.from(await doc.save()).toString('base64')}`;
}
/** Ukuran halaman 900 × 620 hanya dimiliki berkas template uji; desain bawaan berukuran A4 (842 × 595) */
async function pageSize(buf) {
  const { width, height } = (await PDFDocument.load(buf)).getPage(0).getSize();
  return `${Math.round(width)}x${Math.round(height)}`;
}
const fromTemplate = async (buf) => (await pageSize(buf)) === '900x620';
const fromDefault = async (buf) => (await pageSize(buf)) === '842x595';

before(async () => {
  await setup();
  [humas, peserta] = await Promise.all(['humas', 'peserta'].map(loginAs));
  berkasPdf = await templatePdf();
});
after(teardown);

test('template baru menyimpan tata letak isian (dinormalisasi) & berkasnya', async () => {
  const res = await api('POST', '/certificates/templates', { session: humas, body: {
    nama: 'Template Berkas Uji', penerbit: 'UNAND', berkas: berkasPdf, berkasNama: 'uji.pdf',
    tataLetak: { nama: { show: true, x: 50, y: 42, size: 999 }, kode: { show: false }, kegiatan: { show: true }, qr: { x: -20 } },
  } });
  assert.equal(res.status, 201, res.body.message);
  tplId = res.body.data.id;
  const list = await api('GET', '/certificates/templates?library=0', { session: humas });
  const t = list.body.data.find((x) => x.id === tplId);
  assert.equal(t.tataLetak.nama.y, 42);
  assert.equal(t.tataLetak.nama.size, 60, 'ukuran dibatasi maksimum');
  assert.equal(t.tataLetak.kode.show, false);
  assert.equal(t.tataLetak.qr.x, 0, 'posisi dibatasi 0–100');
  assert.equal(t.tataLetak.ttd.show, true, 'isian lain memakai bawaan');
  // Isian yang sama untuk semua peserta (keterangan, kegiatan, tanggal) ditulis di desain, bukan diisi sistem
  assert.equal(t.tataLetak.kegiatan, undefined);
  assert.equal(t.tataLetak.tanggal, undefined);
  assert.equal(t.tataLetak.keterangan, undefined);
});

test('pratinjau template & draf memakai berkas yang diunggah, ukuran halaman ikut template', async () => {
  const saved = await api('GET', `/certificates/templates/${tplId}/preview`, { session: humas });
  assert.equal(saved.status, 200);
  const buf = saved.body;
  assert.ok(await fromTemplate(buf), 'dibuat dari berkas template');
  const doc = await PDFDocument.load(buf);
  const { width, height } = doc.getPage(0).getSize();
  assert.equal(Math.round(width), 900);
  assert.equal(Math.round(height), 620);

  const draft = await api('POST', '/certificates/templates/preview', { session: humas, body: { berkas: berkasPdf, tataLetak: { ttd: { show: false } } } });
  assert.equal(draft.status, 200);
  assert.ok(await fromTemplate(draft.body));

  const bad = await api('POST', '/certificates/templates/preview', { session: humas, body: { berkas: 'data:text/plain;base64,aGFsbw==' } });
  assert.equal(bad.status, 400);
  const nope = await api('POST', '/certificates/templates/preview', { session: peserta, body: { berkas: berkasPdf } });
  assert.equal(nope.status, 403);

  // Desain pustaka (tanpa berkas) tetap memakai desain bawaan
  const [lib] = await query('SELECT id FROM certificate_templates WHERE is_library = 1 LIMIT 1');
  const libRes = await api('GET', `/certificates/templates/${lib.id}/preview`, { session: humas });
  assert.ok(await fromDefault(libRes.body));
});

test('PDF sertifikat resmi peserta memakai template pengajuan; pratinjau pengajuan juga', async () => {
  const [demo] = await query("SELECT id FROM users WHERE email = 'peserta@unand.ac.id'");
  const [cert] = await query('SELECT c.code, c.workshop_id FROM certificates c WHERE c.user_id = ? LIMIT 1', [demo.id]);
  assert.ok(cert, 'seed punya sertifikat peserta demo');
  await query('UPDATE certificate_submissions SET template_id = ? WHERE workshop_id = ?', [tplId, cert.workshop_id]);
  const res = await api('GET', `/certificates/issued/${cert.code}/pdf`, { session: peserta });
  assert.equal(res.status, 200);
  assert.ok(await fromTemplate(res.body), 'sertifikat terbit = berkas yang diunggah');

  const [sub] = await query('SELECT id FROM certificate_submissions WHERE workshop_id = ?', [cert.workshop_id]);
  const prev = await api('GET', `/certificates/submissions/${sub.id}/preview?nomorFormat={n}/UJI/2026`, { session: humas });
  assert.equal(prev.status, 200);
  assert.ok(await fromTemplate(prev.body));
});

test('berkas template bisa diambil sebagai data URL (editor tata letak) & awalan "Nomor:" bisa dimatikan', async () => {
  // Template baru (template sebelumnya sudah dipakai sertifikat yang terbit → posisi terkunci)
  const baru = await api('POST', '/certificates/templates', { session: humas, body: { nama: 'Template Posisi', penerbit: 'UNAND', berkas: berkasPdf, berkasNama: 'posisi.pdf' } });
  tpl2 = baru.body.data.id;
  const f = await api('GET', `/certificates/templates/${tpl2}/file?isi=1`, { session: humas });
  assert.equal(f.status, 200, f.body.message);
  assert.match(f.body.data.isi, /^data:application\/pdf;base64,JVBER/);
  assert.equal((await api('GET', `/certificates/templates/${tpl2}/file`, { session: humas })).body.data.isi, undefined);

  const res = await api('PUT', `/certificates/templates/${tpl2}/tata-letak`, { session: humas, body: { tataLetak: { nomor: { x: 40, y: 20, size: 10, label: false } } } });
  assert.equal(res.status, 200, res.body.message);
  assert.equal(res.body.data.tataLetak.nomor.label, false);
  assert.equal(res.body.data.tataLetak.nomor.x, 40);
});

test('atur posisi isian: ditolak setelah sertifikat terbit, tidak boleh oleh peran lain', async () => {
  assert.equal((await api('PUT', `/certificates/templates/${tpl2}/tata-letak`, { session: peserta, body: { tataLetak: {} } })).status, 403);
  assert.equal((await api('PUT', `/certificates/templates/${tpl2}/tata-letak`, { session: humas, body: {} })).status, 400);
  // Terkunci bila template ini dipakai sertifikat yang sudah terbit
  const [s] = await query("SELECT id, template_id FROM certificate_submissions WHERE status = 'diterbitkan' LIMIT 1");
  await query('UPDATE certificate_submissions SET template_id = ? WHERE id = ?', [tpl2, s.id]);
  const res = await api('PUT', `/certificates/templates/${tpl2}/tata-letak`, { session: humas, body: { tataLetak: { nama: { x: 50, y: 50 } } } });
  assert.equal(res.status, 422);
  await query('UPDATE certificate_submissions SET template_id = ? WHERE id = ?', [s.template_id, s.id]);
});
