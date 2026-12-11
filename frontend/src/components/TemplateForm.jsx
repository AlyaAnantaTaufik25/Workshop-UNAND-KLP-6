import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CheckCircle2, Eye, FileText, LoaderCircle, Upload } from 'lucide-react';
import NomorSertifikatFields from './NomorSertifikatFields';
import Select from './Select';
import { certificatesApi, readFileAsDataUrl } from '../api';
import PdfPreviewModal from './PdfPreviewModal';
import { contohNomor, galatNomor } from '../utils/nomorSertifikat';

// Editor memuat pdf.js (cukup besar) — dimuat hanya saat diperlukan
const TemplateLayoutEditor = lazy(() => import('./TemplateLayoutEditor'));
import './template-form.css';

const MAX_MB = 5; // sama dengan batas server

/**
 * Form tambah / edit template sertifikat — dipakai SAMA PERSIS oleh Humas dan Mitra.
 * Halaman penuh: Informasi umum → Penomoran → Berkas desain (seret / klik), lalu Batal / Simpan.
 *
 * props:
 *  - initial: { id?, nama, nomorMode, nomorFormat, nomorAwal, berkasSaatIni? }
 *  - penerbit: nama instansi penerbit (hanya-baca)
 *  - aturNomor: false = penomoran tidak ditampilkan (Humas — nomor diisi Sekretariat Rektor)
 *  - onSubmit(body, { workshopId }) → Promise; onCancel()
 *    workshopId: kegiatan selesai yang dipilih langsung di form (hanya saat tambah) — opsional
 */
export default function TemplateForm({ initial = {}, penerbit, aturNomor = true, onSubmit, onCancel }) {
  const isEdit = Boolean(initial.id);
  const [form, setForm] = useState({
    nama: '', nomorMode: 'urut', nomorFormat: '', nomorAwal: 1, ...initial,
  });
  // Tambah template: pilih langsung kegiatan yang akan memakai template ini
  const [kegiatanList, setKegiatanList] = useState(null);
  const [workshopId, setWorkshopId] = useState('');
  useEffect(() => {
    if (isEdit) return undefined;
    let off = false;
    certificatesApi.kegiatanTemplate('baru')
      .then(d => {
        if (off) return;
        const list = (d || []).filter(w => w.bisa);
        setKegiatanList(list);
        if (list.length) {
          setWorkshopId(String(list[0].id));
          setForm(f => (f.nama.trim() ? f : { ...f, nama: `Template Sertifikat — ${list[0].nama}` }));
        }
      })
      .catch(() => { if (!off) setKegiatanList([]); });
    return () => { off = true; };
  }, [isEdit]);
  const kegiatanDipilih = (kegiatanList || []).find(w => String(w.id) === String(workshopId)) || null;
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [layout, setLayout] = useState(initial.tataLetak || null);
  const [savedUrl, setSavedUrl] = useState(null); // berkas template yang sudah tersimpan (mode edit)
  const [preview, setPreview] = useState(false);
  const input = useRef(null);

  // Mode edit: muat berkas yang sudah tersimpan agar tata letak bisa diatur tanpa mengunggah ulang
  useEffect(() => {
    if (!initial.id) return undefined;
    let off = false;
    certificatesApi.templateFile(initial.id, { isi: true }).then(r => { if (!off && (r?.isi || r?.url)) setSavedUrl(r.isi || r.url); }).catch(() => {});
    return () => { off = true; };
  }, [initial.id]);
  const source = file || savedUrl;
  const set = (k, v) => {
    setForm(f => ({ ...f, [k]: v }));
    setError('');
  };

  const pilih = f => {
    if (!f) return;
    if (!/\.(pdf|png|jpe?g)$/i.test(f.name) && !/^(application\/pdf|image\/(png|jpeg))$/.test(f.type)) return setError('Berkas template harus PDF, PNG, atau JPG.');
    if (f.size > MAX_MB * 1024 * 1024) return setError(`Ukuran berkas maksimal ${MAX_MB} MB.`);
    setFile(f);
    setError('');
  };

  const submit = async e => {
    e.preventDefault();
    if (!form.nama.trim()) return setError('Nama template wajib diisi.');
    if (!isEdit && !file) return setError('Pilih berkas desain sertifikat (PDF, PNG, atau JPG).');
    if (aturNomor && galatNomor(form)) return setError(galatNomor(form));
    setBusy(true);
    try {
      await onSubmit({
        nama: form.nama.trim(),
        ...(aturNomor ? { nomorMode: form.nomorMode, nomorFormat: form.nomorFormat, nomorAwal: form.nomorAwal } : {}),
        ...(layout ? { tataLetak: layout } : {}),
        ...(file ? { berkas: await readFileAsDataUrl(file), berkasNama: file.name } : {}),
      }, { workshopId: workshopId ? Number(workshopId) : null });
    } catch (err) {
      setError(err.message || 'Template belum tersimpan.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tf-page">
      <button type="button" className="tf-back" onClick={onCancel} disabled={busy}><ArrowLeft size={16} />Kembali ke Daftar Template</button>
      <header className="tf-head">
        <h2>{isEdit ? 'Edit Template Sertifikat' : 'Tambah Template Sertifikat'}</h2>
        <p>{isEdit ? 'Perbarui data, penomoran, atau ganti berkas desain template.' : 'Unggah desain sertifikat resmi (PDF), lalu pakai untuk kegiatan yang sudah selesai.'}</p>
      </header>

      <form className="tf-card" onSubmit={submit} noValidate>
        <section className="tf-section">
          <div className="tf-section-head"><span className="tf-step">1</span><div><h3>Informasi umum</h3><p>{isEdit ? 'Identitas template. Satu template hanya untuk satu kegiatan, dipasang lewat tombol "Pakai untuk kegiatan".' : 'Identitas template dan kegiatan yang akan memakainya. Satu template hanya untuk satu kegiatan.'}</p></div></div>
          <div className="tf-grid">
            <label className="tf-field">
              <span>Nama template <i>*</i></span>
              <input className="form-input" value={form.nama} maxLength={150} onChange={e => set('nama', e.target.value)} placeholder="Contoh: Template Sertifikat — Workshop Data Science 2026" disabled={busy} />
            </label>
            <label className="tf-field">
              <span>Instansi penerbit</span>
              <input className="form-input" value={penerbit} readOnly />
            </label>
            {!isEdit && (
              <label className="tf-field tf-field--full">
                <span>Untuk kegiatan</span>
                <Select
                  searchable
                  className="form-input"
                  value={workshopId}
                  disabled={busy || kegiatanList === null}
                  onChange={e => {
                    const id = e.target.value;
                    setWorkshopId(id);
                    const w = (kegiatanList || []).find(k => String(k.id) === id);
                    const lama = (kegiatanList || []).find(k => String(k.id) === String(workshopId));
                    // Nama template otomatis mengikuti kegiatan bila belum diisi / masih nama otomatis
                    if (w && (!form.nama.trim() || (lama && form.nama === `Template Sertifikat — ${lama.nama}`))) set('nama', `Template Sertifikat — ${w.nama}`);
                  }}
                >
                  {!kegiatanList?.length && <option value="">{kegiatanList === null ? 'Memuat kegiatan…' : 'Belum ada kegiatan yang bisa dipilih'}</option>}
                  {(kegiatanList || []).map(w => (
                    <option key={w.id} value={w.id}>{w.nama} · {w.tanggal}</option>
                  ))}
                </Select>
                <small className="tf-hint">
                  {kegiatanList && !kegiatanList.length
                    ? 'Belum ada kegiatan selesai yang sertifikatnya belum diproses. Template tetap bisa disimpan dan dipakai nanti.'
                    : kegiatanDipilih
                      ? (aturNomor
                        ? 'Setelah disimpan, template langsung dipasang pada sertifikat kegiatan ini.'
                        : kegiatanDipilih.bermitra
                          ? 'Setelah disimpan, template langsung dikirim ke mitra untuk ditandatangani pimpinannya.'
                          : 'Setelah disimpan, sertifikat kegiatan ini langsung diajukan ke Sekretariat Rektor.')
                      : 'Hanya kegiatan yang sudah selesai dan sertifikatnya belum diproses.'}
                </small>
              </label>
            )}
          </div>
        </section>

        {aturNomor ? (
          <section className="tf-section">
            <div className="tf-section-head"><span className="tf-step">2</span><div><h3>Penomoran sertifikat</h3><p>Nomor urut berbeda tiap peserta, atau satu nomor untuk semua.</p></div></div>
            <NomorSertifikatFields bare value={form} onChange={v => setForm(f => ({ ...f, ...v }))} disabled={busy} />
          </section>
        ) : (
          <section className="tf-section">
            <div className="tf-section-head"><span className="tf-step">2</span><div><h3>Penomoran sertifikat</h3><p>Nomor sertifikat diisi oleh Sekretariat Rektor saat memeriksa pengajuan, sehingga tidak dapat diubah di sini.</p></div></div>
          </section>
        )}

        <section className="tf-section">
          <div className="tf-section-head"><span className="tf-step">3</span><div><h3>Berkas desain {!isEdit && <i>*</i>}</h3><p>PDF atau gambar (PNG/JPG) beresolusi tinggi, orientasi lanskap (rasio A4), maksimal {MAX_MB} MB.</p></div></div>
          <label
            className={`tf-drop${drag ? ' is-drag' : ''}${file ? ' is-ready' : ''}`}
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); pilih(e.dataTransfer.files?.[0]); }}
          >
            <span className="tf-drop-icon">{file ? <CheckCircle2 size={24} /> : <Upload size={22} />}</span>
            <strong>{file ? file.name : 'Seret berkas desain ke sini, atau klik untuk memilih'}</strong>
            <small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · klik untuk mengganti` : `PDF, PNG, atau JPG · maksimal ${MAX_MB} MB`}</small>
            {isEdit && !file && initial.berkasSaatIni && <small className="tf-current"><FileText size={13} />Berkas saat ini: {initial.berkasSaatIni} — biarkan kosong untuk tetap memakainya</small>}
            <input ref={input} type="file" accept="application/pdf,.pdf,image/png,image/jpeg" hidden onChange={e => { pilih(e.target.files?.[0]); e.target.value = ''; }} disabled={busy} />
          </label>
        </section>

        <section className="tf-section">
          <div className="tf-section-head">
            <span className="tf-step">4</span>
            <div><h3>Tata letak isian</h3><p>Atur posisi isian dinamis (nama otomatis dari akun peserta, nomor, tanda tangan, dan QR). Pastikan area tersebut kosong pada berkas desain Anda.</p></div>
            {source && (
              <button type="button" className="tf-btn tf-btn--ghost tf-preview-btn" onClick={() => setPreview(true)} disabled={busy}>
                <Eye size={15} />Pratinjau PDF
              </button>
            )}
          </div>
          <Suspense fallback={<p className="tle-empty">Memuat editor…</p>}>
            <TemplateLayoutEditor
              source={source}
              value={layout}
              onChange={setLayout}
              disabled={busy}
              sample={{ nomor: contohNomor(form, 1), kegiatan: kegiatanDipilih?.nama || 'Nama Kegiatan' }}
            />
          </Suspense>
        </section>

        {error && <p className="tf-error" role="alert">{error}</p>}

        <footer className="tf-actions">
          <button type="button" className="tf-btn tf-btn--ghost" onClick={onCancel} disabled={busy}>Batal</button>
          <button type="submit" className="tf-btn" disabled={busy}>
            {busy ? <LoaderCircle size={16} className="tf-spin" /> : isEdit ? <Check size={16} /> : <Upload size={16} />}
            {isEdit ? 'Simpan Perubahan' : 'Simpan Template'}
          </button>
        </footer>
      </form>

      {preview && (
        <PdfPreviewModal
          onClose={() => setPreview(false)}
          load={async () => certificatesApi.templatePreviewDraft({
            ...(file ? { berkas: await readFileAsDataUrl(file) } : { templateId: initial.id }),
            tataLetak: layout, kegiatan: kegiatanDipilih?.nama || 'Nama Kegiatan',
            nomorMode: form.nomorMode, nomorFormat: form.nomorFormat, nomorAwal: form.nomorAwal,
          })}
        />
      )}
    </div>
  );
}
