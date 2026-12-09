import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquareText, Star, Users, Percent, Mic } from 'lucide-react';
import { reportsApi } from '../api';
import useApi from '../hooks/useApi';
import { usePagination } from './Pagination';
import { Stars } from './StarRating';
import './feedback.css';

const FILTER_RATING = [
  { key: 'semua', label: 'Semua', cocok: () => true },
  { key: 'positif', label: '4–5★', cocok: r => r >= 4 },
  { key: 'netral', label: '3★', cocok: r => r === 3 },
  { key: 'negatif', label: '1–2★', cocok: r => r <= 2 },
];

const tanggalSingkat = t => {
  if (!t) return '';
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Satu komentar: dipotong 2 baris, klik "selengkapnya" untuk membuka */
function Komentar({ c, detailPath }) {
  const [buka, setBuka] = useState(false);
  const panjang = c.komentar.length > 140;
  return (
    <li className="ev-komentar">
      <div className="ev-komentar-top">
        <strong>{c.peserta}</strong>
        <Stars value={c.rating} size={11} />
      </div>
      <p className={buka ? '' : 'is-clamp'}>“{c.komentar}”</p>
      <div className="ev-komentar-meta">
        {detailPath && c.kegiatanId ? <Link to={detailPath(c.kegiatanId)}>{c.kegiatan}</Link> : <span>{c.kegiatan}</span>}
        {c.tanggal && <time>{tanggalSingkat(c.tanggal)}</time>}
        {panjang && <button type="button" className="ev-link-btn" onClick={() => setBuka(v => !v)}>{buka ? 'Ringkas' : 'Selengkapnya'}</button>}
      </div>
    </li>
  );
}

/**
 * Laporan evaluasi otomatis dari ulasan peserta: ringkasan, rata-rata per kegiatan,
 * serta satu panel bertab (komentar · peringkat pemateri) dengan tinggi tetap,
 * sehingga halaman tidak memanjang walau ulasannya banyak.
 * detailPath(id) → tautan ke detail kegiatan sesuai portal.
 */
export default function EvaluationReport({ detailPath }) {
  const { data, loading, error } = useApi(() => reportsApi.evaluations(), []);
  const rows = useMemo(() => (data?.kegiatan || []).filter(k => k.jumlahUlasan > 0), [data]);
  const { pageItems, pager } = usePagination(rows, 5);
  const [tab, setTab] = useState('komentar');
  const [filter, setFilter] = useState('semua');

  const komentar = useMemo(() => data?.komentarTerbaru || [], [data]);
  const komentarTampil = useMemo(() => {
    const f = FILTER_RATING.find(x => x.key === filter) || FILTER_RATING[0];
    return komentar.filter(c => f.cocok(Number(c.rating)));
  }, [komentar, filter]);

  if (loading) return <div className="dash-card" style={{ padding: 20 }}>Memuat evaluasi…</div>;
  if (error) return <div className="dash-card" style={{ padding: 20 }}>{error.message}</div>;
  const s = data.ringkasan;
  const pemateri = data.pemateri || [];

  return (
    <section className="dash-card ev-wrap" aria-label="Evaluasi kegiatan">
      <header className="ev-head">
        <div>
          <h3>Evaluasi kegiatan</h3>
          <p className="ev-muted">Rekap otomatis dari ulasan peserta yang hadir (ulasan bersifat opsional).</p>
        </div>
      </header>

      <div className="ev-kpis">
        <div className="ev-kpi"><span>Rata-rata penilaian</span><strong><Star size={17} color="#d4a017" fill="#f2c33a" aria-hidden="true" />{s.rataRata != null ? s.rataRata.toLocaleString('id-ID') : '–'}<small>/ 5</small></strong></div>
        <div className="ev-kpi"><span>Total ulasan</span><strong><MessageSquareText size={17} color="#14532d" aria-hidden="true" />{s.totalUlasan.toLocaleString('id-ID')}</strong></div>
        <div className="ev-kpi"><span>Kegiatan dinilai</span><strong><Users size={17} color="#14532d" aria-hidden="true" />{s.kegiatanDinilai}</strong></div>
        <div className="ev-kpi" title="Ulasan dibanding peserta hadir pada kegiatan yang sudah dinilai">
          <span>Tingkat respons</span>
          <strong><Percent size={17} color="#14532d" aria-hidden="true" />{s.tingkatRespons}%{s.hadirDinilai ? <small>{s.totalUlasan}/{s.hadirDinilai} hadir</small> : null}</strong>
        </div>
      </div>

      <div className="ev-grid">
        <div className="table-container ev-table-wrap">
          <table className="data-table ev-table ui-cardable">
            <thead>
              <tr><th>Kegiatan</th><th>Penilaian</th><th>Pemateri</th><th style={{ textAlign: 'center' }}>Ulasan</th><th style={{ textAlign: 'center' }}>Puas</th></tr>
            </thead>
            <tbody>
              {!rows.length && <tr><td colSpan={5} className="ui-empty-cell ui-cell-span"><div className="ui-empty"><div className="ui-empty-text">Belum ada ulasan dari peserta.</div></div></td></tr>}
              {pageItems.map(k => (
                <tr key={k.id}>
                  <td className="ev-name" data-label="Kegiatan">
                    {detailPath ? <Link to={detailPath(k.id)} className="table-name-bold">{k.kegiatan}</Link> : <span className="table-name-bold">{k.kegiatan}</span>}
                    <div className="ev-muted">{k.jenis} · {k.penyelenggara}</div>
                  </td>
                  <td data-label="Penilaian"><span className="ev-nilai"><Stars value={k.rataRata} size={12} /><b>{k.rataRata?.toLocaleString('id-ID')}</b></span></td>
                  <td data-label="Pemateri" className="ev-pemateri-cell">
                    {k.rataRataPemateri != null
                      ? <><b>{k.rataRataPemateri.toLocaleString('id-ID')}★</b> <span className="ev-muted" title={k.pemateri}>{k.pemateri}</span></>
                      : <span className="ev-muted">–</span>}
                  </td>
                  <td data-label="Ulasan" style={{ textAlign: 'center' }}>{k.jumlahUlasan} <span className="ev-muted">/ {k.jumlahHadir}</span></td>
                  <td data-label="Puas (4–5★)" style={{ textAlign: 'center' }} title="Persentase ulasan bintang 4–5">{k.persenPuas != null ? `${k.persenPuas}%` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pager}
        </div>

        {/* Panel ulasan: satu kartu bertab dengan tinggi tetap (daftar bergulir di dalam) */}
        <div className="fb-card ev-panel">
          <div className="ev-tabs" role="tablist" aria-label="Rincian ulasan">
            <button type="button" role="tab" aria-selected={tab === 'komentar'} className={tab === 'komentar' ? 'is-aktif' : ''} onClick={() => setTab('komentar')}>
              <MessageSquareText size={14} />Komentar <span>{komentar.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'pemateri'} className={tab === 'pemateri' ? 'is-aktif' : ''} onClick={() => setTab('pemateri')}>
              <Mic size={14} />Pemateri <span>{pemateri.length}</span>
            </button>
          </div>

          {tab === 'komentar' ? (
            <>
              {komentar.length > 0 && (
                <div className="ev-filter" role="group" aria-label="Saring rating">
                  {FILTER_RATING.map(f => (
                    <button key={f.key} type="button" className={filter === f.key ? 'is-aktif' : ''} aria-pressed={filter === f.key} onClick={() => setFilter(f.key)}>
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
              {!komentar.length ? <p className="fb-empty">Belum ada komentar.</p>
                : !komentarTampil.length ? <p className="fb-empty">Tidak ada komentar dengan rating ini.</p>
                  : <ul className="ev-scroll">{komentarTampil.map((c, i) => <Komentar key={c.id || i} c={c} detailPath={detailPath} />)}</ul>}
            </>
          ) : (
            !pemateri.length ? <p className="fb-empty">Belum ada penilaian pemateri.</p> : (
              <ol className="ev-scroll ev-pemateri">
                {pemateri.map((p, i) => (
                  <li key={p.pemateri}>
                    <span className="ev-rank">{i + 1}</span>
                    <div className="ev-pemateri-teks">
                      <strong title={p.pemateri}>{p.pemateri}</strong>
                      <small>{p.kegiatan} kegiatan · {p.jumlahUlasan} ulasan</small>
                    </div>
                    <span className="ev-nilai"><Stars value={p.rataRata} size={11} /><b>{p.rataRata.toLocaleString('id-ID')}</b></span>
                  </li>
                ))}
              </ol>
            )
          )}
        </div>
      </div>
    </section>
  );
}
