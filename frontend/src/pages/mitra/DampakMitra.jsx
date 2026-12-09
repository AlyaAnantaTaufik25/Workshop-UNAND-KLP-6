import { useState } from 'react';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import './DampakMitra.css';

const fmt = n => new Intl.NumberFormat('id-ID').format(n ?? 0);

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

/** Data dampak kerja sama (ringkasan, sebaran ulasan, asal peserta) — dipakai halaman Laporan Mitra */
// oxlint-disable-next-line react/only-export-components -- hook data milik komponen-komponen di modul ini
export function useDampakMitra() {
  return useApi(() => reportsApi.dampak(), []);
}

/** Tab "Profil peserta": asal peserta menurut jenis + program studi / unit kerja teratas */
export function ProfilPeserta({ data }) {
  if (!data) return <p className="dm-kosong">Memuat profil peserta…</p>;
  const r = data.ringkasan;
  const totalUnit = data.asalPeserta.unit.reduce((n, d) => n + d.jumlah, 0);
  return (
    <div className="dm-dua">
      <article>
        <h4>Asal peserta</h4>
        <p className="dm-sub">Menurut jenis peserta · {fmt(r.pesertaUnik)} orang</p>
        <BarSebaran data={data.asalPeserta.jenis} total={r.pesertaUnik} emptyText="Belum ada peserta." />
      </article>
      <article>
        <h4>Program studi / unit kerja teratas</h4>
        <p className="dm-sub">{fmt(totalUnit)} peserta mengisi{data.asalPeserta.tanpaUnit ? ` · ${fmt(data.asalPeserta.tanpaUnit)} tidak mengisi` : ''}</p>
        <BarSebaran data={data.asalPeserta.unit} total={totalUnit} emptyText="Belum ada data prodi / unit kerja peserta." />
      </article>
    </div>
  );
}

/** Sebaran bintang ulasan (bagian atas tab "Ulasan"; rata-rata & jumlah ada di rekap evaluasi) */
export function SebaranUlasan({ data }) {
  if (!data) return null;
  const total = data.distribusiRating.reduce((n, d) => n + d.jumlah, 0);
  return (
    <article className="dm-ulasan">
      <h4>Sebaran nilai ulasan</h4>
      <p className="dm-sub">{fmt(total)} ulasan peserta</p>
      <BarSebaran data={data.distribusiRating.map(d => ({ ...d, label: `${d.bintang} ★` }))} total={total} emptyText="Belum ada ulasan." />
    </article>
  );
}
