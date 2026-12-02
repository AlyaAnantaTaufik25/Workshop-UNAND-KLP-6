import { useState } from 'react';
import { reportsApi } from '../api';
import useApi from '../hooks/useApi';
import { HeroColumns } from './RoleHero';
import './feedback.css';

const METRIK = [
  { key: 'kegiatan', label: 'Kegiatan', unit: 'kegiatan' },
  { key: 'pendaftar', label: 'Pendaftar', unit: 'pendaftar' },
  { key: 'tingkatKehadiran', label: 'Kehadiran %', unit: '%' },
  { key: 'sertifikat', label: 'Sertifikat', unit: 'sertifikat' },
];

/**
 * Perbandingan antar tahun / semester (Ganjil Agu–Jan, Genap Feb–Jul):
 * jumlah kegiatan, pendaftar, tingkat kehadiran, dan sertifikat terbit.
 */
export default function TrendYearly() {
  const { data, loading, error } = useApi(() => reportsApi.trend(), []);
  const [periode, setPeriode] = useState('tahun');
  const [metrik, setMetrik] = useState('pendaftar');
  if (loading) return <p className="rh-empty">Memuat tren…</p>;
  if (error) return <p className="rh-empty">Tren belum dapat dimuat.</p>;

  const rows = (periode === 'tahun' ? data?.perTahun : data?.perSemester) || [];
  const shown = periode === 'semester' ? rows.slice(-6) : rows;
  const m = METRIK.find(x => x.key === metrik);
  const items = shown.map(r => ({ label: periode === 'semester' ? r.label.replace(/ (\d{4})\/(\d{4})$/, (_, a, b) => ` ${a.slice(2)}/${b.slice(2)}`) : r.label, value: r[metrik] || 0 }));
  const last = shown.at(-1);
  const prev = shown.at(-2);
  const delta = last && prev && prev[metrik] ? Math.round(((last[metrik] - prev[metrik]) / prev[metrik]) * 100) : null;

  return (
    <div className="tr-wrap">
      <div className="tr-tools">
        <div className="tr-seg" role="group" aria-label="Periode">
          {[['tahun', 'Per tahun'], ['semester', 'Per semester']].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={periode === k} onClick={() => setPeriode(k)}>{l}</button>
          ))}
        </div>
        <div className="tr-seg" role="group" aria-label="Data">
          {METRIK.map(x => (
            <button key={x.key} type="button" aria-pressed={metrik === x.key} onClick={() => setMetrik(x.key)}>{x.label}</button>
          ))}
        </div>
      </div>
      <HeroColumns items={items} unit={m.unit} empty="Belum ada data kegiatan." />
      {last && (
        <p className="tr-delta">
          {last.label}: <b>{(last[metrik] || 0).toLocaleString('id-ID')}{metrik === 'tingkatKehadiran' ? '%' : ''}</b> {m.unit !== '%' ? m.unit : 'kehadiran'}
          {delta !== null && <> · <b>{delta > 0 ? '+' : ''}{delta}%</b> dibanding {prev.label}</>}
          {last.rataRataUlasan != null && <> · ulasan rata-rata <b>{last.rataRataUlasan.toLocaleString('id-ID')}★</b></>}
        </p>
      )}
    </div>
  );
}
