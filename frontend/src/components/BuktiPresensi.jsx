import { useState } from 'react';
import { Check, ExternalLink, FileText, X } from 'lucide-react';
import FbModal from './FbModal';
import './bukti-presensi.css';

const isPdf = (url = '', name = '') => /\.pdf($|\?)/i.test(url) || /\.pdf$/i.test(name);

/**
 * Bukti presensi online yang diunggah peserta: thumbnail di tabel → klik untuk melihat
 * foto ukuran penuh di popup. Bila onTerima / onTolak diisi, verifikasi bisa langsung dari popup.
 */
export default function BuktiPresensi({ url, fileName = '', nama = '', waktu = '', label = 'Lihat bukti', onTerima, onTolak, busy = false }) {
  const [open, setOpen] = useState(false);
  const [gagal, setGagal] = useState(false);
  if (!url) return null;
  const pdf = isPdf(url, fileName);
  const tutup = () => setOpen(false);
  const aksi = fn => async () => { await fn(); tutup(); };

  return (
    <>
      <button type="button" className="bp-thumb" onClick={() => setOpen(true)} title={`${label}${nama ? ` — ${nama}` : ''}`} aria-label={`${label}${nama ? ` ${nama}` : ''}`}>
        {pdf || gagal
          ? <span className="bp-thumb-file"><FileText size={16} /></span>
          : <img src={url} alt="" loading="lazy" onError={() => setGagal(true)} />}
        <span className="bp-thumb-label">{label}</span>
      </button>

      {open && (
        <FbModal wide title={`Bukti kehadiran${nama ? ` — ${nama}` : ''}`} subtitle={[fileName, waktu].filter(Boolean).join(' · ') || undefined} onClose={tutup} busy={busy}
          footer={(
            <>
              <a className="bp-open" href={url} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Buka di tab baru</a>
              <span className="bp-foot-spacer" />
              {onTolak && <button type="button" className="bp-btn bp-btn--danger" disabled={busy} onClick={aksi(onTolak)}><X size={15} /> Tolak</button>}
              {onTerima && <button type="button" className="bp-btn" disabled={busy} onClick={aksi(onTerima)}><Check size={15} /> Terima</button>}
            </>
          )}>
          <div className="bp-view">
            {pdf
              ? <iframe src={url} title={`Bukti ${nama}`} />
              : gagal
                ? <p className="bp-error">Gambar tidak dapat dimuat. Coba buka di tab baru.</p>
                : <img src={url} alt={`Bukti kehadiran ${nama}`} onError={() => setGagal(true)} />}
          </div>
        </FbModal>
      )}
    </>
  );
}
