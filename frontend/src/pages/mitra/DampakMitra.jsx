import { useState } from 'react';
import { Star, Users, UserCheck, Award, Table2, BarChart3 } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import { SERIES } from '../../components/Dashboard';
import { ErrorNotice } from '../../components/RequireRole';
import './DampakMitra.css';

const fmt = n => new Intl.NumberFormat('id-ID').format(n ?? 0);
const tgl = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');

/** Kartu angka utama (hero number) */
function Kpi({ icon: Icon, label, value, sub }) {
  return (
    <div className="dm-kpi">
      <span className="dm-kpi-icon" aria-hidden="true"><Icon size={18} /></span>
      <div>
        <p className="dm-kpi-label">{label}</p>
        <p className="dm-kpi-value">{value}</p>
        {sub && <p className="dm-kpi-sub">{sub}</p>}
      </div>
    </div>
  );
}

/** Tooltip mengikuti baris yang di-hover / difokus */
function useTip() {
  const [tip, setTip] = useState(null);
  const bind = (key, content) => ({
    tabIndex: 0,
    onMouseEnter: () => setTip({ key, content }),
    onFocus: () => setTip({ key, content }),
    onMouseLeave: () => setTip(t => (t?.key === key ? null : t)),
    onBlur: () => setTip(t => (t?.key === key ? null : t)),
  });
  return { tip, bind };
}

/** Grafik batang horizontal satu seri (sebaran) */
// Satu warna netral untuk semua grafik sebaran (bukan warna seri pendaftar/hadir)
const WARNA_SEBARAN = '#52705f';

function BarSebaran({ data, total, warna = WARNA_SEBARAN, labelKey = 'label', emptyText }) {
  const { tip, bind } = useTip();
  const maks = Math.max(1, ...data.map(d => d.jumlah));
  if (!data.length || !data.some(d => d.jumlah)) return <p className="dm-kosong">{emptyText}</p>;
  return (
    <ul className="dm-hbars">
      {data.map(d => {
        const label = d[labelKey];
        const persen = total ? Math.round((d.jumlah / total) * 100) : 0;
        return (
          <li key={label} className="dm-hrow" {...bind(label, `${label}: ${fmt(d.jumlah)} (${persen}%)`)} aria-label={`${label}: ${d.jumlah}, ${persen} persen`}>
            <span className="dm-hlabel" title={String(label)}>{label}</span>
            <span className="dm-htrack">
              <span className="dm-hbar" style={{ width: `${(d.jumlah / maks) * 100}%`, background: warna }} />
            </span>
            <span className="dm-hval">{fmt(d.jumlah)} <small>{persen}%</small></span>
            {tip?.key === label && <span className="dm-tip" role="tooltip">{tip.content}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Pendaftar vs hadir per kegiatan (dua seri, legend + label langsung di ujung) */
function KehadiranPerKegiatan({ kegiatan }) {
  const { tip, bind } = useTip();
  const [tabel, setTabel] = useState(false);
  const maks = Math.max(1, ...kegiatan.map(k => k.pendaftar));
  return (
    <>
      <div className="dm-chart-top">
        <ul className="dm-legend" aria-label="Keterangan">
          <li><i style={{ background: SERIES.pendaftar }} />Pendaftar</li>
          <li><i style={{ background: SERIES.hadir }} />Hadir</li>
        </ul>
        <button type="button" className="dm-toggle" onClick={() => setTabel(v => !v)} aria-pressed={tabel}>
          {tabel ? <><BarChart3 size={14} /> Grafik</> : <><Table2 size={14} /> Tabel</>}
        </button>
      </div>
      {!kegiatan.length ? <p className="dm-kosong">Belum ada kegiatan dengan pendaftar.</p> : tabel ? (
        <div className="dm-tabel-wrap">
          <table className="dm-tabel">
            <thead><tr><th>Kegiatan</th><th>Tanggal</th><th>Pendaftar</th><th>Hadir</th><th>Kehadiran</th><th>Rating</th></tr></thead>
            <tbody>
              {kegiatan.map(k => (
                <tr key={k.id}><td>{k.nama}</td><td>{tgl(k.tanggal)}</td><td>{fmt(k.pendaftar)}</td><td>{fmt(k.hadir)}</td><td>{k.persenHadir ?? '-'}%</td><td>{k.rating ?? '-'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="dm-pair-list">
          {kegiatan.map(k => (
            <li key={k.id} className="dm-pair" {...bind(k.id, null)} aria-label={`${k.nama}: ${k.hadir} hadir dari ${k.pendaftar} pendaftar (${k.persenHadir}%)`}>
              <span className="dm-pair-label"><b title={k.nama}>{k.nama}</b><small>{tgl(k.tanggal)}</small></span>
              <span className="dm-pair-bars">
                <span className="dm-hbar dm-hbar--thin" style={{ width: `${(k.pendaftar / maks) * 100}%`, background: SERIES.pendaftar }} />
                <span className="dm-hbar dm-hbar--thin" style={{ width: `${(k.hadir / maks) * 100}%`, background: SERIES.hadir }} />
              </span>
              <span className="dm-pair-val"><b>{k.persenHadir}%</b><small>{fmt(k.hadir)}/{fmt(k.pendaftar)}</small></span>
              {tip?.key === k.id && (
                <span className="dm-tip" role="tooltip">
                  <b>{k.nama}</b>
                  <span><i style={{ background: SERIES.pendaftar }} />Pendaftar <b>{fmt(k.pendaftar)}</b></span>
                  <span><i style={{ background: SERIES.hadir }} />Hadir <b>{fmt(k.hadir)}</b> ({k.persenHadir}%)</span>
                  {k.rating != null && <span><Star size={11} /> Rating <b>{k.rating}</b> dari {k.ulasan} ulasan</span>}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/**
 * Dashboard dampak kerja sama untuk Mitra: rating rata-rata, kehadiran dibanding pendaftar,
 * sebaran nilai ulasan, dan sebaran asal peserta.
 */
export default function DampakMitra() {
  const { data, loading, error, reload } = useApi(() => reportsApi.dampak(), []);
  if (error) return <ErrorNotice error={error} onRetry={reload} />;
  if (loading && !data) return <section className="dm-card dm-skeleton" aria-busy="true">Memuat dashboard dampak…</section>;
  if (!data) return null;
  const r = data.ringkasan;
  const totalRating = data.distribusiRating.reduce((n, d) => n + d.jumlah, 0);
  const totalUnit = data.asalPeserta.unit.reduce((n, d) => n + d.jumlah, 0);

  return (
    <section className="dm" aria-labelledby="dm-judul">
      <div className="dm-head">
        <h3 id="dm-judul">Dampak Kerja Sama</h3>
        <p>{fmt(r.kegiatan)} kegiatan · {fmt(r.kegiatanSelesai)} selesai</p>
      </div>

      <div className="dm-kpis">
        <Kpi icon={Star} label="Rating rata-rata" value={r.rataRating != null ? <>{String(r.rataRating).replace('.', ',')}<small> / 5</small></> : '—'}
          sub={r.totalUlasan ? `dari ${fmt(r.totalUlasan)} ulasan peserta` : 'Belum ada ulasan'} />
        <Kpi icon={UserCheck} label="Peserta hadir" value={fmt(r.hadir)}
          sub={`dari ${fmt(r.pendaftar)} pendaftar`} />
        <Kpi icon={Users} label="Peserta unik" value={fmt(r.pesertaUnik)} sub="orang berbeda yang mendaftar" />
        <Kpi icon={Award} label="Sertifikat terbit" value={fmt(r.sertifikat)} sub="untuk peserta yang memenuhi syarat" />
      </div>

      <div className="dm-grid">
        <article className="dm-card dm-card--lebar">
          <h4>Kehadiran dibanding pendaftar</h4>
          <p className="dm-sub">10 kegiatan terakhir yang sudah memiliki pendaftar</p>
          <KehadiranPerKegiatan kegiatan={data.kegiatan} />
        </article>

        <article className="dm-card">
          <h4>Sebaran nilai ulasan</h4>
          <p className="dm-sub">{totalRating ? `${fmt(totalRating)} ulasan` : 'Peserta mengisi ulasan setelah kegiatan selesai'}</p>
          <BarSebaran data={data.distribusiRating.map(d => ({ ...d, label: `${d.bintang} ★` }))} total={totalRating} emptyText="Belum ada ulasan untuk kegiatan Anda." />
        </article>

        <article className="dm-card">
          <h4>Asal peserta</h4>
          <p className="dm-sub">Menurut jenis peserta · {fmt(r.pesertaUnik)} orang</p>
          <BarSebaran data={data.asalPeserta.jenis} total={r.pesertaUnik} emptyText="Belum ada peserta." />
        </article>

        <article className="dm-card dm-card--lebar">
          <h4>Program studi / unit kerja teratas</h4>
          <p className="dm-sub">{fmt(totalUnit)} peserta mengisi prodi atau unit kerja{data.asalPeserta.tanpaUnit ? ` · ${fmt(data.asalPeserta.tanpaUnit)} tidak mengisi` : ''}</p>
          <BarSebaran data={data.asalPeserta.unit} total={totalUnit} emptyText="Belum ada data prodi / unit kerja peserta." />
        </article>
      </div>
    </section>
  );
}
