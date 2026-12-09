import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, FileSignature, Table2, BarChart3, ClipboardList } from 'lucide-react';
import './dashboard.css';
import CountUp from './CountUp';

/**
 * Komponen dashboard bersama untuk semua portal.
 * Warna seri (tervalidasi CVD & kontras): Pendaftar = biru, Hadir = hijau UNAND.
 */
// oxlint-disable-next-line react/only-export-components -- sengaja diekspor bersama komponen (API bersama modul ini)
export const SERIES = { pendaftar: '#2a78d6', hadir: '#1a7f45' };

/** Tanggal hari ini untuk sapaan dashboard, mis. "selasa, 24 november 2026" */
// eslint-disable-next-line react-refresh/only-export-components
export const todayLabel = () => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date());

/** Sapaan di atas dashboard */
export function DashHero({ title, subtitle, children }) {
  return (
    <div className="dash-hero">
      <div>
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="dash-hero-actions">{children}</div>}
    </div>
  );
}

/** Kartu antrean tugas: judul, jumlah, daftar singkat, dan tautan ke halaman kerjanya */
export function TaskCard({ icon: Icon = Clock3, title, total, unit = 'item', items = [], to, actionLabel = 'Buka', renderItem, emptyText = 'Tidak ada yang perlu ditindaklanjuti.', tone = 'default' }) {
  const done = !total;
  return (
    <section className={`dash-card dash-task${done ? ' is-done' : ''} dash-task--${tone}`}>
      <header className="dash-task-head">
        <span className="dash-task-icon">{done ? <CheckCircle2 size={18} /> : <Icon size={18} />}</span>
        <div className="dash-task-title">
          <h3>{title}</h3>
          <p>{done ? 'Semua beres' : `${total} ${unit} perlu ditindaklanjuti`}</p>
        </div>
        <strong className="dash-task-count" aria-hidden="true">{total || 0}</strong>
      </header>
      {done ? (
        <p className="dash-empty">{emptyText}</p>
      ) : (
        <ul className="dash-task-list">
          {items.map((item, i) => <li key={item.id ?? i}>{renderItem ? renderItem(item) : item.nama}</li>)}
        </ul>
      )}
      {to && !done && (
        <Link to={to} className="dash-task-link">{actionLabel} <ArrowRight size={14} /></Link>
      )}
    </section>
  );
}

/**
 * Panel "Perlu tindakan": semua antrean tugas dalam satu kartu.
 * Tugas yang beres cukup satu baris ringkas, sehingga tidak ada kotak kosong besar.
 *   tasks: [{ key, icon, tone, title, unit, total, items, renderItem, to, actionLabel, doneText }]
 */
export function TaskPanel({ title = 'Perlu tindakan', subtitle, tasks = [], maxItems = 3, columns = 1 }) {
  const pending = tasks.filter(t => t.total > 0);
  // optional: antrean yang hanya ditampilkan bila ada isinya (tidak masuk daftar "sudah beres")
  const done = tasks.filter(t => !t.total && !t.optional);
  const totalAll = pending.reduce((a, t) => a + t.total, 0);
  return (
    <section className="dash-card dash-taskpanel">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle || (totalAll ? `${totalAll} hal menunggu tindak lanjut Anda` : 'Semua tugas sudah beres')}</p>
        </div>
      </header>

      <div className={columns > 1 ? 'dash-tp-grid' : undefined}>
      {pending.map(t => {
        const Icon = t.icon || Clock3;
        return (
          <div key={t.key} className={`dash-tp-group dash-task--${t.tone || 'default'}`}>
            <div className="dash-tp-head">
              <span className="dash-task-icon"><Icon size={17} /></span>
              <div className="dash-task-title">
                <h4>{t.title}</h4>
                <p>{t.total} {t.unit || 'item'}</p>
              </div>
              {t.to && <Link to={t.to} className="dash-tp-action">{t.actionLabel || 'Buka'} <ArrowRight size={14} /></Link>}
            </div>
            <ul className="dash-task-list dash-tp-list">
              {t.items.slice(0, maxItems).map((item, i) => <li key={item.id ?? i}>{t.renderItem ? t.renderItem(item) : item.nama}</li>)}
              {t.total > Math.min(maxItems, t.items.length) && t.to && (
                <li className="dash-tp-more"><Link to={t.to}>+{t.total - Math.min(maxItems, t.items.length)} lainnya</Link></li>
              )}
            </ul>
          </div>
        );
      })}
      </div>

      {done.length > 0 && (
        <ul className="dash-tp-done">
          {done.map(t => (
            <li key={t.key}><CheckCircle2 size={15} /><span><strong>{t.title}</strong> — {t.doneText || 'tidak ada yang perlu ditindaklanjuti'}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Kartu angka utama */
export function StatTile({ label, value, hint, icon: Icon, to, tone }) {
  const body = (
    <>
      {Icon && <span className="dash-stat-icon"><Icon size={18} /></span>}
      <div>
        <p className="dash-stat-label">{label}</p>
        <p className="dash-stat-value"><CountUp value={value} /></p>
        {hint && <p className="dash-stat-hint">{hint}</p>}
      </div>
    </>
  );
  const cls = `dash-card dash-stat${tone ? ` tone-${tone}` : ''}`;
  return to ? <Link to={to} className={`${cls} is-link`}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Alur sertifikat: tiga tahap berurutan dengan ikon + label (bukan warna saja) */
export function PipelineCard({ pipeline, to, vertical = false }) {
  const steps = [
    { key: 'menungguMitra', label: 'Menunggu TTE Mitra', icon: FileSignature, tone: 'warning' },
    { key: 'menungguSekretariat', label: 'Di Sekretariat', icon: ClipboardList, tone: 'info' },
    { key: 'menungguRektor', label: 'Menunggu TTE Rektor', icon: Clock3, tone: 'serious' },
    { key: 'diterbitkan', label: 'Diterbitkan', icon: CheckCircle2, tone: 'good' },
  ];
  const total = steps.reduce((a, s) => a + (pipeline?.[s.key] || 0), 0);
  return (
    <section className="dash-card dash-pipeline">
      <header className="dash-card-head">
        <div>
          <h3>Alur penerbitan sertifikat</h3>
          <p>{total} pengajuan kegiatan</p>
        </div>
        {to && <Link to={to} className="dash-head-link">Lihat semua <ArrowRight size={14} /></Link>}
      </header>
      <ol className={`dash-pipeline-steps${vertical ? ' is-vertical' : ''}`}>
        {steps.map((s, i) => (
          <li key={s.key} className={`dash-pipe dash-pipe--${s.tone}`}>
            <span className="dash-pipe-icon"><s.icon size={16} /></span>
            <div>
              <strong>{pipeline?.[s.key] || 0}</strong>
              <span>{s.label}</span>
            </div>
            {i < steps.length - 1 && <ArrowRight size={16} className="dash-pipe-arrow" aria-hidden="true" />}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Pembulatan ke atas ke angka "bagus" untuk sumbu */
function niceMax(v) {
  if (v <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

/** true satu frame setelah tampil → batang "tumbuh" dari garis dasar (animasi masuk) */
// eslint-disable-next-line react-refresh/only-export-components
export function useGrow() {
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setGrown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  return grown;
}

const fmt = n => Number(n || 0).toLocaleString('id-ID');
const persen = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/** Legenda yang juga tombol: klik untuk menyembunyikan / menampilkan seri */
export function SeriesLegend({ series, hidden, onToggle }) {
  return (
    <ul className="dash-legend dash-legend--toggle" aria-label="Legenda (klik untuk menyembunyikan seri)">
      {series.map(s => (
        <li key={s.key}>
          <button type="button" aria-pressed={!hidden.includes(s.key)} className={hidden.includes(s.key) ? 'is-off' : ''}
            onClick={() => onToggle(s.key)} title={hidden.includes(s.key) ? `Tampilkan ${s.label}` : `Sembunyikan ${s.label}`}>
            <i style={{ background: s.color }} />{s.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

const TREND_SERIES = [
  { key: 'pendaftar', label: 'Pendaftar', color: SERIES.pendaftar },
  { key: 'hadir', label: 'Hadir', color: SERIES.hadir },
];

/**
 * Grafik kolom berkelompok: pendaftar vs hadir per bulan (satu sumbu, satuan orang).
 * Interaktif: sorot & tooltip per bulan, legenda untuk menyembunyikan seri, garis rata-rata,
 * dan (bila onSelect diisi) klik kolom untuk memfilter data per bulan.
 * data: [{ bulan: 'YYYY-MM', label, pendaftar, hadir, kegiatan }]
 */
export function TrendChart({ data = [], title = 'Tren pendaftar & kehadiran', subtitle = 'Per bulan pelaksanaan kegiatan', selected = '', onSelect }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const [hidden, setHidden] = useState([]);
  const grown = useGrow();
  const visible = TREND_SERIES.filter(s => !hidden.includes(s.key));
  const max = niceMax(Math.max(0, ...data.flatMap(d => visible.map(s => d[s.key]))));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(t => Math.round(max * t));
  const rata = data.length ? data.reduce((n, d) => n + d.pendaftar, 0) / data.length : 0;
  const H = 200;
  const toggle = key => setHidden(h => (h.includes(key) ? h.filter(k => k !== key) : h.length + 1 >= TREND_SERIES.length ? h : [...h, key]));
  const fokus = hover ?? (selected ? data.findIndex(d => d.bulan === selected) : -1);

  return (
    <section className="dash-card dash-chart">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <div className="dash-chart-tools">
          <SeriesLegend series={TREND_SERIES} hidden={hidden} onToggle={toggle} />
          <button type="button" className="dash-toggle" onClick={() => setAsTable(v => !v)} aria-pressed={asTable} title={asTable ? 'Tampilkan grafik' : 'Tampilkan tabel'} aria-label={asTable ? 'Tampilkan grafik' : 'Tampilkan tabel'}>
            {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
          </button>
        </div>
      </header>

      {data.length === 0 ? <p className="dash-empty">Belum ada data kegiatan.</p> : asTable ? (
        <table className="dash-table">
          <thead><tr><th>Bulan</th><th>Kegiatan</th><th>Pendaftar</th><th>Hadir</th><th>Kehadiran</th></tr></thead>
          <tbody>{data.map(d => (
            <tr key={d.bulan}><td>{d.label}</td><td>{d.kegiatan}</td><td>{fmt(d.pendaftar)}</td><td>{fmt(d.hadir)}</td><td>{persen(d.hadir, d.pendaftar)}%</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <>
          <div className="dash-cols" style={{ '--plot-h': `${H}px` }}>
            <div className="dash-yaxis" aria-hidden="true">
              {[...ticks].reverse().map(t => <span key={t}>{fmt(t)}</span>)}
            </div>
            <div className="dash-plot">
              {ticks.map(t => <div key={t} className="dash-grid" style={{ bottom: `${(t / max) * 100}%` }} />)}
              {!hidden.includes('pendaftar') && rata > 0 && (
                <div className="dash-avg" style={{ bottom: `${(rata / max) * 100}%` }} aria-hidden="true">
                  <span>Rata-rata {fmt(Math.round(rata))}</span>
                </div>
              )}
              <div className={`dash-groups${fokus >= 0 ? ' has-focus' : ''}`}>
                {data.map((d, i) => {
                  const pilih = selected === d.bulan;
                  const Tag = onSelect ? 'button' : 'div';
                  return (
                    <Tag
                      key={d.bulan}
                      type={onSelect ? 'button' : undefined}
                      className={`dash-group${hover === i ? ' is-hover' : ''}${pilih ? ' is-selected' : ''}${fokus === i ? ' is-focus' : ''}${onSelect ? ' is-clickable' : ''}`}
                      onMouseEnter={() => setHover(i)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                      onClick={onSelect ? () => onSelect(pilih ? '' : d.bulan) : undefined}
                      tabIndex={0}
                      aria-pressed={onSelect ? pilih : undefined}
                      aria-label={`${d.label}: ${d.pendaftar} pendaftar, ${d.hadir} hadir${onSelect ? (pilih ? '. Klik untuk menghapus filter bulan' : '. Klik untuk memfilter bulan ini') : ''}`}
                    >
                      <div className="dash-bars">
                        {visible.map(s => (
                          <span key={s.key} className="dash-bar" style={{ height: grown ? `${(d[s.key] / max) * 100}%` : 0, background: s.color }}>
                            {(hover === i || pilih) && <em className="dash-bar-value">{fmt(d[s.key])}</em>}
                          </span>
                        ))}
                      </div>
                      <span className="dash-xlabel">{d.label}</span>
                      {hover === i && (
                        <div className={`dash-tooltip dash-tooltip--side${i >= data.length / 2 ? ' is-left' : ''}`} role="tooltip">
                          <strong>{d.label}</strong>
                          <span><i style={{ background: SERIES.pendaftar }} />Pendaftar <b>{fmt(d.pendaftar)}</b></span>
                          <span><i style={{ background: SERIES.hadir }} />Hadir <b>{fmt(d.hadir)}</b></span>
                          <span className="dash-tooltip-meter" aria-hidden="true"><i style={{ width: `${persen(d.hadir, d.pendaftar)}%` }} /></span>
                          <span className="dash-tooltip-muted">{d.kegiatan} kegiatan · kehadiran {persen(d.hadir, d.pendaftar)}%</span>
                          {onSelect && <span className="dash-tooltip-hint">{pilih ? 'Klik untuk menghapus filter' : 'Klik untuk memfilter bulan ini'}</span>}
                        </div>
                      )}
                    </Tag>
                  );
                })}
              </div>
            </div>
          </div>
          {onSelect && <p className="dash-chart-hint">{selected ? <>Menampilkan <b>{data.find(d => d.bulan === selected)?.label || selected}</b> · <button type="button" className="dash-link-btn" onClick={() => onSelect('')}>Tampilkan semua bulan</button></> : 'Klik kolom bulan untuk memfilter tabel & ringkasan.'}</p>}
        </>
      )}
    </section>
  );
}

/**
 * Komposisi satu keseluruhan (tall segmented bar): tiap bagian satu blok, persentase tercetak
 * bila muat, legenda dengan angka di bawahnya, tooltip saat disorot.
 * parts: [{ key, label, value, color, ink? }]  ink = warna teks di atas blok
 */
const persenLabel = (a, b) => { const v = persen(a, b); return a > 0 && v === 0 ? '<1%' : `${v}%`; };

export function KomposisiBar({ parts = [], title, subtitle, unit = 'peserta' }) {
  const [hover, setHover] = useState(null);
  const grown = useGrow();
  const total = parts.reduce((n, p) => n + p.value, 0);
  const isi = parts.filter(p => p.value > 0);
  return (
    <section className="dash-card dash-chart kb">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle || `Dari ${fmt(total)} ${unit}`}</p>
        </div>
      </header>
      {total === 0 ? <p className="dash-empty">Belum ada data.</p> : (
        <>
          <div className="kb-bar" role="img" aria-label={parts.map(p => `${p.label} ${p.value} (${persen(p.value, total)}%)`).join(', ')}>
            {isi.map(p => {
              const pct = (p.value / total) * 100;
              return (
                <span key={p.key} className={`kb-seg${hover && hover !== p.key ? ' is-dim' : ''}`}
                  style={{ flexGrow: grown ? p.value : 0.0001, background: p.color, color: p.ink || '#fff' }}
                  onMouseEnter={() => setHover(p.key)} onMouseLeave={() => setHover(null)}>
                  {pct >= 9 && <b>{Math.round(pct)}%</b>}
                  {hover === p.key && (
                    <span className="dash-tooltip kb-tip" role="tooltip">
                      <strong>{p.label}</strong>
                      <span>{fmt(p.value)} {unit} <b>{persenLabel(p.value, total)}</b></span>
                    </span>
                  )}
                </span>
              );
            })}
          </div>
          <ul className="kb-legend">
            {parts.map(p => (
              <li key={p.key} className={hover && hover !== p.key ? 'is-dim' : ''} onMouseEnter={() => p.value && setHover(p.key)} onMouseLeave={() => setHover(null)}>
                <i style={{ background: p.color }} />
                <span>{p.label}</span>
                <b>{fmt(p.value)}</b>
                <small>{persenLabel(p.value, total)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Batang horizontal: persentase kehadiran per kegiatan (satu seri, tanpa legenda) */
export function RateBars({ data = [], title = 'Tingkat kehadiran per kegiatan', subtitle, limit = 8, linkTo }) {
  const [hover, setHover] = useState(null);
  const rows = data.slice(0, limit);
  return (
    <section className="dash-card dash-chart">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle || `Persentase peserta hadir dari total pendaftar · ${rows.length} kegiatan`}</p>
        </div>
      </header>
      {rows.length === 0 ? <p className="dash-empty">Belum ada kegiatan yang berjalan.</p> : (
        <ul className="dash-rates">
          {rows.map((r, i) => {
            const content = (
              <>
                <span className="dash-rate-name">{r.nama}</span>
                <span className="dash-rate-track">
                  <span className="dash-rate-fill" style={{ width: `${Math.max(r.persen, 1)}%`, background: SERIES.hadir }} />
                </span>
                <span className="dash-rate-value">{r.persen}%</span>
                {hover === i && (
                  <span className="dash-tooltip dash-tooltip--inline" role="tooltip">
                    <strong>{r.nama}</strong>
                    <span>{r.hadir} hadir dari {r.pendaftar} pendaftar</span>
                  </span>
                )}
              </>
            );
            return (
              <li key={r.id} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                {linkTo ? <Link to={linkTo(r)} className="dash-rate-row">{content}</Link> : <div className="dash-rate-row">{content}</div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Daftar singkat dengan judul & tautan */
export function ListCard({ title, subtitle, to, linkLabel = 'Lihat semua', children, empty }) {
  return (
    <section className="dash-card dash-listcard">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {to && <Link to={to} className="dash-head-link">{linkLabel} <ArrowRight size={14} /></Link>}
      </header>
      {empty ? <p className="dash-empty">{empty}</p> : <ul className="dash-list">{children}</ul>}
    </section>
  );
}

/** Badge status sertifikat (ikon + label) */
export function SertBadge({ status }) {
  const map = {
    'menunggu-mitra': ['dash-badge--warning', 'Menunggu Mitra'],
    'menunggu-ttd': ['dash-badge--warning', 'Menunggu TTE'],
    'menunggu-sekretariat': ['dash-badge--info', 'Di Sekretariat'],
    'ditolak-sekretariat': ['dash-badge--warning', 'Ditolak Sekretariat'],
    draf: ['', 'Belum Diajukan'],
    'menunggu-rektor': ['dash-badge--serious', 'Menunggu Rektor'],
    'siap-dikirim': ['dash-badge--info', 'Siap Dikirim'],
    diterbitkan: ['dash-badge--good', 'Terkirim'],
  };
  const [cls, label] = map[status] || ['', status];
  return <span className={`dash-badge ${cls}`}>{status === 'diterbitkan' ? <CheckCircle2 size={12} /> : <Clock3 size={12} />}{label}</span>;
}
