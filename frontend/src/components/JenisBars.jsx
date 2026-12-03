import { useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { SERIES, SeriesLegend, useGrow } from './Dashboard';
import './jenis-bars.css';

const JENIS_SERIES = [
  { key: 'pendaftar', label: 'Pendaftar', color: SERIES.pendaftar },
  { key: 'hadir', label: 'Hadir', color: SERIES.hadir },
];
const fmt = n => Number(n || 0).toLocaleString('id-ID');
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/**
 * Perbandingan per jenis kegiatan: batang horizontal berkelompok (Pendaftar vs Hadir),
 * satu sumbu (orang). Legenda (klik untuk menyembunyikan seri) + label nilai langsung, tooltip,
 * tampilan tabel, dan (bila onSelect diisi) klik baris untuk memfilter jenis tersebut.
 * data: [{ jenis, kegiatan, pendaftar, hadir }]
 */
export default function JenisBars({ data = [], title = 'Perbandingan per jenis kegiatan', subtitle = 'Pendaftar dan kehadiran tercatat', selected = '', onSelect }) {
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState(null);
  const [hidden, setHidden] = useState([]);
  const grown = useGrow();
  const visible = JENIS_SERIES.filter(s => !hidden.includes(s.key));
  const max = Math.max(1, ...data.flatMap(d => visible.map(s => d[s.key])));
  const toggle = key => setHidden(h => (h.includes(key) ? h.filter(k => k !== key) : h.length + 1 >= JENIS_SERIES.length ? h : [...h, key]));
  const fokus = hover ?? (selected || null);

  return (
    <section className="dash-card dash-chart jb">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <div className="dash-chart-tools">
          <SeriesLegend series={JENIS_SERIES} hidden={hidden} onToggle={toggle} />
          <button type="button" className="dash-toggle" onClick={() => setAsTable(v => !v)} aria-pressed={asTable}
            title={asTable ? 'Tampilkan grafik' : 'Tampilkan tabel'} aria-label={asTable ? 'Tampilkan grafik' : 'Tampilkan tabel'}>
            {asTable ? <BarChart3 size={15} /> : <Table2 size={15} />}
          </button>
        </div>
      </header>

      {data.length === 0 ? <p className="dash-empty">Belum ada data kegiatan.</p> : asTable ? (
        <table className="dash-table">
          <thead><tr><th>Jenis</th><th>Kegiatan</th><th>Pendaftar</th><th>Hadir</th><th>Kehadiran</th></tr></thead>
          <tbody>{data.map(d => (
            <tr key={d.jenis}><td>{d.jenis}</td><td>{d.kegiatan}</td><td>{fmt(d.pendaftar)}</td><td>{fmt(d.hadir)}</td><td>{pct(d.hadir, d.pendaftar)}%</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <>
          <ul className={`jb-rows${fokus ? ' has-focus' : ''}`} role="list">
            {data.map(d => {
              const pilih = selected === d.jenis;
              const Tag = onSelect ? 'button' : 'div';
              return (
                <li key={d.jenis}>
                  <Tag type={onSelect ? 'button' : undefined}
                    className={`jb-row${hover === d.jenis ? ' is-hover' : ''}${pilih ? ' is-selected' : ''}${fokus === d.jenis ? ' is-focus' : ''}${onSelect ? ' is-clickable' : ''}`}
                    onMouseEnter={() => setHover(d.jenis)} onMouseLeave={() => setHover(null)}
                    onFocus={() => setHover(d.jenis)} onBlur={() => setHover(null)} tabIndex={0}
                    onClick={onSelect ? () => onSelect(pilih ? '' : d.jenis) : undefined}
                    aria-pressed={onSelect ? pilih : undefined}
                    aria-label={`${d.jenis}: ${d.pendaftar} pendaftar, ${d.hadir} hadir (${pct(d.hadir, d.pendaftar)}%), ${d.kegiatan} kegiatan`}>
                    <div className="jb-label">
                      <strong>{d.jenis}</strong>
                      <span>{d.kegiatan} kegiatan · {pct(d.hadir, d.pendaftar)}% hadir</span>
                    </div>
                    <div className="jb-bars" aria-hidden="true">
                      {visible.map(s => (
                        <div key={s.key} className="jb-track">
                          <span className="jb-bar" style={{ width: grown ? `${(d[s.key] / max) * 100}%` : 0, background: s.color }} />
                          <em>{fmt(d[s.key])}</em>
                        </div>
                      ))}
                    </div>
                    {hover === d.jenis && (
                      <div className="dash-tooltip jb-tip" role="presentation">
                        <strong>{d.jenis}</strong>
                        <span><i style={{ background: SERIES.pendaftar }} />Pendaftar <b>{fmt(d.pendaftar)}</b></span>
                        <span><i style={{ background: SERIES.hadir }} />Hadir <b>{fmt(d.hadir)}</b></span>
                        <span className="dash-tooltip-meter" aria-hidden="true"><i style={{ width: `${pct(d.hadir, d.pendaftar)}%` }} /></span>
                        <span>Kehadiran <b>{pct(d.hadir, d.pendaftar)}%</b></span>
                        {onSelect && <span className="dash-tooltip-hint">{pilih ? 'Klik untuk menghapus filter' : 'Klik untuk memfilter jenis ini'}</span>}
                      </div>
                    )}
                  </Tag>
                </li>
              );
            })}
          </ul>
          {onSelect && <p className="dash-chart-hint">{selected ? <>Menampilkan jenis <b>{selected}</b> · <button type="button" className="dash-link-btn" onClick={() => onSelect('')}>Semua jenis</button></> : 'Klik baris jenis untuk memfilter laporan.'}</p>}
        </>
      )}
    </section>
  );
}
