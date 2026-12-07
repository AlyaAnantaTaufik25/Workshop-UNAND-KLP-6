import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, AlertTriangle, CalendarDays, CalendarCheck2, Clock, Building2, DoorOpen } from 'lucide-react';
import { locationsApi } from '../../../api';
import useApi from '../../../hooks/useApi';
import { ErrorNotice } from '../../../components/RequireRole';
import Select from '../../../components/Select';
import KalenderHoverCard from '../../../components/KalenderHoverCard';
import './KalenderRuangan.css';

const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const tambahHari = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const senin = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return tambahHari(x, -((x.getDay() + 6) % 7)); };
const jam = p => (p.mulai || p.selesai ? `${(p.mulai || '00:00').replace(':', '.')}–${(p.selesai || '23:59').replace(':', '.')}` : 'Sehari penuh');

function judulRentang(a, b) {
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${BULAN[a.getMonth()]} ${a.getFullYear()} – ${b.getDate()} ${BULAN[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${BULAN[a.getMonth()]} – ${b.getDate()} ${BULAN[b.getMonth()]} ${b.getFullYear()}`;
  return `${a.getDate()} – ${b.getDate()} ${BULAN[b.getMonth()]} ${b.getFullYear()}`;
}

/**
 * Kalender ketersediaan ruangan (per minggu): baris = ruangan (dikelompokkan per gedung), kolom = hari.
 * Setiap sel menampilkan sesi kegiatan offline yang memakai ruangan itu; sesi yang beririsan
 * dengan kegiatan lain ditandai "Bentrok". Sel kosong = ruangan tersedia sepanjang hari.
 */
export default function KalenderRuangan({ basePath = '/humas/kelola-kegiatan' }) {
  const navigate = useNavigate();
  const tanggalRef = useRef(null);
  const [awal, setAwal] = useState(() => senin(new Date()));
  const [gedung, setGedung] = useState('');
  // Kartu info saat kursor diarahkan ke kegiatan (muncul setelah jeda singkat agar tidak berkedip)
  const [hover, setHover] = useState(null);
  const timer = useRef(null);
  const masuk = (p, el) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHover({ p, anchor: el.getBoundingClientRect() }), 220);
  };
  const keluar = () => { clearTimeout(timer.current); setHover(null); };
  useEffect(() => {
    if (!hover) return undefined;
    const tutup = () => setHover(null);
    window.addEventListener('scroll', tutup, true);
    window.addEventListener('resize', tutup);
    return () => { window.removeEventListener('scroll', tutup, true); window.removeEventListener('resize', tutup); };
  }, [hover]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const hari = useMemo(() => Array.from({ length: 7 }, (_, i) => tambahHari(awal, i)), [awal]);
  const dari = iso(hari[0]);
  const sampai = iso(hari[6]);
  const [hariIni] = useState(() => iso(new Date()));
  const mingguIni = hari.some(d => iso(d) === hariIni);
  // Ikut diperbarui otomatis saat ada perubahan kegiatan (realtime useApi)
  const { data, loading, error } = useApi(() => locationsApi.jadwal({ dari, sampai }), [dari, sampai]);

  const daftarGedung = useMemo(() => [...new Set((data?.ruangan || []).map(r => r.gedung))].sort(), [data]);
  const ruangan = useMemo(
    () => (data?.ruangan || []).filter(r => !gedung || r.gedung === gedung)
      .sort((a, b) => a.gedung.localeCompare(b.gedung) || a.ruangan.localeCompare(b.ruangan)),
    [data, gedung],
  );
  const kelompok = useMemo(() => {
    const out = [];
    for (const r of ruangan) {
      const last = out[out.length - 1];
      if (last?.gedung === r.gedung) last.ruangan.push(r);
      else out.push({ gedung: r.gedung, ruangan: [r] });
    }
    return out;
  }, [ruangan]);
  const sel = useMemo(() => {
    const m = new Map();
    for (const p of data?.pemakaian || []) {
      const k = `${p.locationId}|${p.tanggal}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(p);
    }
    for (const list of m.values()) list.sort((a, b) => (a.mulai || '').localeCompare(b.mulai || ''));
    return m;
  }, [data]);

  const pemakaianTampil = (data?.pemakaian || []).filter(p => ruangan.some(r => r.id === p.locationId));
  const jumlahBentrok = new Set(pemakaianTampil.filter(p => p.bentrok).map(p => `${p.locationId}|${p.tanggal}`)).size;
  const terpakai = new Set(pemakaianTampil.map(p => `${p.locationId}|${p.tanggal}`)).size;
  const jumlahKegiatan = new Set(pemakaianTampil.map(p => p.workshopId)).size;
  const totalSel = ruangan.length * 7;
  const kosong = totalSel - terpakai;
  const persenKosong = totalSel ? Math.round((kosong / totalSel) * 100) : 0;

  const lompat = v => { if (v) setAwal(senin(new Date(`${v}T00:00:00`))); };
  const bukaPemilih = () => { const el = tanggalRef.current; if (!el) return; if (el.showPicker) el.showPicker(); else el.focus(); };

  return (
    <section className="kr" aria-label="Kalender ketersediaan ruangan">
      {/* ── Toolbar: navigasi minggu + filter gedung ── */}
      <div className="kr-toolbar">
        <div className="kr-nav">
          <div className="kr-seg" role="group" aria-label="Navigasi minggu">
            <button type="button" onClick={() => setAwal(tambahHari(awal, -7))} aria-label="Minggu sebelumnya" title="Minggu sebelumnya"><ChevronLeft size={17} /></button>
            <button type="button" className="kr-seg-teks" onClick={() => setAwal(senin(new Date()))} disabled={mingguIni}>Minggu ini</button>
            <button type="button" onClick={() => setAwal(tambahHari(awal, 7))} aria-label="Minggu berikutnya" title="Minggu berikutnya"><ChevronRight size={17} /></button>
          </div>
          <button type="button" className="kr-judul" onClick={bukaPemilih} title="Pilih tanggal">
            <CalendarDays size={18} aria-hidden="true" />
            <span>{judulRentang(hari[0], hari[6])}</span>
          </button>
          <input ref={tanggalRef} type="date" className="kr-tanggal" aria-label="Lompat ke tanggal" value={dari} onChange={e => lompat(e.target.value)} tabIndex={-1} />
        </div>
        <div className="kr-filter">
          <Building2 size={16} aria-hidden="true" />
          <Select className="form-input form-select kr-gedung" value={gedung} onChange={e => setGedung(e.target.value)} aria-label="Filter gedung">
            <option value="">Semua gedung</option>
            {daftarGedung.map(g => <option key={g} value={g}>{g}</option>)}
          </Select>
        </div>
      </div>

      {/* ── Ringkasan minggu ── */}
      <div className="kr-stat" aria-live="polite">
        <div className="kr-stat-item">
          <span className="kr-stat-ikon is-hijau"><DoorOpen size={18} /></span>
          <div>
            <small>Slot tersedia</small>
            <strong>{kosong}<em>/{totalSel}</em></strong>
            <div className="kr-meter" aria-hidden="true"><i style={{ width: `${persenKosong}%` }} /></div>
          </div>
        </div>
        <div className="kr-stat-item">
          <span className="kr-stat-ikon is-biru"><CalendarCheck2 size={18} /></span>
          <div><small>Kegiatan terjadwal</small><strong>{jumlahKegiatan}<em> kegiatan · {terpakai} slot</em></strong></div>
        </div>
        <div className={`kr-stat-item${jumlahBentrok ? ' is-bentrok' : ''}`}>
          <span className={`kr-stat-ikon ${jumlahBentrok ? 'is-merah' : 'is-abu'}`}><AlertTriangle size={18} /></span>
          <div><small>Jadwal bentrok</small><strong>{jumlahBentrok}<em>{jumlahBentrok ? ' perlu ditinjau' : ' aman'}</em></strong></div>
        </div>
        <div className="kr-legend" aria-label="Keterangan warna">
          <span><i className="kr-sw is-pakai" />Terpakai</span>
          <span><i className="kr-sw is-bentrok" />Bentrok</span>
          <span><i className="kr-sw" />Tersedia</span>
        </div>
      </div>

      <ErrorNotice error={error} />

      {/* ── Grid ruangan × hari ── */}
      <div className={`kr-scroll${loading ? ' kr-loading' : ''}`}>
        <table className="kr-grid">
          <colgroup>
            <col className="kr-col-ruang" />
            {hari.map((_, i) => <col key={i} />)}
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="kr-ruang-h">Ruangan</th>
              {hari.map((d, i) => {
                const ini = iso(d) === hariIni;
                return (
                  <th scope="col" key={i} className={`kr-hari${ini ? ' kr-hari-ini' : ''}${i >= 5 ? ' kr-akhir-pekan' : ''}`} aria-current={ini ? 'date' : undefined}>
                    <span className="kr-hari-nama">{HARI[i]}</span>
                    <span className="kr-hari-tgl">{d.getDate()}</span>
                    {ini && <span className="kr-hari-pil">Hari ini</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {!ruangan.length && (
              <tr><td colSpan={8} className="kr-kosong">{loading ? 'Memuat jadwal…' : 'Belum ada data ruangan.'}</td></tr>
            )}
            {kelompok.map(k => [
              <tr key={`g-${k.gedung}`} className="kr-gedung-baris">
                <th scope="colgroup" colSpan={8}>
                  <Building2 size={13} aria-hidden="true" /> {k.gedung}
                  <span>{k.ruangan.length} ruangan</span>
                </th>
              </tr>,
              ...k.ruangan.map(r => (
                <tr key={r.id}>
                  <th scope="row" className="kr-ruang">
                    <b>{r.ruangan}</b>
                    {r.radius ? <span>Radius presensi {r.radius} m</span> : null}
                  </th>
                  {hari.map((d, i) => {
                    const t = iso(d);
                    const list = sel.get(`${r.id}|${t}`) || [];
                    const bentrok = list.some(p => p.bentrok);
                    return (
                      <td key={t} className={`kr-sel${list.length ? ' is-pakai' : ' is-bebas'}${bentrok ? ' is-bentrok' : ''}${t === hariIni ? ' kr-hari-ini' : ''}${i >= 5 ? ' kr-akhir-pekan' : ''}`}>
                        {list.length === 0 && <span className="kr-bebas-teks">Tersedia</span>}
                        {list.map((p, j) => (
                          <button
                            type="button" key={`${p.workshopId}-${p.ke}-${j}`} className={`kr-item${p.bentrok ? ' is-bentrok' : ''}${p.workshopId && p.milik !== false ? '' : ' is-samar'}`}
                            onClick={() => { if (p.workshopId && p.milik !== false) navigate(`${basePath}/${p.workshopId}`); }}
                            onMouseEnter={e => masuk(p, e.currentTarget)}
                            onMouseLeave={keluar}
                          >
                            <span className="kr-jam">{p.bentrok ? <AlertTriangle size={11} aria-label="Bentrok" /> : <Clock size={11} aria-hidden="true" />}{jam(p)}</span>
                            <span className="kr-nama">{p.nama}</span>
                            {p.jumlahSesi > 1 && <span className="kr-sesi">Sesi {p.ke}/{p.jumlahSesi}</span>}
                          </button>
                        ))}
                      </td>
                    );
                  })}
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      {!loading && ruangan.length > 0 && terpakai === 0 && (
        <p className="kr-catatan">Semua ruangan tersedia sepanjang minggu ini.</p>
      )}
      {hover && <KalenderHoverCard p={hover.p} anchor={hover.anchor} />}
    </section>
  );
}
