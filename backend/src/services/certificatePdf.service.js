/**
 * PDF sertifikat resmi dibuat di SERVER (bukan di browser) agar isinya konsisten
 * dan tidak bisa dimanipulasi. Setiap PDF memuat QR menuju halaman verifikasi publik
 * `/verifikasi/<nomor>` dan kode keaslian (potongan SHA-256 isi sertifikat).
 */
const fs = require('fs');
const { normalizeLayout, normalizePosisiTtd } = require('./certificateLayout');
const path = require('path');
const crypto = require('crypto');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const storage = require('./storage.service');

const { alamatWeb } = require('../utils/alamatWeb.util');
const LOGO = path.join(__dirname, '../../assets/logo-unand.png');
const GREEN = '#14532d';
const MUTED = '#5d6a63';

const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const tanggal = (iso) => {
  const d = String(iso || '').slice(0, 10).split('-');
  return d.length === 3 ? `${Number(d[2])} ${BULAN[Number(d[1]) - 1]} ${d[0]}` : '';
};

// QR verifikasi harus bisa dibuka dari HP: alamat publik / IP jaringan, bukan localhost (lihat alamatWeb.util)
const verifyUrl = (nomor) => `${alamatWeb()}/verifikasi/${encodeURIComponent(nomor)}`;

/** Kode keaslian: 12 karakter pertama SHA-256 dari data inti sertifikat */
function authenticityCode(c) {
  return crypto.createHash('sha256')
    .update([c.nomor, c.nama_penerima, c.gelar || '', c.workshop_id, c.issued_at].join('|'))
    .digest('hex').slice(0, 12).toUpperCase();
}

/**
 * Slot tanda tangan dengan URUTAN & JUMLAH TETAP sesuai penandatangan yang dibutuhkan pengajuan
 * (mitra 1, mitra 2, Rektor). Slot yang belum ditandatangani tetap dipesan (kosong) sehingga posisi
 * tanda tangan yang sudah ada tidak bergeser ketika penandatangan berikutnya (mis. Rektor) menandatangani.
 */
function slotTandaTangan(c, sub) {
  const slots = [];
  if (sub) {
    const butuhMitra = Number(sub.perlu_mitra) === 1 || Boolean(sub.mitra_signed_at);
    const butuhMitra2 = Boolean(sub.partner2_id || c.partner2_nama || sub.partner2_nama) && (butuhMitra || Boolean(sub.mitra2_signed_at));
    const butuhRektor = Number(sub.perlu_rektor) === 1 || Boolean(sub.rektor_signed_at);
    if (butuhMitra) slots.push({ signed: Boolean(sub.mitra_signed_at), jabatan: sub.mitra_jabatan || `Pimpinan ${c.partner_nama || sub.partner_nama || 'Mitra'}`, nama: sub.mitra_signed_at ? sub.mitra_signer || '' : '', ttd: sub.mitra_signed_at ? storage.readBuffer(sub.mitra_signature) : null, stempel: sub.mitra_signed_at ? storage.readBuffer(sub.mitra_stamp) : null, posisi: normalizePosisiTtd(sub.mitra_ttd_posisi) });
    if (butuhMitra2) slots.push({ signed: Boolean(sub.mitra2_signed_at), jabatan: sub.mitra2_jabatan || `Pimpinan ${c.partner2_nama || sub.partner2_nama || 'Mitra'}`, nama: sub.mitra2_signed_at ? sub.mitra2_signer || '' : '', ttd: sub.mitra2_signed_at ? storage.readBuffer(sub.mitra2_signature) : null, stempel: sub.mitra2_signed_at ? storage.readBuffer(sub.mitra2_stamp) : null, posisi: normalizePosisiTtd(sub.mitra2_ttd_posisi) });
    if (butuhRektor) slots.push({ signed: Boolean(sub.rektor_signed_at), jabatan: 'Rektor Universitas Andalas', nama: sub.rektor_signed_at ? sub.rektor_signer || '' : '', ttd: sub.rektor_signed_at ? storage.readBuffer(sub.rektor_signature) : null, stempel: sub.rektor_signed_at ? storage.readBuffer(sub.rektor_stamp) : null, posisi: normalizePosisiTtd(sub.rektor_ttd_posisi) });
  }
  if (!slots.length) slots.push({ signed: true, jabatan: 'Universitas Andalas', nama: '', ttd: null, posisi: normalizePosisiTtd(null) });
  return slots;
}

/**
 * @param c   baris sertifikat (dengan workshop_nama, sumber, partner_nama, tanggal_mulai/selesai)
 * @param sub baris pengajuan TTE (mitra/rektor signature + nama penandatangan) atau null
 * @returns Promise<Buffer>
 */
async function buildDefaultPdf(c, sub) {
  const qr = await QRCode.toBuffer(verifyUrl(c.code), { margin: 0, width: 220, color: { dark: '#0f3d24', light: '#ffffff' } });
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0, info: {
    Title: `Sertifikat ${c.nomor}`, Author: 'Universitas Andalas', Subject: c.workshop_nama, Creator: 'SERTA UNAND',
  } });
  const chunks = [];
  doc.on('data', (b) => chunks.push(b));
  const done = new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const W = doc.page.width; const H = doc.page.height;

  // Bingkai ganda
  doc.rect(22, 22, W - 44, H - 44).lineWidth(3).stroke(GREEN);
  doc.rect(32, 32, W - 64, H - 64).lineWidth(0.8).stroke('#8fb39c');

  // Kop
  if (fs.existsSync(LOGO)) doc.image(LOGO, W / 2 - 26, 58, { width: 52 });
  doc.font('Helvetica-Bold').fontSize(15).fillColor(GREEN).text('UNIVERSITAS ANDALAS', 0, 122, { align: 'center', width: W });
  const penyelenggara = c.sumber === 'Mitra' ? `Kerja sama dengan ${[c.partner_nama || c.penyelenggara, c.partner2_nama].filter(Boolean).join(' & ')}` : 'SERTA';
  doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(penyelenggara, 0, 141, { align: 'center', width: W });

  // Judul & penerima
  doc.font('Helvetica-Bold').fontSize(34).fillColor(GREEN).text('SERTIFIKAT', 0, 172, { align: 'center', width: W, characterSpacing: 4 });
  doc.font('Helvetica').fontSize(10.5).fillColor(MUTED).text(`Nomor: ${c.nomor}`, 0, 214, { align: 'center', width: W });
  doc.font('Helvetica').fontSize(12).fillColor('#33433a').text('Diberikan kepada', 0, 246, { align: 'center', width: W });
  const nama = [c.nama_penerima, c.gelar].filter(Boolean).join(', ');
  doc.font('Times-Bold').fontSize(30).fillColor('#10291b').text(nama, 60, 266, { align: 'center', width: W - 120 });
  doc.moveTo(W / 2 - 170, 306).lineTo(W / 2 + 170, 306).lineWidth(0.8).stroke('#b9cec0');

  doc.font('Helvetica').fontSize(12).fillColor('#33433a').text(`atas partisipasinya sebagai peserta ${String(c.jenis || 'kegiatan').toLowerCase()}`, 0, 318, { align: 'center', width: W });
  doc.font('Helvetica-Bold').fontSize(16).fillColor(GREEN).text(c.workshop_nama, 80, 338, { align: 'center', width: W - 160 });
  const periode = c.tanggal_selesai && c.tanggal_selesai !== c.tanggal_mulai ? `${tanggal(c.tanggal_mulai)} – ${tanggal(c.tanggal_selesai)}` : tanggal(c.tanggal_mulai);
  doc.font('Helvetica').fontSize(11).fillColor(MUTED).text(`Dilaksanakan ${periode} · Padang, ${tanggal(c.issued_at)}`, 0, 364, { align: 'center', width: W });
  if (c.info_tambahan) doc.fontSize(10).text(c.info_tambahan, 100, 382, { align: 'center', width: W - 200 });

  // Tanda tangan
  const slots = slotTandaTangan(c, sub);
  const slotW = 200; const gap = 60;
  const totalW = slots.length * slotW + (slots.length - 1) * gap;
  let x = (W - totalW) / 2;
  const yTtd = 418;
  for (const s of slots) {
    doc.font('Helvetica').fontSize(10).fillColor('#33433a').text(s.jabatan, x, yTtd, { width: slotW, align: 'center' });
    // Posisi TTD & stempel mengikuti pengaturan penandatangan (koordinat slot 190×100)
    const rx = slotW / 190;
    const kotak = (p, bw, bh) => ({ x: x + p.x * rx - (bw * p.s) / 2, y: yTtd + p.y - (bh * p.s) / 2, fit: [bw * p.s, bh * p.s] });
    // Tanda tangan digambar dulu, stempel di ATASNYA (seperti cap basah yang menimpa tanda tangan)
    if (s.ttd) { try { const b = kotak(s.posisi.ttd, 110, 48); doc.image(s.ttd, b.x, b.y, { fit: b.fit, align: 'center', valign: 'center' }); } catch { /* gambar tidak valid */ } }
    if (s.ttd && s.stempel) { try { const b = kotak(s.posisi.stempel, 62, 62); doc.opacity(0.85).image(s.stempel, b.x, b.y, { fit: b.fit, align: 'center', valign: 'center' }).opacity(1); } catch { doc.opacity(1); } }
    doc.moveTo(x + 20, yTtd + 68).lineTo(x + slotW - 20, yTtd + 68).lineWidth(0.6).stroke('#8a9a90');
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#10291b').text(s.nama || '', x, yTtd + 73, { width: slotW, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(s.signed ? 'Ditandatangani secara elektronik' : 'Menunggu tanda tangan', x, yTtd + 88, { width: slotW, align: 'center' });
    x += slotW + gap;
  }

  // QR verifikasi + kode keaslian
  doc.image(qr, W - 128, H - 132, { width: 70 });
  doc.font('Helvetica').fontSize(7).fillColor(MUTED).text('Pindai untuk verifikasi', W - 146, H - 58, { width: 106, align: 'center' });
  doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
    .text(`Kode keaslian: ${authenticityCode(c)}`, 58, H - 70)
    .text(`Verifikasi: ${verifyUrl(c.code)}`, 58, H - 58, { width: W - 230 });

  doc.end();
  return done;
}

/* ════════════════ SERTIFIKAT DARI TEMPLATE YANG DIUNGGAH ════════════════
 * Halaman pertama berkas template (PDF / PNG / JPG) yang diunggah Humas atau Mitra
 * dipakai sebagai LATAR sertifikat, lalu data peserta ditimpakan di atasnya:
 * nomor, nama penerima, tanda tangan + stempel, QR verifikasi & kode keaslian.
 * Posisi teks relatif terhadap ukuran halaman template (bekerja untuk A4 lanskap maupun ukuran lain).
 */
const { PDFDocument: LibPDF, StandardFonts, rgb } = require('pdf-lib');

const hex = (h) => {
  const v = String(h).replace('#', '');
  return rgb(parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255);
};

/** Jenis berkas dari tanda tangan biner (bukan dari nama berkas) */
function fileKind(buf) {
  if (!buf || buf.length < 8) return null;
  if (buf.slice(0, 4).toString('latin1') === '%PDF') return 'pdf';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  return null;
}

/** Font standar PDF hanya mendukung WinAnsi: karakter lain diganti agar tidak gagal */
function safeText(font, text) {
  const out = [];
  for (const ch of String(text || '')) {
    try { font.encodeText(ch); out.push(ch); } catch { out.push(ch.normalize('NFD').replace(/[̀-ͯ]/g, '') || '?'); }
  }
  return out.join('');
}

async function embedImage(pdf, buf) {
  const k = fileKind(buf);
  if (k === 'png') return pdf.embedPng(buf);
  if (k === 'jpg') return pdf.embedJpg(buf);
  return null;
}

/**
 * @param tplBuf berkas template (PDF/PNG/JPG)
 * @param c      data sertifikat (lihat buildDefaultPdf)
 * @param sub    pengajuan TTE (tanda tangan & stempel) atau null
 */
async function buildFromTemplate(tplBuf, c, sub, layout = null) {
  const kind = fileKind(tplBuf);
  if (!kind) throw new Error('Berkas template bukan PDF/PNG/JPG');
  const pdf = await LibPDF.create();
  pdf.setTitle(`Sertifikat ${c.nomor}`);
  pdf.setAuthor('Universitas Andalas');
  pdf.setSubject(String(c.workshop_nama || ''));
  pdf.setCreator('SERTA UNAND');

  // ── Latar: halaman pertama template apa adanya
  let page;
  if (kind === 'pdf') {
    const src = await LibPDF.load(tplBuf, { ignoreEncryption: true });
    const [embedded] = await pdf.embedPdf(src, [0]);
    page = pdf.addPage([embedded.width, embedded.height]);
    page.drawPage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
  } else {
    const img = await embedImage(pdf, tplBuf);
    // Lebar A4 lanskap; tinggi mengikuti rasio gambar
    const W0 = 842; const H0 = Math.round((img.height / img.width) * W0);
    page = pdf.addPage([W0, H0]);
    page.drawImage(img, { x: 0, y: 0, width: W0, height: H0 });
  }
  const { width: W, height: H } = page.getSize();
  const u = Math.min(W, H) / 595; // skala relatif terhadap A4 lanskap

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold);

  // ── Isian mengikuti tata letak template (x/y = titik tengah dalam persen; y dari atas)
  const L = normalizeLayout(layout);
  const px = (f) => (f.x / 100) * W;
  const pyTop = (f) => (f.y / 100) * H; // jarak dari atas
  /** Teks satu baris berpusat di (x, y) isian */
  const text = (f, value, font, color, maxW = W * 0.8) => {
    if (!f.show) return;
    const t = safeText(font, value);
    if (!t) return;
    let s = f.size * u;
    while (s > 5 && font.widthOfTextAtSize(t, s) > maxW) s -= 0.5;
    const w = font.widthOfTextAtSize(t, s);
    const x = Math.min(Math.max(px(f) - w / 2, 4), W - w - 4);
    page.drawText(t, { x, y: H - pyTop(f) - s * 0.35, size: s, font, color });
  };

  text(L.nomor, L.nomor.label === false ? String(c.nomor || '') : `Nomor: ${c.nomor}`, regular, hex('#3f4b45'));
  text(L.nama, [c.nama_penerima, c.gelar].filter(Boolean).join(', '), serifBold, hex('#10291b'));
  // Keterangan, nama kegiatan & tanggal sudah tertulis di desain template (sama untuk semua peserta)

  // ── Tanda tangan elektronik (+ stempel): blok berpusat di (x, y)
  if (L.ttd.show) {
    const slots = slotTandaTangan(c, sub);
    const k = L.ttd.size / 10; // skala blok mengikuti ukuran huruf
    const slotW = 190 * u * k; const gap = 50 * u * k; const blockH = 100 * u * k;
    const totalW = slots.length * slotW + (slots.length - 1) * gap;
    let x = px(L.ttd) - totalW / 2;
    const top = H - pyTop(L.ttd) + blockH / 2; // baris jabatan (koordinat PDF dari bawah)
    for (const s of slots) {
      const j = safeText(regular, s.jabatan);
      const js = 10 * u * k;
      page.drawText(j, { x: x + (slotW - regular.widthOfTextAtSize(j, js)) / 2, y: top - js, size: js, font: regular, color: hex('#33433a') });
      // Tanda tangan dulu, stempel di atasnya
      let adaTtd = false;
      try {
        const tt = s.ttd ? await embedImage(pdf, s.ttd) : null;
        if (tt) { const p = s.posisi.ttd; const d = tt.scaleToFit(110 * p.s * u * k, 48 * p.s * u * k); page.drawImage(tt, { x: x + p.x * u * k - d.width / 2, y: top - p.y * u * k - d.height / 2, width: d.width, height: d.height }); adaTtd = true; }
      } catch { /* tanda tangan tidak valid */ }
      try {
        const st = adaTtd && s.stempel ? await embedImage(pdf, s.stempel) : null;
        if (st) { const p = s.posisi.stempel; const d = st.scaleToFit(62 * p.s * u * k, 62 * p.s * u * k); page.drawImage(st, { x: x + p.x * u * k - d.width / 2, y: top - p.y * u * k - d.height / 2, width: d.width, height: d.height, opacity: 0.85 }); }
      } catch { /* stempel tidak valid */ }
      const lineY = top - 70 * u * k;
      page.drawLine({ start: { x: x + 20 * u * k, y: lineY }, end: { x: x + slotW - 20 * u * k, y: lineY }, thickness: 0.6 * u, color: hex('#8a9a90') });
      const n = safeText(bold, s.nama);
      const ns = 10.5 * u * k;
      if (n) page.drawText(n, { x: x + (slotW - bold.widthOfTextAtSize(n, ns)) / 2, y: lineY - 4 * u * k - ns, size: ns, font: bold, color: hex('#10291b') });
      const e = s.signed ? 'Ditandatangani secara elektronik' : 'Menunggu tanda tangan';
      const es = 7.5 * u * k;
      page.drawText(e, { x: x + (slotW - regular.widthOfTextAtSize(e, es)) / 2, y: lineY - 20 * u * k - es, size: es, font: regular, color: hex(MUTED) });
      x += slotW + gap;
    }
  }

  // ── QR verifikasi (berpusat di x, y) + kode keaslian
  if (L.qr.show) {
    const qrPng = await QRCode.toBuffer(verifyUrl(c.code), { margin: 1, width: 240, color: { dark: '#0f3d24', light: '#ffffff' } });
    const qr = await pdf.embedPng(qrPng);
    const qs = L.qr.size * u;
    page.drawImage(qr, { x: px(L.qr) - qs / 2, y: H - pyTop(L.qr) - qs / 2, width: qs, height: qs });
  }
  text(L.kode, `Kode keaslian: ${authenticityCode(c)}`, regular, hex(MUTED));

  return Buffer.from(await pdf.save());
}

/**
 * Sertifikat resmi: memakai berkas template yang diunggah bila ada & valid,
 * selain itu desain bawaan (template pustaka / template lama tanpa berkas).
 */
async function buildCertificatePdf(c, sub, templateBuffer = null, layout = null) {
  if (templateBuffer && fileKind(templateBuffer)) {
    try {
      return await buildFromTemplate(templateBuffer, c, sub, layout);
    } catch (err) {
      require('../utils/logger.util').warn(`[Sertifikat] Template tidak dapat dipakai (${err.message}); memakai desain bawaan`);
    }
  }
  return buildDefaultPdf(c, sub);
}

module.exports = { buildCertificatePdf, buildFromTemplate, buildDefaultPdf, fileKind, authenticityCode, verifyUrl, slotTandaTangan };

