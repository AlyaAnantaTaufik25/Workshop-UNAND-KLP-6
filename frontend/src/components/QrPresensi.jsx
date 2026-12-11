import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Maximize2, X } from 'lucide-react';
import './qr.css';
import { presensiLink } from '../utils/presensiQr';
import { alamatWeb } from '../utils/alamatWeb';
import { attendanceApi } from '../api';


function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function useCountdown(expiresAt, now) {
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  // Format jam:menit:detik, mis. 02:57:38
  const totalDetik = Math.floor(left / 1000);
  const pad = n => String(n).padStart(2, '0');
  const label = `${pad(Math.floor(totalDetik / 3600))}:${pad(Math.floor((totalDetik % 3600) / 60))}:${pad(totalDetik % 60)}`;
  return { expired: left === 0, label };
}

/**
 * Kartu QR presensi untuk panitia: QR DINAMIS (kode berganti setiap 30 detik sehingga foto QR tidak bisa
 * dipakai ulang), kode cadangan, hitung mundur, layar penuh, unduh.
 * `workshopId` dipakai untuk mengambil kode terbaru dari server setiap kali kode berganti.
 */
export default function QrPresensi({ qr: qrAwal, workshopId, slug, title, onClose, onRenew, online = false }) {
  const [src, setSrc] = useState('');
  const [full, setFull] = useState(false);
  const [qr, setQr] = useState(qrAwal);
  const now = useNow();
  const { expired, label } = useCountdown(qr.expiresAt, now);
  const id = workshopId ?? qr.workshopId;

  // Sesi baru dari induk (mis. "Buat kode baru") → pakai kode tersebut
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setQr(qrAwal); }, [qrAwal.token, qrAwal.expiresAt]);

  // Ambil kode baru tepat saat kode lama berganti
  useEffect(() => {
    if (!qr.gantiPada || !id || expired) return undefined;
    let alive = true;
    const tunggu = Math.max(500, new Date(qr.gantiPada).getTime() - Date.now() + 300);
    const t = setTimeout(() => {
      attendanceApi.currentQr(id)
        .then(baru => { if (alive && baru) setQr(baru); })
        .catch(() => { if (alive) setQr(q => ({ ...q, gantiPada: new Date(Date.now() + 5000).toISOString() })); });
    }, tunggu);
    return () => { alive = false; clearTimeout(t); };
  }, [qr.gantiPada, id, expired]);
  const gantiDetik = qr.gantiPada ? Math.max(0, Math.ceil((new Date(qr.gantiPada).getTime() - now) / 1000)) : null;

  useEffect(() => {
    if (online) return undefined; // kegiatan online: cukup kode, tanpa gambar QR
    let alive = true;
    // Alamat publik (bukan localhost) agar QR bisa dibuka langsung dengan kamera HP
    alamatWeb().then(base => QRCode.toDataURL(presensiLink(slug, qr.token, base), { width: 640, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f3d24', light: '#ffffff' } }))
      .then(url => { if (alive) setSrc(url); });
    return () => { alive = false; };
  }, [slug, qr.token, online]);

  useEffect(() => {
    if (!full) return undefined;
    const onKey = e => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  const download = () => {
    const a = document.createElement('a');
    a.href = src;
    a.download = `qr-presensi-${slug}-${qr.token}.png`;
    a.click();
  };

  const body = (
    <>
      {!online && <div className={`qrp-image${expired ? ' is-expired' : ''}`}>
        {src ? <img src={src} alt={`QR presensi kode ${qr.token}`} /> : <span className="qrp-loading" />}
        {expired && <span className="qrp-expired-tag">Kedaluwarsa</span>}
      </div>}
      <div className="qrp-info">
        <span className="qrp-eyebrow">{online ? 'Kode presensi' : 'Kode cadangan'}</span>
        <strong className="qrp-code">{qr.token}</strong>
        <span className={`qrp-timer${expired ? ' is-expired' : ''}`}>
          {expired ? 'Sesi absensi sudah berakhir' : <>Sesi berlaku <b>{label}</b> lagi</>}
        </span>
        {!expired && gantiDetik !== null && (
          <span className="qrp-rotate" aria-live="polite">
            <span className="qrp-rotate-bar" style={{ width: `${Math.min(100, (gantiDetik / (qr.intervalDetik || 30)) * 100)}%` }} />
            <span className="qrp-rotate-label">{online ? 'Kode' : 'QR'} berganti dalam <b>{gantiDetik}s</b> · foto/tangkapan layar lama tidak berlaku</span>
          </span>
        )}
        <p className="qrp-hint">{online
          ? <>Bagikan layar kode ini (atau sebutkan kodenya) di ruang Zoom/Meet. Peserta mengetik kode di halaman <em>Workshop Saya</em> — tanpa perlu lokasi.</>
          : <>Peserta memindai QR dengan kamera ponsel atau tombol <em>Pindai QR</em> di halaman Workshop Saya, lalu menyertakan lokasi.</>}</p>
      </div>
    </>
  );

  return (
    <>
      <div className={`qrp-card${online ? ' is-online' : ''}`}>
        {body}
        <div className="qrp-actions">
          <button type="button" className="qrp-btn" onClick={() => setFull(true)} disabled={!online && !src}><Maximize2 size={15} />Layar penuh</button>
          {!online && <button type="button" className="qrp-btn" onClick={download} disabled={!src}><Download size={15} />Unduh PNG</button>}
          {expired && onRenew && <button type="button" className="qrp-btn qrp-btn--primary" onClick={onRenew}>Buat kode baru</button>}
          <button type="button" className="qrp-close" onClick={onClose} aria-label="Tutup kode"><X size={15} /></button>
        </div>
      </div>
      {full && (
        <div className={`qrp-full${online ? ' is-online' : ''}`} role="dialog" aria-modal="true" aria-label="QR presensi layar penuh" onClick={() => setFull(false)}>
          <div className="qrp-full-inner" onClick={e => e.stopPropagation()}>
            <p className="qrp-full-title">{title}</p>
            {body}
            <button type="button" className="qrp-btn" onClick={() => setFull(false)}><X size={15} />Tutup (Esc)</button>
          </div>
        </div>
      )}
    </>
  );
}
