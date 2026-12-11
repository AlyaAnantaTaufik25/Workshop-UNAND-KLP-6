import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import NotifSoundToggle from './NotifSoundToggle';
import './notifikasi-menu.css';

/**
 * Lonceng + panel notifikasi yang SERAGAM untuk semua peran (Humas, Mitra, Sekretariat, Rektor, Peserta).
 * items/markRead dari useNotifications(); unread = jumlah untuk lencana lonceng.
 * "Lihat Detail" menandai dibaca lalu membuka halaman item tersebut.
 */
export default function NotifikasiMenu({ items = [], unread = 0, markRead, batas = 30, className = '' }) {
  const [buka, setBuka] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  // Tutup saat pindah halaman, klik di luar, atau tekan Escape
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) { setLastPath(pathname); if (buka) setBuka(false); }
  useEffect(() => {
    if (!buka) return undefined;
    const luar = e => { if (!ref.current?.contains(e.target)) setBuka(false); };
    const esc = e => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('pointerdown', luar);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', luar); document.removeEventListener('keydown', esc); };
  }, [buka]);

  const belum = items.filter(n => n.belumDibaca).length;
  const lihat = n => {
    setBuka(false);
    if (n.belumDibaca) markRead?.(n.id);
    if (n.link) navigate(n.link);
  };

  return (
    <div className={`nmu ${className}`.trim()} ref={ref}>
      <button
        type="button"
        className="nmu-bell layout-notif-bell"
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
        title="Notifikasi"
        aria-expanded={buka}
        onClick={() => setBuka(o => !o)}
      >
        <Bell size={18} />
        {unread > 0 && <span className="nmu-badge layout-notif-badge" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {buka && (
        <div className="nmu-panel layout-notif-dropdown" role="dialog" aria-label="Notifikasi">
          <div className="nmu-head">
            <span className="nmu-title">Notifikasi{belum > 0 && <em>{belum} baru</em>}</span>
            <NotifSoundToggle />
            <button type="button" className="nmu-close" onClick={() => setBuka(false)} aria-label="Tutup"><X size={15} /></button>
          </div>
          {belum > 1 && markRead && (
            <button type="button" className="nmu-readall" onClick={() => markRead()}>Tandai semua dibaca</button>
          )}
          <div className="nmu-body">
            {items.length === 0 && <p className="nmu-empty">Belum ada notifikasi.</p>}
            {items.slice(0, batas).map(n => (
              <div key={n.id} className={`nmu-item${n.belumDibaca ? ' is-unread' : ''}${n.link ? ' is-link' : ''}`}
                onClick={n.link ? () => lihat(n) : undefined}>
                <div className="nmu-icon"><Bell size={15} /></div>
                <div className="nmu-content">
                  <p className="nmu-item-title">{n.judul}</p>
                  {n.deskripsi && <p className="nmu-desc">{n.deskripsi}</p>}
                  <p className="nmu-time">{n.waktu}</p>
                  {n.link && <button type="button" className="nmu-link" onClick={e => { e.stopPropagation(); lihat(n); }}>Lihat Detail</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
