import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CalendarDays, CornerDownLeft, Search, UserRound } from 'lucide-react';
import { getWorkshopLocation } from './data';
import './hero-search.css';

const MAX = 6;
// Pencocokan tanpa memedulikan huruf besar/kecil & tanda aksen
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('id-ID');

/** Tebalkan bagian teks yang cocok dengan kata kunci */
function Sorot({ text, q }) {
  const t = String(text || '');
  const i = q ? norm(t).indexOf(q) : -1;
  if (i < 0) return t;
  return <>{t.slice(0, i)}<mark>{t.slice(i, i + q.length)}</mark>{t.slice(i + q.length)}</>;
}

/**
 * Kolom pencarian di hero Beranda peserta dengan saran otomatis:
 * saat mengetik, kegiatan yang cocok (judul, narasumber, tema, lokasi) tampil di bawah kolom.
 * Navigasi: ↑/↓ memilih, Enter membuka, Esc menutup.
 */
export default function HeroSearch({ workshops = [], registrations = [] }) {
  const navigate = useNavigate();
  const listId = useId();
  const form = useRef(null);
  const input = useRef(null);
  const [kata, setKata] = useState('');
  const [open, setOpen] = useState(false);
  const [aktif, setAktif] = useState(-1);
  const [pos, setPos] = useState(null);

  const q = norm(kata.trim());
  const statusOf = useMemo(() => Object.fromEntries(registrations.map(r => [r.workshopId, r.status])), [registrations]);

  const saran = useMemo(() => {
    if (!q) return [];
    return workshops
      .filter(w => !w.cancelled)
      .map(w => {
        const judul = norm(w.title);
        const skor = judul.startsWith(q) ? 0 : judul.includes(q) ? 1
          : norm(w.speaker).includes(q) ? 2
          : norm(w.theme).includes(q) ? 3
          : norm(getWorkshopLocation(w)).includes(q) ? 4 : -1;
        return { w, skor };
      })
      .filter(x => x.skor >= 0)
      // Yang paling cocok dulu, lalu kegiatan yang belum selesai, lalu tanggal terdekat
      .sort((a, b) => a.skor - b.skor || Number(!!a.w.completed) - Number(!!b.w.completed) || (a.w.isoDate || '').localeCompare(b.w.isoDate || ''))
      .slice(0, MAX)
      .map(x => x.w);
  }, [q, workshops]);

  // Baris terakhir selalu "cari semua"
  const total = saran.length + 1;
  const tampil = open && q.length > 0;

  const keHasil = () => {
    const t = kata.trim();
    setOpen(false);
    navigate(t ? `/peserta/cari-workshop?q=${encodeURIComponent(t)}` : '/peserta/cari-workshop');
  };
  const pilih = i => {
    if (i >= 0 && i < saran.length) { setOpen(false); navigate(`/peserta/workshop/${saran[i].id}`); }
    else keHasil();
  };

  // Posisi daftar saran mengikuti kolom (dirender di body agar tidak terpotong hero)
  const ukur = () => {
    const r = form.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 8, left: r.left, width: r.width });
  };
  useLayoutEffect(() => { if (tampil) ukur(); }, [tampil, kata]);
  useEffect(() => {
    if (!tampil) return undefined;
    const tutup = e => { if (!form.current?.contains(e.target) && !e.target.closest?.('.hs-pop')) setOpen(false); };
    window.addEventListener('resize', ukur);
    window.addEventListener('scroll', ukur, true);
    document.addEventListener('pointerdown', tutup);
    return () => {
      window.removeEventListener('resize', ukur);
      window.removeEventListener('scroll', ukur, true);
      document.removeEventListener('pointerdown', tutup);
    };
  }, [tampil]);

  const onKeyDown = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAktif(i => (i + 1) % total); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAktif(i => (i <= 0 ? total - 1 : i - 1)); }
    else if (e.key === 'Escape') { setOpen(false); setAktif(-1); }
  };
  const onSubmit = e => {
    e.preventDefault();
    if (tampil && aktif >= 0) pilih(aktif);
    else keHasil();
  };

  const optId = i => `${listId}-opt-${i}`;
  const label = s => ({ registered: 'Terdaftar', waiting: 'Waiting list', completed: 'Selesai' }[s]);

  return (
    <>
      <form ref={form} className="rh-search" role="search" onSubmit={onSubmit}>
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          type="search"
          value={kata}
          onChange={e => { setKata(e.target.value); setOpen(true); setAktif(-1); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Cari workshop, seminar, atau pelatihan…"
          aria-label="Cari kegiatan"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={tampil}
          aria-controls={listId}
          aria-activedescendant={tampil && aktif >= 0 ? optId(aktif) : undefined}
          autoComplete="off"
        />
        <button type="submit">Cari</button>
      </form>

      {tampil && pos && createPortal(
        <div className="hs-pop" style={{ top: pos.top, left: pos.left, width: pos.width }}>
          <ul id={listId} role="listbox" aria-label="Saran kegiatan">
            {saran.length === 0 && (
              <li className="hs-empty" role="presentation">Tidak ada kegiatan yang cocok dengan “{kata.trim()}”.</li>
            )}
            {saran.map((w, i) => (
              <li
                key={w.id}
                id={optId(i)}
                role="option"
                aria-selected={aktif === i}
                className={`hs-item${aktif === i ? ' is-active' : ''}${w.completed ? ' is-done' : ''}`}
                onMouseEnter={() => setAktif(i)}
                onMouseDown={e => e.preventDefault()}
                onClick={() => pilih(i)}
              >
                <span className="hs-date" aria-hidden="true">
                  <CalendarDays size={15} />
                </span>
                <span className="hs-text">
                  <strong><Sorot text={w.title} q={q} /></strong>
                  <small>
                    {w.date}{w.theme ? <> · <Sorot text={w.theme} q={q} /></> : null}
                    {w.speaker && norm(w.speaker).includes(q) && <> · <UserRound size={11} aria-hidden="true" /> <Sorot text={w.speaker} q={q} /></>}
                  </small>
                </span>
                {label(statusOf[w.id]) && <span className={`hs-badge hs-badge--${statusOf[w.id]}`}>{label(statusOf[w.id])}</span>}
                <ArrowRight className="hs-go" size={15} aria-hidden="true" />
              </li>
            ))}
            <li
              id={optId(saran.length)}
              role="option"
              aria-selected={aktif === saran.length}
              className={`hs-item hs-all${aktif === saran.length ? ' is-active' : ''}`}
              onMouseEnter={() => setAktif(saran.length)}
              onMouseDown={e => e.preventDefault()}
              onClick={keHasil}
            >
              <span className="hs-date" aria-hidden="true"><Search size={15} /></span>
              <span className="hs-text"><strong>Lihat semua hasil untuk “{kata.trim()}”</strong></span>
              <kbd aria-hidden="true"><CornerDownLeft size={12} /></kbd>
            </li>
          </ul>
          <p className="hs-foot" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> pilih · <kbd>Enter</kbd> buka · <kbd>Esc</kbd> tutup</p>
        </div>,
        document.body,
      )}
    </>
  );
}
