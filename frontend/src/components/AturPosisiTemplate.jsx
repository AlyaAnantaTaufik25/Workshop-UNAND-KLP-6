import { Suspense, lazy, useEffect, useState } from 'react';
import { Check, Eye, LoaderCircle, Move, X } from 'lucide-react';
import { certificatesApi } from '../api';
import { toast } from './Dialog';
import PdfPreviewModal from './PdfPreviewModal';
import { contohNomor } from '../utils/nomorSertifikat';
import './template-form.css';

const TemplateLayoutEditor = lazy(() => import('./TemplateLayoutEditor'));

/**
 * Atur ulang posisi isian (nama, nomor, TTD, QR, kode) pada template yang sudah dipakai
 * pengajuan sertifikat. Desain & penomoran tidak berubah; terkunci setelah sertifikat terbit.
 */
export default function AturPosisiTemplate({ template, onClose, onSaved }) {
  const [layout, setLayout] = useState(template.tataLetak || null);
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    let off = false;
    certificatesApi.templateFile(template.id, { isi: true })
      .then(r => { if (!off) { if (r?.isi || r?.url) setUrl(r.isi || r.url); else setError('Berkas desain template tidak ditemukan.'); } })
      .catch(err => { if (!off) setError(err.message || 'Berkas desain tidak dapat dimuat.'); });
    return () => { off = true; };
  }, [template.id]);

  useEffect(() => {
    const esc = e => { if (e.key === 'Escape' && !busy && !preview) onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [busy, preview, onClose]);

  const simpan = async () => {
    if (!layout) { onClose(); return; }
    setBusy(true); setError('');
    try {
      await certificatesApi.updateTemplateLayout(template.id, layout);
      toast('Posisi isian template disimpan.', { tone: 'success' });
      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan posisi isian.');
    } finally {
      setBusy(false);
    }
  };

  const kegiatan = template.kegiatanTerkait || 'Nama Kegiatan';

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal-box tf-posisi-modal" role="dialog" aria-modal="true" aria-labelledby="tf-posisi-judul" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-header-crumb">TEMPLATE SERTIFIKAT</p>
            <h2 className="modal-header-title" id="tf-posisi-judul"><Move size={17} aria-hidden="true" /> Atur posisi isian</h2>
            <p className="tf-posisi-sub">{template.nama}{template.kegiatanTerkait ? ` · ${template.kegiatanTerkait}` : ''}</p>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </div>
        <div className="modal-body tf-posisi-body">
          <p className="tf-posisi-info">
            Template ini sudah dipakai pengajuan sertifikat. Anda tetap bisa menggeser posisi nama, nomor, tanda tangan,
            QR, dan kode keaslian sampai sertifikat diterbitkan ke peserta — desain dan penomoran tidak berubah.
          </p>
          <Suspense fallback={<p className="tle-empty">Memuat editor…</p>}>
            {url
              ? <TemplateLayoutEditor source={url} value={layout} onChange={setLayout} disabled={busy}
                  sample={{ nomor: contohNomor(template, 1), kegiatan }} />
              : !error && <p className="tle-empty">Memuat berkas desain…</p>}
          </Suspense>
          {error && <p className="tf-error" role="alert">{error}</p>}
        </div>
        <div className="modal-footer tf-posisi-footer">
          <button type="button" className="tf-btn tf-btn--ghost" onClick={() => setPreview(true)} disabled={busy || !url}>
            <Eye size={15} />Pratinjau PDF
          </button>
          <span className="tf-posisi-spacer" />
          <button type="button" className="tf-btn tf-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
          <button type="button" className="tf-btn" onClick={simpan} disabled={busy || !url}>
            {busy ? <LoaderCircle size={16} className="tf-spin" /> : <Check size={16} />}Simpan Posisi
          </button>
        </div>
      </div>
      {preview && (
        <PdfPreviewModal
          onClose={() => setPreview(false)}
          load={() => certificatesApi.templatePreviewDraft({
            templateId: template.id, tataLetak: layout, kegiatan,
            nomorMode: template.nomorMode, nomorFormat: template.nomorFormat, nomorAwal: template.nomorAwal,
          })}
        />
      )}
    </div>
  );
}
