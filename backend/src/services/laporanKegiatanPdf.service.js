/**
 * Laporan pertanggungjawaban kegiatan (PDF A4, dibuat di server):
 *   1. Informasi kegiatan        4. Hasil evaluasi peserta
 *   2. Ringkasan peserta         5. Sertifikat
 *   3. Kehadiran per hari        6. Lampiran: daftar peserta & kehadiran
 * Data diambil dari sistem saat laporan diunduh, sehingga selalu terbaru.
 */
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const storage = require('./storage.service');

const LOGO = path.join(__dirname, '../../assets/logo-unand.png');
const GREEN = '#14532d';
const GREEN_SOFT = '#e8f2ec';
const TEXT = '#1f2937';
const MUTED = '#5d6a63';
const LINE = '#d1d9d4';
const M = 50; // margin halaman

/** Font standar PDF hanya mendukung WinAnsi: karakter lain diganti padanan ASCII */
function t(v) {
  if (v === null || v === undefined || v === '') return '-';
  return String(v)
    .replace(/[≤]/g, '<=').replace(/[≥]/g, '>=').replace(/[→]/g, '->').replace(/[←]/g, '<-').replace(/[×]/g, 'x')
    .normalize('NFKC')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF–—‘’“”•…]/g, '');
}

function heading(doc, nomor, judul) {
  ensure(doc, 70);
  doc.moveDown(0.8);
  const y = doc.y;
  const lebar = doc.page.width - 2 * M;
  doc.rect(M, y, 22, 22).fill(GREEN);
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text(String(nomor), M, y + 6, { width: 22, align: 'center' });
  doc.fillColor(GREEN).font('Helvetica-Bold').fontSize(12).text(t(judul).toUpperCase(), M + 32, y + 6, { characterSpacing: 0.3 });
  doc.moveTo(M + 32, y + 22).lineTo(M + lebar, y + 22).lineWidth(0.8).strokeColor('#9cc7ad').stroke();
  doc.y = y + 32;
  doc.x = M;
  doc.fillColor(TEXT).font('Helvetica').fontSize(10);
}

/** Tabel label–nilai bergaris (2 kolom). lebar = lebar total tabel; mengembalikan y bawah tabel */
function infoTable(doc, pairs, { x = M, lebar = doc.page.width - 2 * M, labelW = 130 } = {}) {
  const pad = 6;
  const valueW = lebar - labelW;
  let y = doc.y;
  const atas = y;
  pairs.forEach(([label, value], i) => {
    doc.font('Helvetica').fontSize(9.5);
    const h = Math.max(doc.heightOfString(t(value), { width: valueW - 2 * pad }), doc.heightOfString(t(label), { width: labelW - 2 * pad })) + 2 * pad;
    if (y + h > doc.page.height - M - 30) { doc.addPage(); y = doc.y; }
    doc.rect(x, y, labelW, h).fill(i % 2 ? '#f1f7f3' : GREEN_SOFT);
    if (i % 2) doc.rect(x + labelW, y, valueW, h).fill('#fbfdfc');
    doc.font('Helvetica-Bold').fontSize(9).fillColor(GREEN).text(t(label), x + pad, y + pad + 0.5, { width: labelW - 2 * pad });
    doc.font('Helvetica').fontSize(9.5).fillColor(TEXT).text(t(value), x + labelW + pad, y + pad, { width: valueW - 2 * pad });
    doc.moveTo(x, y + h).lineTo(x + lebar, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    y += h;
  });
  doc.rect(x, atas, lebar, y - atas).lineWidth(0.8).strokeColor(LINE).stroke();
  doc.moveTo(x + labelW, atas).lineTo(x + labelW, y).lineWidth(0.5).strokeColor(LINE).stroke();
  doc.y = y;
  doc.x = M;
  return y;
}

/** Pindah halaman bila sisa ruang kurang dari `tinggi` */
function ensure(doc, tinggi) {
  if (doc.y + tinggi > doc.page.height - M - 30) doc.addPage();
}

/** Kartu angka ringkas dalam satu baris */
function statRow(doc, stats) {
  ensure(doc, 60);
  const gap = 8;
  const w = (doc.page.width - 2 * M - gap * (stats.length - 1)) / stats.length;
  const y = doc.y;
  stats.forEach(([label, value], i) => {
    const x = M + i * (w + gap);
    doc.roundedRect(x, y, w, 48, 6).lineWidth(0.8).strokeColor(LINE).stroke();
    doc.font('Helvetica-Bold').fontSize(16).fillColor(GREEN).text(t(value), x + 10, y + 8, { width: w - 20 });
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(t(label), x + 10, y + 30, { width: w - 20 });
  });
  doc.y = y + 58;
  doc.fillColor(TEXT);
}

/** Tabel bergaris dengan header berulang di setiap halaman */
function table(doc, columns, rows, { emptyText = 'Tidak ada data', fontSize = 9 } = {}) {
  const totalW = doc.page.width - 2 * M;
  const fixed = columns.reduce((a, c) => a + (c.width || 0), 0);
  const flex = columns.filter((c) => !c.width).length;
  const widths = columns.map((c) => c.width || (totalW - fixed) / Math.max(flex, 1));
  const pad = 5;

  const drawHeader = () => {
    const y = doc.y;
    const h = 20;
    doc.rect(M, y, totalW, h).fill(GREEN);
    let x = M;
    columns.forEach((c, i) => {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff')
        .text(t(c.header), x + pad, y + 6, { width: widths[i] - 2 * pad, align: c.align || 'left', lineBreak: false, ellipsis: true });
      x += widths[i];
    });
    doc.y = y + h;
  };

  ensure(doc, 44);
  drawHeader();
  if (!rows.length) {
    doc.font('Helvetica-Oblique').fontSize(fontSize).fillColor(MUTED).text(emptyText, M + pad, doc.y + 6);
    doc.y += 8;
    doc.fillColor(TEXT);
    return;
  }
  rows.forEach((row, r) => {
    doc.font('Helvetica').fontSize(fontSize);
    const cells = columns.map((c) => t(typeof c.value === 'function' ? c.value(row, r) : row[c.key]));
    const h = Math.max(...cells.map((v, i) => doc.heightOfString(v, { width: widths[i] - 2 * pad }))) + 2 * pad;
    if (doc.y + h > doc.page.height - M - 30) { doc.addPage(); drawHeader(); }
    const y = doc.y;
    if (r % 2 === 1) doc.rect(M, y, totalW, h).fill('#f5faf7');
    let x = M;
    cells.forEach((v, i) => {
      doc.fillColor(TEXT).font(columns[i].bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize)
        .text(v, x + pad, y + pad, { width: widths[i] - 2 * pad, align: columns[i].align || 'left' });
      x += widths[i];
    });
    doc.moveTo(M, y + h).lineTo(M + totalW, y + h).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.y = y + h;
  });
  doc.moveDown(0.4);
}

function paragraph(doc, text, opts = {}) {
  const h = doc.heightOfString(t(text), { width: doc.page.width - 2 * M });
  ensure(doc, h + 4);
  doc.font(opts.italic ? 'Helvetica-Oblique' : 'Helvetica').fontSize(opts.size || 10).fillColor(opts.color || TEXT)
    .text(t(text), M, doc.y, { width: doc.page.width - 2 * M });
  doc.fillColor(TEXT);
}

/**
 * @param data {
 *   w: kegiatan (hasil serializeWorkshop + peserta/rekap dari detail()),
 *   hari: ['YYYY-MM-DD', ...], perHari: [{ tanggal, label, hadir, menunggu, ditolak, absen, persen }],
 *   peserta: [{ nama, jenis, email, hariHadir, statusAkhir, nomorSertifikat }],
 *   ringkas: { pendaftar, hadir, persen, batal, menunggu },
 *   evaluasi: { jumlah, rataKegiatan, rataPemateri, sebaran: {1..5}, komentar: [] },
 *   sertifikat: { status, template, diajukan, ttdMitra, ttdRektor, dikirim, terbit, diunduh },
 *   pengumuman: number, dibuatOleh, dibuatPada
 * }
 */
function buildLaporanKegiatanPdf(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Title: `Laporan Kegiatan - ${t(data.w.nama)}`, Author: 'SIM Workshop Universitas Andalas' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const { w } = data;
    const W = doc.page.width;

    // ── Kop surat (logo kiri, identitas di tengah, garis ganda)
    if (fs.existsSync(LOGO)) doc.image(LOGO, M, 38, { width: 58 });
    const kopX = M + 66;
    const kopW = W - 2 * M - 132;
    doc.font('Helvetica').fontSize(10).fillColor(TEXT).text('KEMENTERIAN PENDIDIKAN TINGGI, SAINS, DAN TEKNOLOGI', kopX, 40, { width: kopW, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(15).fillColor(GREEN).text('UNIVERSITAS ANDALAS', kopX, 54, { width: kopW, align: 'center' });
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor(TEXT).text('HUBUNGAN MASYARAKAT', kopX, 73, { width: kopW, align: 'center' });
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text('Kampus Limau Manis, Padang, Sumatera Barat 25163', kopX, 86, { width: kopW, align: 'center' });
    doc.moveTo(M, 104).lineTo(W - M, 104).lineWidth(2).strokeColor(GREEN).stroke();
    doc.moveTo(M, 107.5).lineTo(W - M, 107.5).lineWidth(0.6).stroke();

    doc.font('Helvetica-Bold').fontSize(14).fillColor(TEXT).text('LAPORAN PERTANGGUNGJAWABAN KEGIATAN', M, 126, { align: 'center', width: W - 2 * M, characterSpacing: 0.4 });
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(GREEN).text(t(w.nama), M + 40, doc.y + 5, { align: 'center', width: W - 2 * M - 80 });
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(t(`${w.jenis || 'Kegiatan'} · ${w.tanggal || '-'}`), M, doc.y + 3, { align: 'center', width: W - 2 * M });
    doc.y += 6;
    doc.x = M;

    // ── 1. Informasi kegiatan
    heading(doc, 1, 'Informasi Kegiatan');
    const infoAtas = doc.y;
    const lebarPoster = data.poster ? 130 : 0;
    const jarakPoster = data.poster ? 14 : 0;
    const bawahInfo = infoTable(doc, [
      ['Nama kegiatan', w.nama],
      ['Jenis kegiatan', w.jenis],
      ['Penyelenggara', w.penyelenggara],
      ['Tanggal pelaksanaan', w.tanggal],
      ['Waktu', w.waktu],
      ['Pelaksanaan', w.jenisPelaksanaan],
      ['Tempat', w.mode === 'online' ? (w.lokasi || 'Online') : w.lokasi],
      ['Pemateri', w.pemateri],
      ['Kuota', w.kuota ? `${w.kuota} peserta` : 'Tanpa batas'],
      ['Status kegiatan', data.statusLabel || w.status],
      ...(w.deskripsi ? [['Deskripsi', w.deskripsi]] : []),
    ], { lebar: W - 2 * M - lebarPoster - jarakPoster });
    // Poster kegiatan (JPG/PNG) di samping tabel informasi
    if (data.poster) {
      const px = W - M - lebarPoster;
      const tinggiPoster = 185;
      try {
        doc.rect(px, infoAtas, lebarPoster, tinggiPoster).fill('#f4f6f5');
        doc.image(data.poster, px + 4, infoAtas + 4, { fit: [lebarPoster - 8, tinggiPoster - 22], align: 'center', valign: 'center' });
        doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text('Poster kegiatan', px, infoAtas + tinggiPoster - 14, { width: lebarPoster, align: 'center' });
        doc.rect(px, infoAtas, lebarPoster, tinggiPoster).lineWidth(0.6).strokeColor(LINE).stroke();
        doc.y = Math.max(bawahInfo, infoAtas + tinggiPoster);
      } catch { doc.y = bawahInfo; /* poster bukan gambar yang didukung → dilewati */ }
      doc.x = M;
    }

    // ── 2. Ringkasan peserta
    heading(doc, 2, 'Ringkasan Peserta');
    const r = data.ringkas;
    statRow(doc, [
      ['Peserta terdaftar', r.pendaftar],
      ['Peserta hadir', r.hadir],
      ['Membatalkan', r.batal],
    ]);
    if (r.menunggu) paragraph(doc, `Catatan: ${r.menunggu} bukti kehadiran masih menunggu verifikasi saat laporan dibuat.`, { italic: true, color: MUTED, size: 9 });

    // ── 3. Kehadiran per hari
    heading(doc, 3, 'Kehadiran per Hari');
    table(doc, [
      { header: 'Hari', key: 'label' },
      { header: 'Hadir', key: 'hadir', width: 60, align: 'center' },
      { header: 'Menunggu', key: 'menunggu', width: 65, align: 'center' },
      { header: 'Ditolak', key: 'ditolak', width: 60, align: 'center' },
      { header: 'Tidak hadir', key: 'absen', width: 70, align: 'center' },
      { header: 'Kehadiran', value: (x) => `${x.persen}%`, width: 65, align: 'center', bold: true },
    ], data.perHari, { emptyText: 'Jadwal kegiatan belum diatur' });

    // ── 4. Evaluasi (judul, angka, dan sebaran tetap satu halaman)
    ensure(doc, data.evaluasi.jumlah ? 210 : 70);
    heading(doc, 4, 'Hasil Evaluasi Peserta');
    const e = data.evaluasi;
    if (!e.jumlah) {
      paragraph(doc, 'Belum ada peserta yang mengisi ulasan/evaluasi kegiatan.', { italic: true, color: MUTED });
    } else {
      statRow(doc, [
        ['Jumlah ulasan', e.jumlah],
        ['Rata-rata kegiatan (1-5)', e.rataKegiatan],
        ['Rata-rata pemateri (1-5)', e.rataPemateri ?? '-'],
        ['Partisipasi ulasan', `${data.ringkas.hadir ? Math.round((e.jumlah / data.ringkas.hadir) * 100) : 0}%`],
      ]);
      // Sebaran nilai: batang horizontal ringkas
      const barX = M + 70;
      const barW = W - 2 * M - 70 - 90;
      ensure(doc, 5 * 17 + 10);
      [5, 4, 3, 2, 1].forEach((n) => {
        const jml = e.sebaran[n] || 0;
        const persen = Math.round((jml / e.jumlah) * 100);
        const y = doc.y;
        doc.font('Helvetica-Bold').fontSize(9).fillColor(TEXT).text(`${n} bintang`, M, y + 1, { width: 64 });
        doc.roundedRect(barX, y + 2, barW, 8, 4).fill('#edf1ee');
        if (jml) doc.roundedRect(barX, y + 2, Math.max(8, (barW * jml) / e.jumlah), 8, 4).fill('#e5a50a');
        doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(`${jml} penilai (${persen}%)`, barX + barW + 10, y + 1, { width: 80 });
        doc.y = y + 17;
      });
      doc.x = M;
      if (e.komentar.length) {
        doc.moveDown(0.6);
        paragraph(doc, `Masukan peserta (${e.komentar.length} terbaru, tanpa nama):`, { color: MUTED, size: 9.5 });
        doc.moveDown(0.3);
        e.komentar.forEach((k) => {
          const teks = t(`"${k.komentar}"`);
          doc.font('Helvetica-Oblique').fontSize(9.5);
          const h = doc.heightOfString(teks, { width: W - 2 * M - 70 }) + 10;
          ensure(doc, h + 4);
          const y = doc.y;
          doc.rect(M, y, W - 2 * M, h).fill('#f7f9f8');
          doc.rect(M, y, 3, h).fill('#9cc7ad');
          doc.fillColor(TEXT).text(teks, M + 12, y + 5, { width: W - 2 * M - 70 });
          doc.font('Helvetica-Bold').fontSize(9).fillColor('#a16207').text(`${k.rating}/5`, W - M - 50, y + 5, { width: 42, align: 'right' });
          doc.y = y + h + 4;
          doc.x = M;
        });
      }
    }

    // ── 5. Sertifikat
    ensure(doc, 230); // bagian sertifikat tidak dipotong ke halaman berikutnya
    heading(doc, 5, 'Sertifikat');
    const s = data.sertifikat;
    infoTable(doc, [
      ['Status penerbitan', s.status],
      ['Template', s.template],
      ['Diajukan', s.diajukan],
      ...(s.ttdMitra !== undefined ? [['Tanda tangan mitra', s.ttdMitra]] : []),
      ...(s.ttdRektor !== undefined ? [['Tanda tangan Rektor', s.ttdRektor]] : []),
      ['Dikirim ke peserta', s.dikirim],
      ['Sertifikat terbit', `${s.terbit} sertifikat`],
      ['Sudah diunduh peserta', s.terbit ? `${s.diunduh} dari ${s.terbit} (${Math.round((s.diunduh / s.terbit) * 100)}%)` : '-'],
    ]);
    doc.moveDown(0.4);
    if (data.pengumuman) paragraph(doc, `Pengumuman yang dikirim ke peserta selama kegiatan: ${data.pengumuman}.`, { color: MUTED, size: 9.5 });

    // ── 6. Dokumentasi kegiatan (foto, 2 kolom)
    ensure(doc, 200);
    heading(doc, 6, 'Dokumentasi Kegiatan');
    const fotos = (data.dokumentasi || []).filter((f) => f.buffer);
    if (!fotos.length) {
      paragraph(doc, 'Belum ada foto dokumentasi yang diunggah. Unggah foto melalui halaman detail kegiatan (menu Dokumentasi).', { color: MUTED, size: 9.5 });
    } else {
      const gap = 14;
      const lebar = (W - 2 * M - gap) / 2;
      const tinggi = lebar * 0.66;
      for (let i = 0; i < fotos.length; i += 2) {
        ensure(doc, tinggi + 30);
        const y = doc.y;
        let bawah = y;
        for (const [j, f] of fotos.slice(i, i + 2).entries()) {
          const x = M + j * (lebar + gap);
          doc.rect(x, y, lebar, tinggi).fillColor('#f3f4f6').fill();
          try { doc.image(f.buffer, x, y, { fit: [lebar, tinggi], align: 'center', valign: 'center' }); } catch { /* gambar rusak */ }
          doc.font('Helvetica').fontSize(8).fillColor(MUTED)
            .text(t(`Foto ${i + j + 1}${f.keterangan ? ` — ${f.keterangan}` : ''}`), x, y + tinggi + 4, { width: lebar });
          bawah = Math.max(bawah, doc.y);
        }
        doc.y = bawah + 10;
        doc.x = M;
      }
      paragraph(doc, `Jumlah foto dokumentasi: ${fotos.length}.`, { color: MUTED, size: 9 });
    }

    // ── 7. Lampiran daftar hadir
    ensure(doc, 140);
    heading(doc, 7, 'Lampiran: Daftar Hadir Peserta');
    table(doc, [
      { header: 'No', value: (_x, i) => i + 1, width: 28, align: 'center' },
      { header: 'Nama peserta', key: 'nama' },
      { header: 'Jenis', key: 'jenis', width: 70 },
      ...(data.hari.length > 1 ? [{ header: 'Hari hadir', value: (x) => `${x.hariHadir}/${data.hari.length}`, width: 58, align: 'center' }] : []),
      { header: 'Kehadiran', key: 'statusAkhir', width: 82 },
      { header: 'No. sertifikat', key: 'nomorSertifikat', width: 118 },
    ], data.peserta, { emptyText: 'Belum ada peserta terdaftar', fontSize: 8.5 });

    // ── Pengesahan
    ensure(doc, 150);
    doc.moveDown(1.5);
    const kolom = 200;
    const ttdX = W - M - kolom;
    const ttdY = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor(TEXT)
      .text(t(`Padang, ${data.tanggalCetak || data.dibuatPada || ''}`), ttdX, ttdY, { width: kolom, align: 'center' })
      .text('Penanggung jawab kegiatan,', ttdX, ttdY + 15, { width: kolom, align: 'center' });
    doc.font('Helvetica-Bold').text(t(data.dibuatOleh || '........................................'), ttdX, ttdY + 85, { width: kolom, align: 'center', underline: Boolean(data.dibuatOleh) });
    doc.font('Helvetica').fontSize(9).fillColor(MUTED).text(t(w.penyelenggara || 'Universitas Andalas'), ttdX, ttdY + 100, { width: kolom, align: 'center' });
    doc.fillColor(TEXT);

    // ── Kaki halaman: penanda dokumen & nomor halaman
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      // Teks kaki berada di area margin bawah: matikan margin sementara agar pdfkit tidak menambah halaman
      const marginBawah = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      const y = doc.page.height - M + 12;
      doc.moveTo(M, y - 6).lineTo(W - M, y - 6).lineWidth(0.5).strokeColor(LINE).stroke();
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
        .text(t(`Dibuat otomatis oleh SERTA UNAND pada ${data.dibuatPada}${data.dibuatOleh ? ` oleh ${data.dibuatOleh}` : ''}`), M, y, { width: W - 2 * M - 80, lineBreak: false })
        .text(`Halaman ${i - range.start + 1} dari ${range.count}`, W - M - 80, y, { width: 80, align: 'right', lineBreak: false });
      doc.page.margins.bottom = marginBawah;
    }
    doc.end();
  });
}

/** Poster kegiatan sebagai Buffer gambar (JPG/PNG) atau null */
function posterBuffer(storedPoster) {
  if (!storedPoster) return null;
  try {
    const buf = storage.readBuffer(storedPoster);
    if (!buf || buf.length < 8) return null;
    const png = buf[0] === 0x89 && buf[1] === 0x50;
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    return png || jpg ? buf : null;
  } catch { return null; }
}

module.exports = { buildLaporanKegiatanPdf, posterBuffer };
