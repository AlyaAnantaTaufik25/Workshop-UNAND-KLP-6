import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { certificatesApi } from '../api';

/**
 * Pratinjau PDF sebuah pengajuan sertifikat, dibuat SERVER dengan template, tata letak,
 * penomoran, tanda tangan & stempel yang sama dengan sertifikat yang nanti terbit.
 * Perubahan template / nomor yang belum disimpan ikut ditampilkan (dimuat ulang setelah jeda singkat).
 * refreshKey: ubah nilainya (mis. setelah tanda tangan) untuk memuat ulang pratinjau.
 */
export default function SubmissionPdfPreview({ submissionId, templateId, nomor, refreshKey, height = 'min(60vh, 520px)', fit = false }) {
  // fit: bingkai mengikuti rasio A4 lanskap & PDF diperkecil utuh (tanpa scroll di dalam bingkai)
  const ukuran = fit ? { aspectRatio: '297 / 214', height: 'auto' } : { height };
  const [url, setUrl] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const key = JSON.stringify([submissionId, templateId, nomor?.nomorMode, nomor?.nomorFormat, nomor?.nomorAwal, refreshKey]);

  useEffect(() => {
    let off = false; let made = null;
    setBusy(true); setError('');
    const t = setTimeout(() => {
      certificatesApi.submissionPreview(submissionId, {
        ...(templateId ? { templateId } : {}),
        nomorMode: nomor?.nomorMode, nomorFormat: nomor?.nomorFormat ?? '', nomorAwal: nomor?.nomorAwal,
      }).then(blob => {
        if (off) return;
        made = URL.createObjectURL(blob);
        setUrl(prev => { if (prev) URL.revokeObjectURL(prev); return made; });
      }).catch(err => { if (!off) setError(err.message || 'Pratinjau gagal dibuat.'); })
        .finally(() => { if (!off) setBusy(false); });
    }, 500);
    return () => { off = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  return (
    <div style={{ position: 'relative' }}>
      {error && <p className="fb-alert" role="alert" style={{ margin: 8 }}>{error}</p>}
      {url && <iframe title="Pratinjau sertifikat" src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=${fit ? 'Fit' : 'FitH'}`} style={{ width: '100%', ...ukuran, border: 0, borderRadius: 8, background: '#f1f5f3', display: 'block' }} />}
      {busy && (
        <span style={{ position: 'absolute', top: 10, right: 12, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999, background: 'rgba(255,255,255,.9)', fontSize: 12, color: '#3f4b45' }}>
          <LoaderCircle size={13} className="fb-spin" /> Memperbarui pratinjau…
        </span>
      )}
      {!url && !error && <div style={{ ...ukuran, display: 'grid', placeItems: 'center', color: '#55625b', fontSize: 13 }}>Membuat pratinjau…</div>}
    </div>
  );
}
