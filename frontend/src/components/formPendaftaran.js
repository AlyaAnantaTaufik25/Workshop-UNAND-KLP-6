/**
 * Helper form pendaftaran kustom (dipakai FormJawaban, FormBuilder & tabel peserta).
 * Definisi pertanyaan: { id, label, tipe, wajib, petunjuk?, opsi?, terima? }
 */
import { readFileAsDataUrl } from '../api';

export const TIPE_PERTANYAAN = [
  { value: 'teks', label: 'Jawaban singkat' },
  { value: 'paragraf', label: 'Paragraf' },
  { value: 'pilihan', label: 'Pilihan ganda (satu)' },
  { value: 'centang', label: 'Kotak centang (banyak)' },
  { value: 'ya-tidak', label: 'Ya / Tidak' },
  { value: 'angka', label: 'Angka' },
  { value: 'berkas', label: 'Unggah berkas' },
];

export const JENIS_BERKAS = [
  { value: 'pdf', label: 'PDF', mime: 'application/pdf', ext: '.pdf' },
  { value: 'jpg', label: 'JPG', mime: 'image/jpeg', ext: '.jpg,.jpeg' },
  { value: 'png', label: 'PNG', mime: 'image/png', ext: '.png' },
];

export const MAKS_BERKAS = 5 * 1024 * 1024;
export const MAKS_PERTANYAAN = 20;

const idBaru = () => `q${Math.random().toString(36).slice(2, 8)}`;

/** Templat cepat untuk Humas */
export const TEMPLAT_PERTANYAAN = [
  { nama: 'Bawa laptop?', buat: () => ({ id: idBaru(), label: 'Apakah Anda membawa laptop?', tipe: 'ya-tidak', wajib: true }) },
  { nama: 'Tingkat pengalaman', buat: () => ({ id: idBaru(), label: 'Tingkat pengalaman', tipe: 'pilihan', wajib: true, opsi: ['Pemula', 'Menengah', 'Mahir'] }) },
  { nama: 'Unggah KTM', buat: () => ({ id: idBaru(), label: 'Unggah Kartu Tanda Mahasiswa (KTM)', tipe: 'berkas', wajib: true, terima: ['jpg', 'png', 'pdf'] }) },
  { nama: 'Unggah CV', buat: () => ({ id: idBaru(), label: 'Unggah CV', tipe: 'berkas', wajib: false, terima: ['pdf'], petunjuk: 'Format PDF, maksimal 5 MB' }) },
  { nama: 'Harapan', buat: () => ({ id: idBaru(), label: 'Apa yang Anda harapkan dari kegiatan ini?', tipe: 'paragraf', wajib: false }) },
];

export const pertanyaanBaru = () => ({ id: idBaru(), label: '', tipe: 'teks', wajib: false });

const kosong = v => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/**
 * Daftar galat per pertanyaan: { [id]: pesan }.
 * @param sudahAda Set id berkas yang sudah tersimpan (mode ubah jawaban)
 */
export function periksaJawaban(form, nilai, sudahAda = new Set()) {
  const galat = {};
  for (const q of form) {
    const v = nilai[q.id];
    if (q.tipe === 'berkas') {
      if (v instanceof File) {
        const boleh = (q.terima || ['pdf', 'jpg', 'png']).flatMap(t => JENIS_BERKAS.find(j => j.value === t)?.mime || []);
        if (!boleh.includes(v.type)) galat[q.id] = `Berkas harus ${(q.terima || []).map(t => t.toUpperCase()).join('/')}`;
        else if (v.size > MAKS_BERKAS) galat[q.id] = 'Ukuran berkas maksimal 5 MB';
      } else if (q.wajib && !sudahAda.has(q.id)) galat[q.id] = 'Wajib diunggah';
      continue;
    }
    if (q.wajib && (kosong(v) || (typeof v === 'string' && !v.trim()))) galat[q.id] = 'Wajib diisi';
    else if (q.tipe === 'angka' && !kosong(v) && !Number.isFinite(Number(v))) galat[q.id] = 'Harus berupa angka';
  }
  return galat;
}

/** Ubah nilai form (File → { dataUrl, nama }) menjadi payload API */
export async function siapkanJawaban(form, nilai) {
  const out = {};
  for (const q of form) {
    const v = nilai[q.id];
    if (kosong(v)) continue;
    if (q.tipe === 'berkas') {
      if (v instanceof File) out[q.id] = { dataUrl: await readFileAsDataUrl(v), nama: v.name };
      continue;
    }
    out[q.id] = v;
  }
  return out;
}

/** Nilai awal dari jawaban tersimpan (tampilJawaban backend) untuk mode ubah */
export function nilaiDariJawaban(form, jawaban = []) {
  const nilai = {};
  for (const q of form) {
    const j = jawaban.find(x => x.questionId === q.id);
    if (!j?.jawaban) continue;
    if (q.tipe === 'centang') nilai[q.id] = j.jawaban.split(', ').filter(o => q.opsi?.includes(o));
    else if (q.tipe === 'ya-tidak') nilai[q.id] = j.jawaban.toLowerCase();
    else nilai[q.id] = j.jawaban;
  }
  return nilai;
}

/** Galat validasi definisi form di sisi Humas (null bila valid) */
export function periksaDefinisi(form) {
  for (const [i, q] of form.entries()) {
    if (!q.label?.trim()) return `Pertanyaan ${i + 1} belum diisi.`;
    if (['pilihan', 'centang'].includes(q.tipe) && (q.opsi || []).map(o => o.trim()).filter(Boolean).length < 2) return `Pertanyaan "${q.label}" membutuhkan minimal 2 pilihan.`;
    if (q.tipe === 'berkas' && !(q.terima || []).length) return `Pilih minimal satu jenis berkas untuk "${q.label}".`;
  }
  return null;
}

/** Bersihkan definisi sebelum dikirim */
export const bersihkanDefinisi = form => form.map(q => {
  const item = { id: q.id, label: q.label.trim(), tipe: q.tipe, wajib: Boolean(q.wajib) };
  if (q.petunjuk?.trim()) item.petunjuk = q.petunjuk.trim();
  if (['pilihan', 'centang'].includes(q.tipe)) item.opsi = (q.opsi || []).map(o => o.trim()).filter(Boolean);
  if (q.tipe === 'berkas') item.terima = q.terima;
  return item;
});
