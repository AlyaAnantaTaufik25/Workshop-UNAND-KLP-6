import { useEffect, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import FbModal from './FbModal';

/**
 * Pratinjau PDF sertifikat yang DIBUAT SERVER (sama dengan sertifikat yang nanti terbit).
 * load: () => Promise<Blob>. PDF ditampilkan lewat URL blob (aman dari pembatasan iframe lintas origin).
 */
export default function PdfPreviewModal({ title = 'Pratinjau sertifikat', subtitle, load, onClose }) {
  const [url, setUrl] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let off = false; let made = null;
    load().then(blob => { if (off) return; made = URL.createObjectURL(blob); setUrl(made); })
      .catch(err => { if (!off) setError(err.message || 'Pratinjau gagal dibuat.'); });
    return () => { off = true; if (made) URL.revokeObjectURL(made); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <FbModal wide title={title} subtitle={subtitle || 'Dibuat dengan data contoh — tampilannya sama dengan sertifikat yang nanti diterbitkan.'} onClose={onClose}
      footer={url && <a className="fb-btn" href={url} download="pratinjau-sertifikat.pdf"><Download size={15} />Unduh pratinjau</a>}>
      {error ? <p className="fb-alert" role="alert">{error}</p>
        : !url ? <p className="fb-empty"><LoaderCircle size={16} className="fb-spin" /> Membuat pratinjau…</p>
          : <iframe title={title} src={`${url}#toolbar=0&navpanes=0&view=FitH`} style={{ width: '100%', height: 'min(62vh, 520px)', border: 0, borderRadius: 10, background: '#f1f5f3' }} />}
    </FbModal>
  );
}
