import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ArrowRight, TrendingUp, TrendingDown, Minus, Hand } from 'lucide-react';
import './role-hero.css';
import CountUp from './CountUp';

const HINT_KEY = 'wu_hero_swipe_seen';
const hintSeen = () => { try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return false; } };
const markHintSeen = () => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* abaikan */ } };

/**
 * Kartu pembuka dashboard yang khas untuk tiap aktor.
 * theme: 'peserta' | 'humas' | 'sekretariat' | 'mitra' | 'rektor'.
 * slides (opsional): slide analisis tambahan yang bisa digeser — [{ key, label, title, content }].
 * fill: kartu mengisi tinggi wadah (dashboard satu layar tanpa scroll).
 */
export default function RoleHero({ theme, icon: Icon, badge, eyebrow, title, subtitle, stats = [], aside, children, slides = [], fill = false, compact = false }) {
  const main = (
    <div className="role-hero-grid">
      <div className="role-hero-main">
        <div className="role-hero-head">
          {badge || (Icon && <span className="role-hero-icon"><Icon size={22} /></span>)}
          {eyebrow && <span className="role-hero-eyebrow">{eyebrow}</span>}
        </div>
        <h2 className="role-hero-title">{title}</h2>
        {subtitle && <p className="role-hero-sub">{subtitle}</p>}
        {stats.length > 0 && (
          <dl className="role-hero-stats">
            {stats.map(s => (
              <div key={s.label}>
                <dt>{s.label}</dt>
                <dd><CountUp value={s.value} /></dd>
              </div>
            ))}
          </dl>
        )}
        {children && <div className="role-hero-body">{children}</div>}
      </div>
      {aside && <div className="role-hero-aside">{aside}</div>}
    </div>
  );

  if (!slides.length) {
    return (
      <section className={`role-hero role-hero--${theme}${compact ? ' is-compact' : ''}`} aria-label={eyebrow || title}>
        <div className="role-hero-motif" aria-hidden="true" />
        {main}
      </section>
    );
  }
  return <HeroCarousel theme={theme} label={eyebrow || title} main={main} slides={slides} icon={Icon} badge={badge} fill={fill} />;
}

function HeroCarousel({ theme, label, main, slides, icon: Icon, badge, fill }) {
  const [idx, setIdx] = useState(0);
  const [showHint, setShowHint] = useState(() => !hintSeen());
  const viewport = useRef(null);
  const drag = useRef(null);
  const total = slides.length + 1;
  const labels = ['Ringkasan', ...slides.map(s => s.label)];

  const width = () => viewport.current?.clientWidth || 1;
  const go = i => {
    const target = Math.max(0, Math.min(total - 1, i));
    viewport.current?.scrollTo({ left: target * width(), behavior: 'smooth' });
  };

  // Slide aktif mengikuti posisi gulir (jari, trackpad, tombol, atau keyboard)
  const onScroll = () => {
    const i = Math.round((viewport.current?.scrollLeft || 0) / width());
    if (i !== idx) {
      setIdx(i);
      if (i > 0 && showHint) { setShowHint(false); markHintSeen(); }
    }
  };

  // Tarik dengan mouse (sentuh & trackpad sudah ditangani native oleh scroll-snap)
  const onPointerDown = e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.target.closest('input, textarea, select, button, a')) return;
    drag.current = { x: e.clientX, left: viewport.current.scrollLeft, moved: false };
    viewport.current.classList.add('is-dragging');
  };
  useEffect(() => {
    const move = e => {
      if (!drag.current) return;
      const dx = e.clientX - drag.current.x;
      if (Math.abs(dx) > 4) drag.current.moved = true;
      viewport.current.scrollLeft = drag.current.left - dx;
    };
    const up = e => {
      if (!drag.current) return;
      const dx = e.clientX - drag.current.x;
      const from = Math.round(drag.current.left / width());
      viewport.current.classList.remove('is-dragging');
      drag.current = null;
      go(Math.abs(dx) > Math.min(90, width() * 0.12) ? from + (dx < 0 ? 1 : -1) : from);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onKeyDown = e => {
    if (e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  };

  return (
    <section className={`role-hero role-hero--${theme} is-carousel${fill ? ' is-fill' : ''}`} aria-roledescription="carousel" aria-label={label} onKeyDown={onKeyDown}>
      <div className="role-hero-motif" aria-hidden="true" />
      <div className="rh-viewport" ref={viewport} onScroll={onScroll} onPointerDown={onPointerDown} tabIndex={-1}>
        <div className="rh-slide" role="group" aria-roledescription="slide" aria-label={`1 dari ${total}: Ringkasan`} aria-hidden={idx !== 0} inert={idx !== 0}>
          {main}
        </div>
        {slides.map((s, i) => (
          <div className="rh-slide rh-slide--extra" key={s.key} role="group" aria-roledescription="slide"
            aria-label={`${i + 2} dari ${total}: ${s.label}`} aria-hidden={idx !== i + 1} inert={idx !== i + 1}>
            <div className="rh-slide-head">
              {badge || (Icon && <span className="role-hero-icon"><Icon size={20} /></span>)}
              <div>
                <span className="role-hero-eyebrow">{s.label}</span>
                {s.title && <h2 className="role-hero-title rh-slide-title">{s.title}</h2>}
              </div>
              <span className="rh-slide-count">{i + 2}/{total}</span>
            </div>
            <div className="rh-slide-body">{s.content}</div>
          </div>
        ))}
      </div>

      <button type="button" className="rh-arrow rh-arrow--prev" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Slide sebelumnya"><ChevronLeft size={20} /></button>
      <button type="button" className="rh-arrow rh-arrow--next" onClick={() => go(idx + 1)} disabled={idx === total - 1} aria-label="Slide berikutnya"><ChevronRight size={20} /></button>

      <div className="rh-nav">
        <div className="rh-dots" role="tablist" aria-label="Pilih slide">
          {labels.map((l, i) => (
            <button key={l} type="button" role="tab" aria-selected={idx === i} aria-label={l} title={l}
              className={`rh-dot${idx === i ? ' is-active' : ''}`} onClick={() => go(i)} />
          ))}
        </div>
        {showHint && idx === 0 && (
          <button type="button" className="rh-hint" onClick={() => go(1)}>
            <Hand size={14} aria-hidden="true" />Geser untuk melihat informasi lainnya<ChevronRight size={14} aria-hidden="true" />
          </button>
        )}
        {idx > 0 && <span className="rh-current" aria-live="polite">{labels[idx]}</span>}
      </div>
    </section>
  );
}

/* ═════════ Isi slide analisis (putih di atas latar tema; satu seri + label angka) ═════════ */

/** Batang horizontal: [{ label, value, display?, to? }] */
function useTumbuh() {
  const [ok, setOk] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setOk(true)); return () => cancelAnimationFrame(id); }, []);
  return ok;
}

export function HeroBars({ items, max, empty = 'Belum ada data.' }) {
  const tumbuh = useTumbuh();
  if (!items.length) return <p className="rh-empty">{empty}</p>;
  const top = max || Math.max(1, ...items.map(i => i.value));
  return (
    <ul className="rh-bars rh-bars--interaktif">
      {items.map(i => {
        const row = (
          <>
            <span className="rh-bars-label" title={i.label}>{i.label}</span>
            <span className="rh-bars-track"><i style={{ width: tumbuh ? `${Math.max(2, (i.value / top) * 100)}%` : 0 }} /></span>
            <span className="rh-bars-value">{i.display ?? i.value.toLocaleString('id-ID')}</span>
          </>
        );
        return <li key={i.label}>{i.to ? <Link to={i.to} className="rh-bars-row">{row}</Link> : <div className="rh-bars-row">{row}</div>}</li>;
      })}
    </ul>
  );
}

/** Kolom mini per periode: [{ label, value }] — kolom terakhir ditonjolkan */
export function HeroColumns({ items, unit = '', empty = 'Belum ada data.' }) {
  const tumbuh = useTumbuh();
  const [hover, setHover] = useState(null);
  if (!items.length) return <p className="rh-empty">{empty}</p>;
  const top = Math.max(1, ...items.map(i => i.value));
  const total = items.reduce((n, i) => n + i.value, 0);
  return (
    <div className={`rh-cols${hover !== null ? ' has-hover' : ''}`} role="list">
      {items.map((i, n) => {
        const prev = items[n - 1]?.value;
        const delta = prev ? Math.round(((i.value - prev) / prev) * 100) : null;
        return (
          <div key={i.label} className={`rh-col${n === items.length - 1 ? ' is-latest' : ''}${hover === n ? ' is-hover' : ''}`} role="listitem" tabIndex={0}
            aria-label={`${i.label}: ${i.value} ${unit}`}
            onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(n)} onBlur={() => setHover(null)}>
            <span className="rh-col-value">{i.value.toLocaleString('id-ID')}</span>
            <span className="rh-col-bar"><i style={{ height: tumbuh ? `${Math.max(3, (i.value / top) * 100)}%` : 0 }} /></span>
            <span className="rh-col-label">{i.label}</span>
            {hover === n && (
              <span className={`rh-col-tip${n >= items.length / 2 ? ' is-left' : ''}`} role="tooltip">
                <strong>{i.label}</strong>
                <span>{i.value.toLocaleString('id-ID')} {unit}</span>
                <small>{total ? Math.round((i.value / total) * 100) : 0}% dari total{delta !== null ? ` · ${delta > 0 ? '+' : ''}${delta}% vs bulan sebelumnya` : ''}</small>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Tren: KPI total + perubahan terhadap periode sebelumnya, lalu kolom mini */
export function HeroTrend({ items, unit = 'pendaftar', totalLabel = 'Total' }) {
  const total = items.reduce((n, i) => n + i.value, 0);
  const last = items.at(-1)?.value ?? 0;
  const prev = items.at(-2)?.value ?? 0;
  const delta = prev ? Math.round(((last - prev) / prev) * 100) : null;
  const Icon = delta === null || delta === 0 ? Minus : delta > 0 ? TrendingUp : TrendingDown;
  return (
    <div className="rh-trend">
      <div className="rh-trend-kpis">
        <div><span>{totalLabel}</span><strong><CountUp value={total} /></strong></div>
        <div><span>{items.at(-1)?.label || 'Periode terakhir'}</span><strong><CountUp value={last} /></strong></div>
        <div className="rh-trend-delta">
          <span>Dibanding periode sebelumnya</span>
          <strong>{delta === null ? (last > 0 ? 'Naik dari 0' : '—') : <><Icon size={18} aria-hidden="true" />{`${delta > 0 ? '+' : ''}${delta}%`}</>}</strong>
        </div>
      </div>
      <HeroColumns items={items} unit={unit} />
    </div>
  );
}

/** Lingkaran persentase */
export function HeroRing({ value, label, sub }) {
  const v = Math.max(0, Math.min(100, Math.round(value || 0)));
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="rh-ring">
      <svg viewBox="0 0 100 100" width="132" height="132" role="img" aria-label={`${label}: ${v}%`}>
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" className="rh-ring-track" />
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform="rotate(-90 50 50)" className="rh-ring-arc" />
        <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fontSize="22" fontWeight="800" className="rh-ring-value">{v}%</text>
      </svg>
      <div className="rh-ring-text"><strong>{label}</strong>{sub && <span>{sub}</span>}</div>
    </div>
  );
}

/** Alur tahapan berpanah: [{ label, value, hint? }] */
export function HeroStepper({ steps, to }) {
  return (
    <div className="rh-steps">
      <ol>
        {steps.map((s, i) => (
          <li key={s.label} className={s.value ? 'has-items' : ''}>
            <span className="rh-step-num">{i + 1}</span>
            <strong><CountUp value={s.value} /></strong>
            <span className="rh-step-label">{s.label}</span>
            {s.hint && <small>{s.hint}</small>}
            {i < steps.length - 1 && <ArrowRight size={18} className="rh-step-arrow" aria-hidden="true" />}
          </li>
        ))}
      </ol>
      {to && <Link to={to} className="rh-panel-cta rh-steps-cta">Lihat semua pengajuan <ArrowRight size={14} /></Link>}
    </div>
  );
}

/** Daftar tautan ringkas: [{ key, title, sub, to, chip?, date? }] */
export function HeroList({ items, empty = 'Tidak ada data.', max = 4 }) {
  if (!items.length) return <p className="rh-empty">{empty}</p>;
  return (
    <ul className="rh-list">
      {items.slice(0, max).map(i => (
        <li key={i.key}>
          <Link to={i.to} className="rh-list-item">
            {i.date && <span className="rh-list-date"><b>{i.date[0]}</b><small>{i.date[1]}</small></span>}
            <span className="rh-list-text"><strong>{i.title}</strong>{i.sub && <small>{i.sub}</small>}</span>
            {i.chip && <span className="rh-chip">{i.chip}</span>}
            <ChevronRight size={16} aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Daftar tugas berkolom: [{ key, title, total, unit, to, items: [{ key, title, sub, to, num? }], done }] */
export function HeroTasks({ tasks }) {
  return (
    <div className="rh-tasks" style={{ gridTemplateColumns: `repeat(${tasks.length}, minmax(0, 1fr))` }}>
      {tasks.map(t => (
        <section key={t.key} className="rh-task">
          <header>
            <strong>{t.title}</strong>
            <span className={`rh-task-count${t.total ? '' : ' is-zero'}`}>{t.total} {t.unit}</span>
          </header>
          {t.items.length ? (
            <ul>
              {t.items.slice(0, 3).map(it => (
                <li key={it.key}>
                  <Link to={it.to}>
                    <span><b>{it.title}</b>{it.sub && <small>{it.sub}</small>}</span>
                    {it.num !== undefined && <em>{it.num}</em>}
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="rh-task-done">✓ {t.done}</p>}
          {t.to && t.total > 0 && <Link to={t.to} className="rh-task-more">Buka semua <ArrowRight size={13} /></Link>}
        </section>
      ))}
    </div>
  );
}
