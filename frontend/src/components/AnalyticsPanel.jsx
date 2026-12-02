import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Hand } from 'lucide-react';
import './analytics-panel.css';

const HINT_KEY = 'wu_analytics_swipe_seen';
const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
const markHintSeen = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* abaikan */ } };

/**
 * Panel analitik (kartu putih) yang isinya bisa digeser:
 * tab berlabel, tombol kiri/kanan, geser jari/trackpad (scroll-snap), tarik mouse, & tombol panah keyboard.
 * slides: [{ key, label, title?, content }] · accent: warna aksen tema aktor.
 */
export default function AnalyticsPanel({ title = 'Analitik', subtitle, slides = [], accent = '#14532d' }) {
  const [idx, setIdx] = useState(0);
  const [showHint, setShowHint] = useState(() => !hintSeen());
  const viewport = useRef(null);
  const drag = useRef(null);
  const total = slides.length;

  const width = () => viewport.current?.clientWidth || 1;
  const go = i => viewport.current?.scrollTo({ left: Math.max(0, Math.min(total - 1, i)) * width(), behavior: 'smooth' });

  const onScroll = () => {
    const i = Math.round((viewport.current?.scrollLeft || 0) / width());
    if (i !== idx) {
      setIdx(i);
      if (showHint) { setShowHint(false); markHintSeen(); }
    }
  };
  const onPointerDown = e => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || e.target.closest('a, button, input')) return;
    drag.current = { x: e.clientX, left: viewport.current.scrollLeft };
    viewport.current.classList.add('is-dragging');
  };
  useEffect(() => {
    const move = e => { if (drag.current) viewport.current.scrollLeft = drag.current.left - (e.clientX - drag.current.x); };
    const up = e => {
      if (!drag.current) return;
      const dx = e.clientX - drag.current.x;
      const from = Math.round(drag.current.left / width());
      viewport.current.classList.remove('is-dragging');
      drag.current = null;
      go(Math.abs(dx) > Math.min(80, width() * 0.12) ? from + (dx < 0 ? 1 : -1) : from);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const onKeyDown = e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  };

  return (
    <section className="dash-card an-panel" style={{ '--acc': accent }} aria-roledescription="carousel" aria-label={title} onKeyDown={onKeyDown}>
      <header className="an-head">
        <div className="an-head-text">
          <h3>{slides[idx]?.title || title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="an-tabs" role="tablist" aria-label="Pilih analitik">
          {slides.map((s, i) => (
            <button key={s.key} type="button" role="tab" aria-selected={idx === i}
              className={`an-tab${idx === i ? ' is-active' : ''}`} onClick={() => go(i)}>{s.label}</button>
          ))}
        </div>
      </header>

      <div className="an-stage">
        <button type="button" className="an-arrow an-arrow--prev" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Analitik sebelumnya"><ChevronLeft size={18} /></button>
        <div className="an-viewport" ref={viewport} onScroll={onScroll} onPointerDown={onPointerDown} tabIndex={0} aria-label="Isi analitik, gunakan panah kiri/kanan untuk berpindah">
          {slides.map((s, i) => (
            <div key={s.key} className="an-slide" role="tabpanel" aria-label={s.label} aria-hidden={idx !== i} inert={idx !== i}>
              {s.content}
            </div>
          ))}
        </div>
        <button type="button" className="an-arrow an-arrow--next" onClick={() => go(idx + 1)} disabled={idx === total - 1} aria-label="Analitik berikutnya"><ChevronRight size={18} /></button>
      </div>

      <footer className="an-foot">
        <div className="an-dots" aria-hidden="true">
          {slides.map((s, i) => <span key={s.key} className={idx === i ? 'is-active' : ''} />)}
        </div>
        {showHint && total > 1 && (
          <button type="button" className="an-hint" onClick={() => go(idx + 1)}>
            <Hand size={13} aria-hidden="true" />Geser untuk melihat informasi lainnya<ChevronRight size={13} aria-hidden="true" />
          </button>
        )}
        <span className="an-count">{idx + 1}/{total}</span>
      </footer>
    </section>
  );
}
