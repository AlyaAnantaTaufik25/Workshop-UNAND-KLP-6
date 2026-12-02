/**
 * Impor akun pengguna dari Excel: template (dengan petunjuk & contoh) dan pembaca berkas.
 * ExcelJS dimuat saat dibutuhkan agar tidak membebani bundle awal.
 */

/** Kolom template — urutan & judul harus sama dengan yang dibaca parseUserFile */
export const IMPORT_COLUMNS = [
  { key: 'nama', header: 'Nama Lengkap *', width: 30, note: 'Wajib. Nama sesuai identitas, dipakai di sertifikat.' },
  { key: 'email', header: 'Email *', width: 32, note: 'Wajib & unik. Dipakai untuk masuk.' },
  { key: 'peran', header: 'Peran *', width: 20, note: 'Peserta, Mitra, Sekretariat Rektor, atau Rektor.' },
  { key: 'jenis', header: 'Jenis Peserta', width: 16, note: 'Khusus Peserta: Mahasiswa, Umum, Dosen, atau Profesional.' },
  { key: 'nim', header: 'NIM', width: 16, note: 'Wajib bila Jenis Peserta = Mahasiswa.' },
  { key: 'prodi', header: 'Program Studi', width: 24, note: 'Opsional (mahasiswa/dosen).' },
  { key: 'instansi', header: 'Instansi Mitra', width: 32, note: 'Wajib untuk peran Mitra; harus sama persis dengan nama di Kelola Mitra.' },
  { key: 'jabatan', header: 'Jabatan', width: 24, note: 'Opsional (mitra / pimpinan).' },
  { key: 'telepon', header: 'Telepon', width: 18, note: 'Opsional. Tulis sebagai teks, mis. 081234567890.' },
  { key: 'status', header: 'Status', width: 12, note: 'Aktif (bawaan) atau Nonaktif.' },
];

export const IMPORT_RULES = [
  'Gunakan template resmi; jangan mengubah urutan atau judul kolom.',
  'Isi data mulai baris ke-2 pada sheet "Data Pengguna". Kolom bertanda * wajib diisi.',
  'Email harus unik — email yang sudah terdaftar atau ganda di berkas akan dilewati.',
  'Peran Humas tidak dapat diimpor (akun Humas hanya satu).',
  'Peran Mitra wajib mengisi Instansi yang sudah terdaftar di menu Mitra.',
  'Peserta Mahasiswa wajib mengisi NIM.',
  'Maksimal 500 pengguna per berkas, format .xlsx.',
  'Semua akun baru memakai kata sandi bawaan "password123" dan wajib menggantinya saat pertama masuk.',
];

const CONTOH = [
  { nama: 'Rahmat Hidayat', email: 'rahmat.hidayat@student.unand.ac.id', peran: 'Peserta', jenis: 'Mahasiswa', nim: '2211522001', prodi: 'Sistem Informasi', instansi: '', jabatan: '', telepon: '081234567801', status: 'Aktif' },
  { nama: 'Siti Aminah', email: 'siti.aminah@gmail.com', peran: 'Peserta', jenis: 'Umum', nim: '', prodi: '', instansi: '', jabatan: '', telepon: '081234567802', status: 'Aktif' },
  { nama: 'Dr. Budi Santoso', email: 'budi.santoso@unand.ac.id', peran: 'Peserta', jenis: 'Dosen', nim: '', prodi: 'Teknik Informatika', instansi: '', jabatan: '', telepon: '', status: 'Aktif' },
  { nama: 'Andi Pratama', email: 'andi.pratama@semenpadang.co.id', peran: 'Mitra', jenis: '', nim: '', prodi: '', instansi: 'PT Semen Padang', jabatan: 'Manajer Humas', telepon: '081234567803', status: 'Aktif' },
];

const GREEN = 'FF14532D';
const thin = { style: 'thin', color: { argb: 'FFD1D9D4' } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

function styleHeader(row) {
  row.height = 22;
  row.eachCell(c => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    c.alignment = { vertical: 'middle' };
    c.border = border;
  });
}

async function saveWorkbook(wb, fileName) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Unduh template .xlsx: sheet data (dengan pilihan dropdown), contoh pengisian, dan petunjuk */
export async function downloadUserTemplate(instansiList = []) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Workshop UNAND';

  // 1. Data Pengguna (diisi Humas)
  const data = wb.addWorksheet('Data Pengguna', { views: [{ state: 'frozen', ySplit: 1 }] });
  data.columns = IMPORT_COLUMNS.map(c => ({ header: c.header, key: c.key, width: c.width }));
  styleHeader(data.getRow(1));
  IMPORT_COLUMNS.forEach((c, i) => { data.getRow(1).getCell(i + 1).note = c.note; });
  const col = key => String.fromCharCode(65 + IMPORT_COLUMNS.findIndex(c => c.key === key));
  // Validasi berbasis rentang (tidak membuat 500 baris kosong di berkas)
  const list = (ref, values) => {
    data.dataValidations.add(`${ref}2:${ref}501`, { type: 'list', allowBlank: true, formulae: [values], showErrorMessage: true, errorTitle: 'Pilihan tidak valid', error: 'Pilih dari daftar yang tersedia.' });
  };
  list(col('peran'), '"Peserta,Mitra,Sekretariat Rektor,Rektor"');
  list(col('jenis'), '"Mahasiswa,Umum,Dosen,Profesional"');
  list(col('status'), '"Aktif,Nonaktif"');
  if (instansiList.length) list(col('instansi'), `Petunjuk!$B$${15}:$B$${14 + instansiList.length}`);
  data.getColumn(col('telepon')).numFmt = '@';
  data.getColumn(col('nim')).numFmt = '@';

  // 2. Contoh Pengisian
  const contoh = wb.addWorksheet('Contoh Pengisian');
  contoh.columns = IMPORT_COLUMNS.map(c => ({ header: c.header, key: c.key, width: c.width }));
  styleHeader(contoh.getRow(1));
  CONTOH.forEach(r => {
    const row = contoh.addRow(r);
    row.eachCell({ includeEmpty: true }, c => { c.border = border; c.font = { color: { argb: 'FF374151' } }; });
  });
  contoh.addRow([]);
  contoh.addRow(['Baris di atas hanya contoh. Isi data asli di sheet "Data Pengguna".']).getCell(1).font = { italic: true, color: { argb: 'FF6B7280' } };

  // 3. Petunjuk
  const p = wb.addWorksheet('Petunjuk');
  p.getColumn(1).width = 4;
  p.getColumn(2).width = 110;
  p.getCell('B1').value = 'Petunjuk Impor Akun Pengguna — Workshop UNAND';
  p.getCell('B1').font = { bold: true, size: 14, color: { argb: GREEN } };
  p.getCell('B3').value = 'Ketentuan';
  p.getCell('B3').font = { bold: true };
  IMPORT_RULES.forEach((rule, i) => {
    p.getCell(`A${4 + i}`).value = i + 1;
    p.getCell(`B${4 + i}`).value = rule;
    p.getCell(`B${4 + i}`).alignment = { wrapText: true };
  });
  p.getCell('B14').value = 'Daftar instansi mitra terdaftar (salin persis untuk kolom "Instansi Mitra")';
  p.getCell('B14').font = { bold: true };
  instansiList.forEach((nama, i) => { p.getCell(`B${15 + i}`).value = nama; });
  if (!instansiList.length) p.getCell('B15').value = '(Belum ada instansi mitra terdaftar)';

  // Buka sheet data saat berkas dibuka
  wb.views = [{ activeTab: 0 }];
  await saveWorkbook(wb, 'Template_Impor_Pengguna_Workshop_UNAND.xlsx');
}

const cellText = v => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') {
    if (v.text) return String(v.text);
    if (v.richText) return v.richText.map(t => t.text).join('');
    if (v.result !== undefined) return String(v.result);
    if (v.hyperlink) return String(v.hyperlink).replace(/^mailto:/, '');
  }
  return String(v);
};

/** Baca berkas .xlsx → [{ baris, nama, email, ... }] (baris kosong dilewati) */
export async function parseUserFile(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Gunakan berkas Excel .xlsx dari template.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran berkas maksimal 5 MB.');
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.getWorksheet('Data Pengguna') || wb.worksheets[0];
  if (!ws) throw new Error('Sheet "Data Pengguna" tidak ditemukan.');
  // Cocokkan kolom berdasarkan judul (toleran terhadap tanda *)
  const norm = s => cellText(s).replace('*', '').trim().toLowerCase();
  const headerMap = {};
  ws.getRow(1).eachCell((c, i) => {
    const found = IMPORT_COLUMNS.find(col => norm(col.header) === norm(c.value));
    if (found) headerMap[found.key] = i;
  });
  if (!headerMap.nama || !headerMap.email) throw new Error('Judul kolom tidak sesuai template. Unduh ulang template lalu salin data Anda.');
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const item = { baris: n };
    IMPORT_COLUMNS.forEach(col => { item[col.key] = headerMap[col.key] ? cellText(row.getCell(headerMap[col.key]).value).trim() : ''; });
    if (IMPORT_COLUMNS.some(col => item[col.key])) rows.push(item);
  });
  if (!rows.length) throw new Error('Berkas tidak berisi data pada sheet "Data Pengguna".');
  return rows;
}
