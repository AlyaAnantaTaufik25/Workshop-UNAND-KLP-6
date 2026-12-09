import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { EVENT_TUR, LANGKAH_TUR } from './langkahTur';
import './tur.css';

const kunci = id => `serta-tur-v1-${id}`;

const LEBAR = 320;
const JARAK = 14;

/** Elemen pertama yang cocok & benar-benar terlihat di layar */
function cariTarget(selector) {
  if (!selector) return null;
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    if (r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight) return el;
  }
  return null;
}

/**
 * Tur pengenalan saat pertama kali masuk: menyorot menu satu per satu dengan penjelasan
 * sesuai peran. Tersimpan per akun di perangkat ini; bisa diulang lewat menu logo SERTA.
 */
export default function TurPengenalan() {
  const { user } = useAuth();
  const [langkah, setLangkah] = useState(-1);
  const [kotak, setKotak] = useState(null);
  const kartuRef = useRef(null);
  const [posKartu, setPosKartu] = useState(null);

  const daftar = user && LANGKAH_TUR[user.role] ? LANGKAH_TUR[user.role](user.nama) : [];
  const jumlah = daftar.length;
  const aktif = langkah >= 0 && langkah < jumlah ? daftar[langkah] : null;
  // Selector target sebagai string (stabil antar-render) untuk dependensi efek
  const target = aktif ? aktif.target || '' : null;
  const userId = user?.id;

  const selesai = () => {
    if (userId) localStorage.setItem(kunci(userId), new Date().toISOString());
    setLangkah(-1);
  };
  const lanjut = () => (langkah + 1 >= jumlah ? selesai() : setLangkah(langkah + 1));
  const kembali = () => setLangkah(Math.max(0, langkah - 1));

  // Mulai otomatis saat pertama masuk (setelah halaman selesai dimuat)
  useEffect(() => {
    if (!userId || !LANGKAH_TUR[user?.role] || localStorage.getItem(kunci(userId))) return undefined;
    const t = setTimeout(() => setLangkah(0), 1200);
    return () => clearTimeout(t);
  }, [userId, user?.role]);

  useEffect(() => {
    const mulai = () => setLangkah(0);
    window.addEventListener(EVENT_TUR, mulai);
    return () => window.removeEventListener(EVENT_TUR, mulai);
  }, []);

  // Ukur posisi elemen yang disorot (ikut berubah saat ukuran layar / scroll)
  useLayoutEffect(() => {
    if (target === null) return undefined;
    const ukur = () => {
      const el = cariTarget(target);
      if (!el) { setKotak(null); return; }
      const r = el.getBoundingClientRect();
      setKotak({ top: r.top - 6, left: r.left - 6, width: r.width + 12, height: r.height + 12 });
    };
    cariTarget(target)?.scrollIntoView?.({ block: 'nearest' });
    ukur();
    window.addEventListener('resize', ukur);
    window.addEventListener('scroll', ukur, true);
    return () => { window.removeEventListener('resize', ukur); window.removeEventListener('scroll', ukur, true); };
  }, [target, langkah]);

  // Letakkan kartu di samping sorotan (kanan → bawah → kiri), atau di tengah bila tanpa target
  useLayoutEffect(() => {
    if (target === null) return;
    const h = kartuRef.current?.offsetHeight || 200;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const lebar = Math.min(LEBAR, vw - 24);
    // oxlint-disable-next-line react/set-state-in-effect -- posisi diukur dari DOM setelah render
    if (!kotak) { setPosKartu({ left: (vw - lebar) / 2, top: Math.max(12, (vh - h) / 2), lebar, tengah: true }); return; }
    let left; let top;
    if (kotak.left + kotak.width + JARAK + lebar < vw - 12) { left = kotak.left + kotak.width + JARAK; top = kotak.top; }
    else if (kotak.top + kotak.height + JARAK + h < vh - 12) { left = kotak.left; top = kotak.top + kotak.height + JARAK; }
    else { left = kotak.left - lebar - JARAK; top = kotak.top; }
    left = Math.min(Math.max(12, left), vw - lebar - 12);
    top = Math.min(Math.max(12, top), vh - h - 12);
    setPosKartu({ left, top, lebar, tengah: false });
  }, [target, kotak, langkah]);

  // Keyboard: panah/Enter untuk pindah, Escape untuk melewati
  const kbRef = useRef(null);
  useLayoutEffect(() => {
    kbRef.current = e => {
      if (e.key === 'Escape') selesai();
      else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); lanjut(); }
      else if (e.key === 'ArrowLeft') kembali();
    };
  });
  useEffect(() => {
    if (target === null) return undefined;
    const kb = e => kbRef.current?.(e);
    window.addEventListener('keydown', kb);
    return () => window.removeEventListener('keydown', kb);
  }, [target]);

  if (!aktif) return null;
  const terakhir = langkah === daftar.length - 1;

  return createPortal(
    <div className="tur" role="dialog" aria-modal="true" aria-labelledby="tur-judul">
      {kotak
        ? <div className="tur-sorot" style={kotak} aria-hidden="true" />
        : <div className="tur-latar" aria-hidden="true" />}
      <div
        ref={kartuRef}
        className={`tur-kartu${posKartu?.tengah ? ' is-tengah' : ''}`}
        style={posKartu ? { left: posKartu.left, top: posKartu.top, width: posKartu.lebar } : { visibility: 'hidden' }}
        key={langkah}
      >
        <button type="button" className="tur-tutup" onClick={selesai} aria-label="Tutup tur"><X size={15} /></button>
        <p className="tur-langkah">Langkah {langkah + 1} dari {daftar.length}</p>
        <h3 id="tur-judul">{aktif.judul}</h3>
        <p className="tur-isi">{aktif.isi}</p>
        <div className="tur-titik" aria-hidden="true">
          {daftar.map((_, i) => <i key={i} className={i === langkah ? 'is-aktif' : i < langkah ? 'is-lewat' : ''} />)}
        </div>
        <div className="tur-aksi">
          {langkah === 0
            ? <button type="button" className="tur-lewati" onClick={selesai}>Lewati tur</button>
            : <button type="button" className="tur-kembali" onClick={kembali}><ArrowLeft size={14} />Kembali</button>}
          <button type="button" className="tur-lanjut" onClick={lanjut} autoFocus>
            {terakhir ? <><Check size={15} />Selesai</> : langkah === 0 ? <>Mulai<ArrowRight size={14} /></> : <>Lanjut<ArrowRight size={14} /></>}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
