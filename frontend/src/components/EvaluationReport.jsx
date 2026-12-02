import { Link } from 'react-router-dom';
import { MessageSquareText, Star, Users, Percent } from 'lucide-react';
import { reportsApi } from '../api';
import useApi from '../hooks/useApi';
import { usePagination } from './Pagination';
import { Stars } from './StarRating';
import './feedback.css';

/**
 * Laporan evaluasi otomatis dari ulasan peserta:
 * ringkasan, rata-rata per kegiatan, peringkat pemateri, dan komentar terbaru.
 * detailPath(id) → tautan ke detail kegiatan sesuai portal.
 */
export default function EvaluationReport({ detailPath }) {
  const { data, loading, error } = useApi(() => reportsApi.evaluations(), []);
  const rows = (data?.kegiatan || []).filter(k => k.jumlahUlasan > 0);
  const { pageItems, pager } = usePagination(rows, 8);
  if (loading) return <div className="dash-card" style={{ padding: 20 }}>Memuat evaluasi…</div>;
  if (error) return <div className="dash-card" style={{ padding: 20 }}>{error.message}</div>;
  const s = data.ringkasan;

  return (
    <section className="dash-card" style={{ padding: 20, display: 'grid', gap: 18 }} aria-label="Evaluasi kegiatan">
      <header>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Evaluasi kegiatan</h3>
        <p className="ev-muted" style={{ margin: '3px 0 0', fontSize: 13 }}>Rekap otomatis dari ulasan peserta yang hadir (ulasan bersifat opsional).</p>
      </header>

      <div className="ev-kpis">
        <div className="ev-kpi"><span>Rata-rata penilaian</span><strong><Star size={18} color="#d4a017" fill="#f2c33a" aria-hidden="true" />{s.rataRata != null ? s.rataRata.toLocaleString('id-ID') : '–'}</strong></div>
        <div className="ev-kpi"><span>Total ulasan</span><strong><MessageSquareText size={18} color="#14532d" aria-hidden="true" />{s.totalUlasan.toLocaleString('id-ID')}</strong></div>
        <div className="ev-kpi"><span>Kegiatan dinilai</span><strong><Users size={18} color="#14532d" aria-hidden="true" />{s.kegiatanDinilai}</strong></div>
        <div className="ev-kpi"><span>Tingkat respons</span><strong><Percent size={18} color="#14532d" aria-hidden="true" />{s.tingkatRespons}%</strong></div>
      </div>

      <div className="ev-grid">
        <div className="table-container">
          <table className="data-table ev-table ui-cardable">
            <thead>
              <tr><th>Kegiatan</th><th>Penilaian</th><th>Pemateri</th><th style={{ textAlign: 'center' }}>Ulasan</th><th style={{ textAlign: 'center' }}>Puas (4–5★)</th></tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={5} className="ui-empty-cell ui-cell-span"><div className="ui-empty"><div className="ui-empty-text">Belum ada ulasan dari peserta.</div></div></td></tr>}
              {pageItems.map(k => (
                <tr key={k.id}>
                  <td className="ev-name" data-label="Kegiatan">
                    {detailPath ? <Link to={detailPath(k.id)} className="table-name-bold">{k.kegiatan}</Link> : <span className="table-name-bold">{k.kegiatan}</span>}
                    <div className="ev-muted">{k.jenis} · {k.penyelenggara}</div>
                  </td>
                  <td data-label="Penilaian"><Stars value={k.rataRata} size={13} /> <b>{k.rataRata?.toLocaleString('id-ID')}</b></td>
                  <td data-label="Pemateri">{k.rataRataPemateri != null ? <><b>{k.rataRataPemateri.toLocaleString('id-ID')}★</b> <span className="ev-muted">{k.pemateri}</span></> : <span className="ev-muted">–</span>}</td>
                  <td data-label="Ulasan" style={{ textAlign: 'center' }}>{k.jumlahUlasan} <span className="ev-muted">/ {k.jumlahHadir}</span></td>
                  <td data-label="Puas (4–5★)" style={{ textAlign: 'center' }}>{k.persenPuas != null ? `${k.persenPuas}%` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pager}
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          <div className="fb-card">
            <header className="fb-card-head"><div><h3>Peringkat pemateri</h3><p>Rata-rata penilaian pemateri dari ulasan.</p></div></header>
            {!data.pemateri.length ? <p className="fb-empty">Belum ada penilaian pemateri.</p> : (
              <ul className="fb-list">
                {data.pemateri.slice(0, 6).map(p => (
                  <li key={p.pemateri} className="fb-item">
                    <div className="fb-item-top"><strong>{p.pemateri}</strong><span><Stars value={p.rataRata} size={12} /> <b>{p.rataRata.toLocaleString('id-ID')}</b></span></div>
                    <small>{p.kegiatan} kegiatan · {p.jumlahUlasan} ulasan</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="fb-card">
            <header className="fb-card-head"><div><h3>Komentar terbaru</h3><p>Saran & kesan peserta.</p></div></header>
            {!data.komentarTerbaru.length ? <p className="fb-empty">Belum ada komentar.</p> : (
              <ul className="fb-list">
                {data.komentarTerbaru.map((c, i) => (
                  <li key={i} className="fb-item">
                    <div className="fb-item-top"><strong>{c.peserta}</strong><Stars value={c.rating} size={12} /></div>
                    <p>“{c.komentar}”</p>
                    <small>{c.kegiatan}</small>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
