import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Briefcase, Mail, ShieldCheck } from 'lucide-react';
import AvatarFace from './Avatar';
import './ProfileHoverCard.css';

const LEBAR = 276;
const JARAK = 8;

/**
 * Kartu pratinjau profil saat kursor diarahkan ke tombol profil di topbar.
 */
export function ProfileHoverCard({ user, anchor, nama, roleLabel, inisial }) {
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

  return createPortal(
    <div
      ref={ref}
      className={`phc${pos ? ' is-tampil' : ''}`}
      role="tooltip"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? 0 }}
    >
      <div className="phc-head">
        <span className="phc-avatar">
          <AvatarFace user={user} inisial={inisial} />
        </span>
        <div className="phc-id">
          <strong>{tampilNama}</strong>
          {tampilRole && (
            <span className="phc-role">
              <ShieldCheck size={11} aria-hidden="true" />
              {tampilRole}
            </span>
          )}
        </div>
      </div>

      {(email || jabatan) && (
        <div className="phc-body">
          {email && (
            <div className="phc-row">
              <Mail size={13} aria-hidden="true" />
              <span>{email}</span>
            </div>
          )}
          {jabatan && (
            <div className="phc-row">
              <Briefcase size={13} aria-hidden="true" />
              <span>{jabatan}</span>
            </div>
          )}
        </div>
      )}

      <div className="phc-foot">
        <span>Buka halaman profil</span>
        <ArrowRight size={13} aria-hidden="true" />
      </div>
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

  const onMouseEnter = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAnchor(rect), 180);
  };

  const tutup = () => {
    clearTimeout(timer.current);
    setAnchor(null);
  };

  useEffect(() => {
    if (!anchor) return undefined;
    window.addEventListener('scroll', tutup, true);
    window.addEventListener('resize', tutup);
    return () => {
      window.removeEventListener('scroll', tutup, true);
      window.removeEventListener('resize', tutup);
    };
  }, [anchor]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return {
    hoverProps: { onMouseEnter, onMouseLeave: tutup, onClickCapture: tutup },
    hoverCard: anchor ? <ProfileHoverCard {...info} anchor={anchor} /> : null,
  };
}
