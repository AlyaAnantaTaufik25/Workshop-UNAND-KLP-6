/**
 * Form pendaftaran kustom per kegiatan: validasi definisi pertanyaan (Humas/Mitra)
 * dan validasi jawaban peserta.
 */
const crypto = require('crypto');
const storage = require('../services/storage.service');
const { badRequest, unprocessable } = require('./http.util');

const TIPE = ['teks', 'paragraf', 'pilihan', 'centang', 'ya-tidak', 'angka', 'berkas'];
const TIPE_BERKAS = { pdf: ['application/pdf'], jpg: ['image/jpeg', 'image/jpg'], png: ['image/png'] };
const MAKS_PERTANYAAN = 20;
const MAKS_BERKAS = 5 * 1024 * 1024;

const parseForm = (raw) => {
  try { const v = typeof raw === 'string' ? JSON.parse(raw) : raw; return Array.isArray(v) ? v : []; } catch { return []; }
};

/** Normalisasi definisi form dari body Humas/Mitra → string JSON atau null */
function normalisasiForm(input) {
  if (input === null || input === '' || (Array.isArray(input) && !input.length)) return null;
  if (!Array.isArray(input)) throw badRequest('Format form pendaftaran tidak valid');
  if (input.length > MAKS_PERTANYAAN) throw badRequest(`Maksimal ${MAKS_PERTANYAAN} pertanyaan tambahan`);
  const ids = new Set();
  const out = input.map((q, i) => {
    const label = String(q?.label || '').trim().slice(0, 200);
    if (!label) throw badRequest(`Pertanyaan ${i + 1} belum diisi`);
    const tipe = TIPE.includes(q.tipe) ? q.tipe : null;
    if (!tipe) throw badRequest(`Jenis jawaban pertanyaan "${label}" tidak dikenal`);
    let id = String(q.id || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (!id || ids.has(id)) id = `q${crypto.randomBytes(4).toString('hex')}`;
    ids.add(id);
    const item = { id, label, tipe, wajib: Boolean(q.wajib) };
    const petunjuk = String(q.petunjuk || '').trim().slice(0, 200);
    if (petunjuk) item.petunjuk = petunjuk;
    if (['pilihan', 'centang'].includes(tipe)) {
      const opsi = [...new Set((Array.isArray(q.opsi) ? q.opsi : String(q.opsi || '').split('\n')).map((o) => String(o).trim().slice(0, 100)).filter(Boolean))];
      if (opsi.length < 2) throw badRequest(`Pertanyaan "${label}" membutuhkan minimal 2 pilihan`);
      item.opsi = opsi.slice(0, 20);
    }
    if (tipe === 'berkas') {
      const terima = (Array.isArray(q.terima) ? q.terima : ['pdf', 'jpg', 'png']).filter((t) => TIPE_BERKAS[t]);
      item.terima = terima.length ? [...new Set(terima)] : ['pdf', 'jpg', 'png'];
    }
    return item;
  });
  return JSON.stringify(out);
}

const kosong = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/**
 * Validasi jawaban terhadap form. jawaban = { [questionId]: nilai }
 *   centang → array string; berkas → { dataUrl, nama } (atau dibiarkan bila sudah ada & tidak diganti)
 * @param sudahAda Set questionId yang sudah punya berkas tersimpan (untuk ubah jawaban)
 * @returns [{ q, nilai, berkas? }] — berkas = { parsed, nama }
 */
function validasiJawaban(form, jawaban = {}, { sudahAda = new Set(), wajibDiisi = true } = {}) {
  const hasil = [];
  const src = jawaban && typeof jawaban === 'object' ? jawaban : {};
  for (const q of form) {
    const v = src[q.id];
    if (q.tipe === 'berkas') {
      if (kosong(v) || !v?.dataUrl) {
        if (q.wajib && wajibDiisi && !sudahAda.has(q.id)) throw unprocessable(`"${q.label}" wajib diunggah`);
        continue;
      }
      const parsed = storage.parseDataUrl(v.dataUrl);
      const boleh = q.terima.flatMap((t) => TIPE_BERKAS[t]);
      if (!parsed || !boleh.includes(parsed.mime)) throw badRequest(`"${q.label}": berkas harus ${q.terima.map((t) => t.toUpperCase()).join('/')}`);
      if (parsed.buffer.length > MAKS_BERKAS) throw badRequest(`"${q.label}": ukuran berkas maksimal 5 MB`);
      hasil.push({ q, nilai: null, berkas: { dataUrl: v.dataUrl, nama: String(v.nama || 'berkas').slice(0, 200) } });
      continue;
    }
    if (kosong(v)) {
      if (q.wajib && wajibDiisi) throw unprocessable(`"${q.label}" wajib diisi`);
      continue;
    }
    let nilai;
    if (q.tipe === 'centang') {
      const arr = (Array.isArray(v) ? v : [v]).map(String);
      if (arr.some((x) => !q.opsi.includes(x))) throw badRequest(`"${q.label}": pilihan tidak valid`);
      nilai = JSON.stringify([...new Set(arr)]);
    } else if (q.tipe === 'pilihan') {
      if (!q.opsi.includes(String(v))) throw badRequest(`"${q.label}": pilihan tidak valid`);
      nilai = String(v);
    } else if (q.tipe === 'ya-tidak') {
      const s = String(v).toLowerCase();
      if (!['ya', 'tidak', 'true', 'false'].includes(s)) throw badRequest(`"${q.label}": jawab Ya atau Tidak`);
      nilai = ['ya', 'true'].includes(s) ? 'Ya' : 'Tidak';
    } else if (q.tipe === 'angka') {
      const n = Number(v);
      if (!Number.isFinite(n)) throw badRequest(`"${q.label}" harus berupa angka`);
      nilai = String(n);
    } else {
      nilai = String(v).trim().slice(0, q.tipe === 'paragraf' ? 2000 : 300);
      if (!nilai && q.wajib && wajibDiisi) throw unprocessable(`"${q.label}" wajib diisi`);
    }
    hasil.push({ q, nilai });
  }
  return hasil;
}

/** Pertanyaan wajib yang belum dijawab (untuk penanda "lengkapi formulir") */
function wajibBelumDijawab(form, answers) {
  const terjawab = new Set(answers.filter((a) => a.jawaban || a.file_path).map((a) => a.question_id));
  return form.filter((q) => q.wajib && !terjawab.has(q.id)).map((q) => q.id);
}

/** Jawaban diurutkan mengikuti urutan pertanyaan di form (pertanyaan yang sudah dihapus di akhir) */
function urutkanJawaban(answers, form) {
  const idx = (a) => { const i = form.findIndex((q) => q.id === a.question_id); return i < 0 ? 999 : i; };
  return [...answers].sort((a, b) => idx(a) - idx(b));
}

/** Tampilan jawaban (untuk Humas/Mitra & peserta) */
function tampilJawaban(a, form = []) {
  const q = form.find((x) => x.id === a.question_id);
  let nilai = a.jawaban;
  if (q?.tipe === 'centang' || (nilai && nilai.startsWith('['))) { try { nilai = JSON.parse(nilai).join(', '); } catch { /* teks biasa */ } }
  return {
    questionId: a.question_id, label: q?.label || a.label, tipe: q?.tipe || (a.file_path ? 'berkas' : 'teks'),
    jawaban: nilai || null, berkas: a.file_path ? { nama: a.file_name || 'berkas' } : null,
  };
}

module.exports = { urutkanJawaban, normalisasiForm, validasiJawaban, wajibBelumDijawab, tampilJawaban, parseForm, TIPE, MAKS_PERTANYAAN };
