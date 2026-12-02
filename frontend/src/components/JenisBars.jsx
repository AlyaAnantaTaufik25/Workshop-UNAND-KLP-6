import { useState } from 'react';
import { BarChart3, Table2 } from 'lucide-react';
import { SERIES } from './Dashboard';
import './jenis-bars.css';

/**
 * Perbandingan per jenis kegiatan: batang horizontal berkelompok (Pendaftar vs Hadir),
 * satu sumbu (orang). Legenda + label nilai langsung (bukan warna saja), tooltip, dan tampilan tabel.
 * data: [{ jenis, kegiatan, pendaftar, hadir }]
 */
export default function JenisBars({ data = [], title = 'Perbandingan per jenis kegiatan', subtitle = 'Pendaftar dan kehadiran tercatat' }) {
  const [asTable, setAsTable] = useState(false);
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map(d => d.pendaftar));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

  return (
    <section className="dash-card dash-chart jb">
      <header className="dash-card-head">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <div className="dash-chart-tools">
          <ul className="dash-legend" aria-label="Legenda">
            <li><i style={{ background: SERIES.pendaftar }} />Pendaftar</li>
            <li><i style={{ background: SERIES.hadir }} />Hadir</li>
          </ul>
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
            <tr key={d.jenis}><td>{d.jenis}</td><td>{d.kegiatan}</td><td>{d.pendaftar}</td><td>{d.hadir}</td><td>{pct(d.hadir, d.pendaftar)}%</td></tr>
          ))}</tbody>
        </table>
      ) : (
        <ul className="jb-rows" role="list">
          {data.map(d => (
            <li key={d.jenis} className={`jb-row${hover === d.jenis ? ' is-hover' : ''}`}
              onMouseEnter={() => setHover(d.jenis)} onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(d.jenis)} onBlur={() => setHover(null)} tabIndex={0}
              aria-label={`${d.jenis}: ${d.pendaftar} pendaftar, ${d.hadir} hadir (${pct(d.hadir, d.pendaftar)}%), ${d.kegiatan} kegiatan`}>
              <div className="jb-label">
                <strong>{d.jenis}</strong>
                <span>{d.kegiatan} kegiatan · {pct(d.hadir, d.pendaftar)}% hadir</span>
              </div>
              <div className="jb-bars" aria-hidden="true">
                <div className="jb-track">
                  <span className="jb-bar" style={{ width: `${(d.pendaftar / max) * 100}%`, background: SERIES.pendaftar }} />
                  <em>{d.pendaftar.toLocaleString('id-ID')}</em>
                </div>
                <div className="jb-track">
                  <span className="jb-bar" style={{ width: `${(d.hadir / max) * 100}%`, background: SERIES.hadir }} />
                  <em>{d.hadir.toLocaleString('id-ID')}</em>
                </div>
              </div>
              {hover === d.jenis && (
                <div className="dash-tooltip jb-tip" role="presentation">
                  <strong>{d.jenis}</strong>
                  <span><i style={{ background: SERIES.pendaftar }} />Pendaftar <b>{d.pendaftar.toLocaleString('id-ID')}</b></span>
                  <span><i style={{ background: SERIES.hadir }} />Hadir <b>{d.hadir.toLocaleString('id-ID')}</b></span>
                  <span>Kehadiran <b>{pct(d.hadir, d.pendaftar)}%</b></span>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
