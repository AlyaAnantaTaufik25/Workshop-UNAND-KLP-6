import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Briefcase, Building2, IdCard, Mail } from 'lucide-react';
import AvatarFace from './Avatar';
import './ProfileHoverCard.css';

const LEBAR = 260;
const JARAK = 8;

/**
 * Kartu pratinjau profil saat kursor diarahkan ke tombol profil di topbar.
 */
export function ProfileHoverCard({ user, anchor, nama, roleLabel, inisial, onMasuk, onKeluar, onBuka }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight || 160;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchor.right - LEBAR;
    if (left < 8) left = 8;
    if (left + LEBAR > vw - 8) left = vw - LEBAR - 8;
    let top = anchor.bottom + JARAK;
    if (top + h > vh - 8) top = Math.max(8, anchor.top - h - JARAK);
    setPos({ left, top });
  }, [anchor, user]);

  const tampilNama = nama || user?.nama || 'Pengguna';
  const tampilRole = roleLabel || user?.roleLabel || user?.role || '';
  const jabatan = user?.jabatan && user.jabatan !== tampilRole ? user.jabatan : null;
  const email = user?.email || '';
  const nim = user?.nim || '';
  const instansi = user?.instansi && user.instansi !== tampilNama ? user.instansi : null;

  return createPortal(
    <div
      ref={ref}
      className={`phc${pos ? ' is-tampil' : ''}`}
      role="dialog"
      aria-label={`Profil ${tampilNama}`}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0 }}
      onMouseEnter={onMasuk}
      onMouseLeave={onKeluar}
    >
      <div className="phc-head">
        <span className="phc-avatar">
          <AvatarFace user={user} inisial={inisial} />
        </span>
        <div className="phc-id">
          <strong title={tampilNama}>{tampilNama}</strong>
          {tampilRole && <span className="phc-role">{tampilRole}</span>}
        </div>
      </div>

      {(nim || email || jabatan || instansi) && (
        <div className="phc-body">
          {nim && <p title={`NIM ${nim}`}><IdCard size={13} aria-hidden="true" />NIM {nim}</p>}
          {email && <p title={email}><Mail size={13} aria-hidden="true" />{email}</p>}
          {instansi && <p title={instansi}><Building2 size={13} aria-hidden="true" />{instansi}</p>}
          {jabatan && <p title={jabatan}><Briefcase size={13} aria-hidden="true" />{jabatan}</p>}
        </div>
      )}

      <button type="button" className="phc-foot" onClick={onBuka}>
        Lihat profil <ArrowRight size={14} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}

/**
 * Hook untuk menampilkan ProfileHoverCard saat kursor diarahkan ke tombol profil topbar.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function useProfileHover(info = {}) {
  const [anchor, setAnchor] = useState(null);
  const timer = useRef(null);
  const tombol = useRef(null);

  const onMouseEnter = (e) => {
    tombol.current = e.currentTarget;
    const rect = e.currentTarget.getBoundingClientRect();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAnchor(rect), 180);
  };

  const tutup = () => {
    clearTimeout(timer.current);
    setAnchor(null);
  };
  // Beri jeda saat kursor keluar, agar sempat berpindah dari tombol ke kartu tanpa kartu hilang
  const tutupNanti = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAnchor(null), 220);
  };
  const tahan = () => clearTimeout(timer.current);
  // Klik "Buka halaman profil" = klik tombol profil di topbar (tujuan sama)
  const buka = () => { tutup(); tombol.current?.click(); };

  useEffect(() => {
    if (!anchor) return undefined;
    const esc = (e) => { if (e.key === 'Escape') tutup(); };
    window.addEventListener('scroll', tutup, true);
    window.addEventListener('resize', tutup);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('scroll', tutup, true);
      window.removeEventListener('resize', tutup);
      window.removeEventListener('keydown', esc);
    };
  }, [anchor]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    hoverProps: { onMouseEnter, onMouseLeave: tutupNanti, onClickCapture: tutup },
    hoverCard: anchor ? <ProfileHoverCard {...info} anchor={anchor} onMasuk={tahan} onKeluar={tutupNanti} onBuka={buka} /> : null,
  };
}
