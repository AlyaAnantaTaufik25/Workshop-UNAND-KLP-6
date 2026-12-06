import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { BookOpenText, CircleHelp } from 'lucide-react';
import SertaLogo from './SertaLogo';
import { useAuth } from '../context/AuthContext';
import { systemApi } from '../api';
import './serta-menu.css';

const VERSI = '1.0';

/**
 * Logo + nama sistem di sidebar. Kursor diarahkan (atau diketuk di layar sentuh) →
 * kartu "Tentang SERTA" & pusat bantuan: tata cara pemakaian, FAQ, serta status koneksi server.
 */
export default function SertaMenu({ children }) {
  const { user } = useAuth();
  const ref = useRef(null);
  const panelRef = useRef(null);
  const timer = useRef(null);
  const [pos, setPos] = useState(null);
  const [server, setServer] = useState('cek'); // cek | ok | gagal

  const peran = user?.role || 'peserta';
  const buka = () => {
    clearTimeout(timer.current);
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const lebar = 300;
    const left = window.innerWidth - r.right > lebar + 20 ? r.right + 12 : Math.max(8, r.left);
    const top = window.innerWidth - r.right > lebar + 20 ? r.top : r.bottom + 8;
    setPos({ left, top });
  };
  const tutupNanti = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setPos(null), 180); };
  const masuk = () => { clearTimeout(timer.current); timer.current = setTimeout(buka, 250); };

  // Cek koneksi server setiap kali kartu dibuka
  useEffect(() => {
    if (!pos) return undefined;
    let aktif = true;
    // oxlint-disable-next-line react/set-state-in-effect -- status awal sebelum memeriksa server
    setServer('cek');
    systemApi.health().then(() => aktif && setServer('ok')).catch(() => aktif && setServer('gagal'));
    const luar = e => { if (!ref.current?.contains(e.target) && !panelRef.current?.contains(e.target)) setPos(null); };
    const esc = e => { if (e.key === 'Escape') setPos(null); };
    document.addEventListener('pointerdown', luar);
    document.addEventListener('keydown', esc);
    window.addEventListener('resize', luar);
    return () => { aktif = false; document.removeEventListener('pointerdown', luar); document.removeEventListener('keydown', esc); window.removeEventListener('resize', luar); };
  }, [pos]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <>
      <button
        type="button" ref={ref} className="sm-pemicu"
        aria-haspopup="dialog" aria-expanded={Boolean(pos)} aria-label="Tentang SERTA & bantuan"
        onMouseEnter={masuk} onMouseLeave={tutupNanti}
        onClick={() => (pos ? setPos(null) : buka())}
      >
        {children}
      </button>
      {pos && createPortal(
        <div ref={panelRef} className="sm" role="dialog" aria-label="Tentang SERTA" style={{ left: pos.left, top: pos.top }}
          onMouseEnter={() => clearTimeout(timer.current)} onMouseLeave={tutupNanti}>
          <div className="sm-head">
            <SertaLogo size={46} className="sm-logo" />
            <div>
              <strong>SERTA</strong>
              <span>Sistem E-Registrasi &amp; Tanda tangan Andalas</span>
            </div>
          </div>
          <p className="sm-tagline">“Ikut serta, hadir, tersertifikasi.”</p>
          <p className="sm-desc">Satu sistem untuk pendaftaran kegiatan, presensi QR &amp; lokasi, dan sertifikat elektronik bertanda tangan digital Universitas Andalas.</p>

          <p className="sm-label">Bantuan</p>
          <nav className="sm-menu">
            <Link to={`/panduan?peran=${peran}`} onClick={() => setPos(null)}><BookOpenText size={16} /><span>Tata cara pemakaian<small>Langkah demi langkah sesuai peran Anda</small></span></Link>
            <Link to={`/panduan?peran=${peran}#faq`} onClick={() => setPos(null)}><CircleHelp size={16} /><span>Pertanyaan umum<small>Jawaban untuk kendala yang sering terjadi</small></span></Link>
          </nav>

          <div className="sm-foot">
            <span className={`sm-status is-${server}`}><i />{server === 'ok' ? 'Server terhubung' : server === 'gagal' ? 'Server tidak terjangkau' : 'Memeriksa server…'}</span>
            <span>Versi {VERSI}</span>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
