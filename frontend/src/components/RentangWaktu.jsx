import { useState } from 'react';
import { CalendarRange } from 'lucide-react';
import './rentang-waktu.css';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const PRESET = [
  { key: '', label: 'Semua' },
  { key: '3', label: '3 bulan' },
  { key: '6', label: '6 bulan' },
  { key: '12', label: '12 bulan' },
  { key: 'tahun', label: 'Tahun ini' },
];

const bulanIni = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7); // WIB
const geserBulan = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
// oxlint-disable-next-line react/only-export-components -- utilitas rentang diekspor bersama komponennya
export const labelBulan = ym => (ym ? `${BULAN[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}` : '');

/**
 * Nilai rentang (disimpan di URL): '' semua · '3' | '6' | '12' N bulan terakhir (s.d. bulan ini)
 * · 'tahun' tahun berjalan · 'YYYY-MM_YYYY-MM' rentang bulan pilihan sendiri.
 * Hasil: { dari, sampai } (YYYY-MM, inklusif) atau null bila semua.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveRentang(value) {
  if (!value) return null;
  const kini = bulanIni();
  if (['3', '6', '12'].includes(value)) return { dari: geserBulan(kini, 1 - Number(value)), sampai: kini };
  if (value === 'tahun') return { dari: `${kini.slice(0, 4)}-01`, sampai: `${kini.slice(0, 4)}-12` };
  const m = /^(\d{4}-\d{2})_(\d{4}-\d{2})$/.exec(value);
  if (!m) return null;
  return m[1] <= m[2] ? { dari: m[1], sampai: m[2] } : { dari: m[2], sampai: m[1] };
}

/** Apakah tanggal ISO (YYYY-MM-DD) masuk rentang */
// eslint-disable-next-line react-refresh/only-export-components
export function dalamRentang(iso, rentang) {
  if (!rentang) return true;
  const ym = (iso || '').slice(0, 7);
  return Boolean(ym) && ym >= rentang.dari && ym <= rentang.sampai;
}

/** Pemilih rentang waktu untuk grafik & laporan */
export default function RentangWaktu({ value = '', onChange, bulanData = [] }) {
  const custom = /_/.test(value);
  const [buka, setBuka] = useState(custom);
  const r = resolveRentang(value);
  const urut = [...bulanData].sort();
  const [dari, setDari] = useState(r?.dari || urut[0] || geserBulan(bulanIni(), -5));
  const [sampai, setSampai] = useState(r?.sampai || urut[urut.length - 1] || bulanIni());

  const pilihPreset = key => { setBuka(false); onChange(key); };
  const terapkan = (d = dari, s = sampai) => { if (d && s) onChange(`${d}_${s}`); };

  return (
    <div className="rw" role="group" aria-label="Rentang waktu laporan">
      <span className="rw-title"><CalendarRange size={16} /> Rentang waktu</span>
      <div className="rw-chips">
        {PRESET.map(p => (
          <button key={p.key || 'semua'} type="button" className={`rw-chip${!custom && value === p.key ? ' is-active' : ''}`}
            aria-pressed={!custom && value === p.key} onClick={() => pilihPreset(p.key)}>
            {p.key && p.key !== 'tahun' ? `${p.label} terakhir` : p.label}
          </button>
        ))}
        <button type="button" className={`rw-chip${custom || buka ? ' is-active' : ''}`} aria-expanded={buka} onClick={() => { setBuka(true); terapkan(); }}>
          Pilih bulan…
        </button>
      </div>
      {(buka || custom) && (
        <div className="rw-custom">
          <label>Dari
            <input type="month" value={dari} max={sampai || undefined} onChange={e => { setDari(e.target.value); terapkan(e.target.value, sampai); }} />
          </label>
          <span aria-hidden="true">–</span>
          <label>Sampai
            <input type="month" value={sampai} min={dari || undefined} onChange={e => { setSampai(e.target.value); terapkan(dari, e.target.value); }} />
          </label>
        </div>
      )}
      <span className="rw-info">{r ? <>Menampilkan <b>{labelBulan(r.dari)}</b> – <b>{labelBulan(r.sampai)}</b></> : 'Menampilkan seluruh data'}</span>
    </div>
  );
}
