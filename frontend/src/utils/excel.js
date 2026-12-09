/**
 * Ekspor laporan ke Excel (.xlsx) yang rapi: kop laporan, tabel bergaris, header berwarna,
 * baris zebra, total otomatis (rumus SUM), kolom selebar isinya, header dibekukan + filter,
 * dan siap cetak (landscape, muat satu lebar halaman, header berulang).
 *
 * ExcelJS dimuat saat tombol ekspor ditekan agar tidak membebani bundle awal.
 *
 * exportExcel({
 *   fileName: 'Laporan_Kegiatan',            // tanpa ekstensi; tanggal ditambahkan otomatis
 *   title: 'Laporan Kegiatan Workshop',
 *   subtitle: 'Hubungan Masyarakat',          // opsional
 *   info: [['Periode', 'Semua periode']],     // opsional, baris keterangan di bawah judul
 *   sheets: [{
 *     name: 'Rekap Kegiatan',
 *     numbered: true,                         // tambah kolom "No"
 *     columns: [{ header: 'Kegiatan', key: 'nama', width?: 40, type?: 'text'|'number'|'percent', align? }],
 *     rows: [{ nama: '...' }],
 *     totals: true,                           // baris total untuk kolom number
 *     emptyText: 'Tidak ada data',
 *   }],
 * })
 */

const C = {
  brand: 'FF14532D',
  brandSoft: 'FFE8F2EC',
  zebra: 'FFF5FAF7',
  border: 'FFD1D9D4',
  borderStrong: 'FF8FB39C',
  text: 'FF1F2937',
  muted: 'FF6B7280',
  white: 'FFFFFFFF',
};
const FONT = 'Calibri';
const thin = color => ({ style: 'thin', color: { argb: color } });

const colLetter = n => {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};

const safeSheetName = (name, used) => {
  let base = String(name || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet';
  let n = base, i = 2;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
};

export const safeFileName = s => String(s || '').normalize('NFKD').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'Laporan';

function cellValue(col, raw) {
  if (raw === null || raw === undefined || raw === '') return col.type === 'number' ? 0 : '-';
  if (col.type === 'number') { const n = Number(raw); return Number.isFinite(n) ? n : raw; }
  if (col.type === 'percent') { const n = Number(raw); return Number.isFinite(n) ? (n > 1 ? n / 100 : n) : raw; }
  return String(raw);
}

/** Nada warna teks untuk kolom status (Hadir = hijau, Tidak hadir/Ditolak = merah, Menunggu = kuning) */
const TONE = {
  ok: 'FF15803D',
  bad: 'FFB42318',
  warn: 'FFB45309',
};
function statusTone(value) {
  const v = String(value || '').toLowerCase();
  if (!v || v === '-') return null;
  if (/tidak|ditolak|batal|gagal|belum|nonaktif|kedaluwarsa/.test(v)) return TONE.bad;
  if (/menunggu|proses|antre|tertunda|draf/.test(v)) return TONE.warn;
  if (/hadir|terdaftar|selesai|terbit|lulus|aktif|valid|disetujui|diterima|dikirim/.test(v)) return TONE.ok;
  return null;
}
const isStatusCol = col => col.status ?? /status|kehadiran/i.test(col.header);
const numericType = col => col.type === 'number' || col.type === 'percent' || col.type === 'index';
const rawOf = (col, row) => (typeof col.value === 'function' ? col.value(row) : row[col.key]);

function buildSheet(wb, sheet, meta, usedNames) {
  const columns = [
    ...(sheet.numbered ? [{ header: 'No', key: '__no', type: 'index', width: 6 }] : []),
    ...sheet.columns,
  ];
  const ncol = columns.length;
  const last = colLetter(ncol);
  const rows = sheet.rows || [];
  const ws = wb.addWorksheet(safeSheetName(sheet.name, usedNames), {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 9, orientation: ncol > 6 ? 'landscape' : 'portrait',
      fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
      horizontalCentered: true,
    },
    headerFooter: { oddFooter: `&L&8${meta.title}&R&8Halaman &P dari &N` },
  });

  // ── Lebar kolom dihitung lebih dulu (dipakai untuk menata blok keterangan)
  // +3 ruang untuk tombol filter di header agar judul kolom tidak tertutup
  const widths = columns.map(col => {
    if (col.width) return col.width;
    const longest = rows.reduce((m, row) => {
      const v = col.type === 'index' ? String(rows.length) : String(rawOf(col, row) ?? '');
      return Math.max(m, ...v.split('\n').map(x => x.length));
    }, String(col.header).length + 3);
    const isNum = col.type === 'number' || col.type === 'percent';
    return Math.min(isNum ? 18 : 48, Math.max(isNum ? 12 : 14, longest + 3));
  });
  widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  // ── Kop laporan (rata tengah selebar tabel)
  let r = 1;
  const merged = (text, font, height) => {
    if (ncol > 1) ws.mergeCells(`A${r}:${last}${r}`);
    const cell = ws.getCell(`A${r}`);
    cell.value = text;
    cell.font = { name: FONT, ...font };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    if (height) ws.getRow(r).height = height;
    r += 1;
  };
  merged('UNIVERSITAS ANDALAS', { size: 11, bold: true, color: { argb: C.brand } }, 18);
  merged(meta.title, { size: 16, bold: true, color: { argb: C.text } }, 26);
  if (meta.subtitle) merged(meta.subtitle, { size: 10, color: { argb: C.muted } }, 16);
  // Garis pemisah kop (pita hijau tipis)
  for (let i = 1; i <= ncol; i += 1) {
    ws.getRow(r).getCell(i).border = { bottom: { style: 'medium', color: { argb: C.brand } } };
  }
  ws.getRow(r).height = 6;
  r += 2;

  // ── Blok keterangan: label (lebar cukup, tanpa melebarkan kolom "No") + nilai, dalam kotak lembut
  const info = [...(meta.info || []), ['Dicetak', meta.printedAt]];
  let labelSpan = 1;
  for (let acc = widths[0]; acc < 16 && labelSpan < ncol - 1; labelSpan += 1) acc += widths[labelSpan];
  const L = colLetter(labelSpan);
  const V = colLetter(Math.min(labelSpan + 1, ncol));
  info.forEach(([label, value], idx) => {
    if (labelSpan > 1) ws.mergeCells(`A${r}:${L}${r}`);
    if (ncol > labelSpan + 1) ws.mergeCells(`${V}${r}:${last}${r}`);
    const a = ws.getCell(`A${r}`);
    a.value = label;
    a.font = { name: FONT, size: 10, bold: true, color: { argb: C.muted } };
    a.alignment = { vertical: 'middle', indent: 1 };
    const b = ws.getCell(`${V}${r}`);
    b.value = ncol > 1 ? `: ${value}` : `${label}: ${value}`;
    b.font = { name: FONT, size: 10, color: { argb: C.text } };
    b.alignment = { vertical: 'middle', wrapText: true };
    const top = idx === 0, bottom = idx === info.length - 1;
    for (let i = 1; i <= ncol; i += 1) {
      const cell = ws.getRow(r).getCell(i);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.brandSoft } };
      cell.border = {
        ...(top ? { top: thin(C.borderStrong) } : {}),
        ...(bottom ? { bottom: thin(C.borderStrong) } : {}),
        ...(i === 1 ? { left: thin(C.borderStrong) } : {}),
        ...(i === ncol ? { right: thin(C.borderStrong) } : {}),
      };
    }
    ws.getRow(r).height = 18;
    r += 1;
  });
  r += 1; // baris kosong

  // ── Header tabel
  const headerRow = r;
  const hr = ws.getRow(headerRow);
  columns.forEach((col, i) => {
    const cell = hr.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: FONT, size: 10.5, bold: true, color: { argb: C.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.brand } };
    cell.alignment = { vertical: 'middle', horizontal: numericType(col) ? 'center' : 'left', wrapText: true, indent: numericType(col) ? 0 : 1 };
    cell.border = { top: thin(C.brand), bottom: thin(C.brand), left: thin(C.white), right: thin(C.white) };
  });
  hr.height = 32;
  r += 1;

  // ── Isi
  const firstData = r;
  if (!rows.length) {
    if (ncol > 1) ws.mergeCells(`A${r}:${last}${r}`);
    const cell = ws.getCell(`A${r}`);
    cell.value = sheet.emptyText || 'Tidak ada data untuk filter yang dipilih';
    cell.font = { name: FONT, size: 10, italic: true, color: { argb: C.muted } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: thin(C.border), bottom: thin(C.border), left: thin(C.border), right: thin(C.border) };
    ws.getRow(r).height = 24;
    r += 1;
  }
  rows.forEach((row, idx) => {
    const xr = ws.getRow(r);
    let lines = 1;
    columns.forEach((col, i) => {
      const cell = xr.getCell(i + 1);
      const value = col.type === 'index' ? idx + 1 : cellValue(col, rawOf(col, row));
      cell.value = value;
      const numeric = numericType(col);
      const tone = isStatusCol(col) ? statusTone(value) : null;
      cell.font = { name: FONT, size: 10, color: { argb: tone || C.text }, ...(col.bold || (tone && tone !== TONE.ok) ? { bold: true } : {}) };
      cell.alignment = { vertical: 'middle', horizontal: col.align || (numeric ? 'center' : 'left'), wrapText: !numeric, indent: numeric ? 0 : 1 };
      if (col.type === 'number') cell.numFmt = '#,##0';
      if (col.type === 'percent') cell.numFmt = '0.0%';
      cell.border = { top: thin(C.border), bottom: thin(C.border), left: thin(C.border), right: thin(C.border) };
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.zebra } };
      if (!numeric) {
        const perLine = Math.max(1, Math.floor(widths[i] * 1.25) - 2); // Calibri 10 ≈ 1,25 karakter per satuan lebar
        lines = Math.max(lines, String(value).split('\n').reduce((n, part) => n + Math.max(1, Math.ceil(part.length / perLine)), 0));
      }
    });
    // Tinggi baris mengikuti teks terpanjang yang terbungkus
    xr.height = Math.min(120, 20 + (lines - 1) * 13);
    r += 1;
  });
  const lastData = r - 1;

  // ── Total (rumus SUM agar tetap benar bila data diedit di Excel)
  if (sheet.totals && rows.length) {
    const tr = ws.getRow(r);
    const labelSpanTotal = Math.max(1, columns.findIndex(c => c.type === 'number' || c.type === 'percent'));
    if (labelSpanTotal > 1) ws.mergeCells(`A${r}:${colLetter(labelSpanTotal)}${r}`);
    columns.forEach((col, i) => {
      const cell = tr.getCell(i + 1);
      if (i === 0) cell.value = 'TOTAL';
      if (col.type === 'number') {
        const Lc = colLetter(i + 1);
        const result = rows.reduce((s, row) => s + (Number(rawOf(col, row)) || 0), 0);
        cell.value = { formula: `SUM(${Lc}${firstData}:${Lc}${lastData})`, result };
        cell.numFmt = '#,##0';
      }
      cell.font = { name: FONT, size: 10.5, bold: true, color: { argb: C.brand } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C.brandSoft } };
      cell.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', indent: i === 0 ? 1 : 0 };
      cell.border = { top: { style: 'medium', color: { argb: C.borderStrong } }, bottom: thin(C.borderStrong), left: thin(C.border), right: thin(C.border) };
    });
    tr.height = 22;
    r += 1;
  }

  // ── Catatan kaki
  r += 1;
  if (ncol > 1) ws.mergeCells(`A${r}:${last}${r}`);
  const foot = ws.getCell(`A${r}`);
  foot.value = `${rows.length} baris data · Dokumen ini dihasilkan otomatis oleh SERTA UNAND (Sistem E-Registrasi & Tanda tangan Andalas).`;
  foot.font = { name: FONT, size: 9, italic: true, color: { argb: C.muted } };
  foot.alignment = { horizontal: 'left', vertical: 'middle' };

  ws.views = [{ state: 'frozen', ySplit: headerRow, showGridLines: false }];
  if (rows.length) ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: lastData, column: ncol } };
  ws.pageSetup.printTitlesRow = `${headerRow}:${headerRow}`;
}

export async function exportExcel({ fileName, title, subtitle, info, sheets }) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SERTA UNAND';
  wb.created = new Date();
  const now = new Date();
  const printedAt = `${now.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })} pukul ${now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB`;
  const used = new Set();
  sheets.forEach(sheet => buildSheet(wb, sheet, { title, subtitle, info, printedAt }, used));

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeFileName(fileName)}_${now.toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
