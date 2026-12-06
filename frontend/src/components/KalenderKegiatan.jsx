import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Building2, CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Clock, ExternalLink, MapPin, Video } from 'lucide-react';
import { workshopsApi } from '../api';
import useApi from '../hooks/useApi';
import { ErrorNotice } from './RequireRole';
import Select from './Select';
import KalenderHoverCard from './KalenderHoverCard';
import './KalenderKegiatan.css';

const HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI_PANJANG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const STATUS = {
  draft: 'Draf', diajukan: 'Diajukan', publik: 'Dipublikasikan', berlangsung: 'Berlangsung', selesai: 'Selesai', terjadwal: 'Terjadwal',
};
const MAKS_CHIP = 3;

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dariIso = s => new Date(`${s}T00:00:00`);
const tambahHari = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const senin = d => tambahHari(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -((d.getDay() + 6) % 7));
const jam = p => (p.mulai || p.selesai ? `${(p.mulai || '00:00').replace(':', '.')}–${(p.selesai || '23:59').replace(':', '.')}` : 'Sehari penuh');
const menit = (v, c) => { const m = /^(\d{2}):(\d{2})/.exec(v || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : c; };
const beririsan = (a, b) => menit(a.mulai, 0) < menit(b.selesai, 1440) && menit(b.mulai, 0) < menit(a.selesai, 1440);
const lokasi = p => (p.mode === 'online' ? 'Online' : p.gedung ? `${p.gedung} · ${p.ruangan}` : p.tempat || 'Lokasi belum diatur');
const tanggalPanjang = s => { const d = dariIso(s); return `${HARI_PANJANG[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };

/**
 * Kalender kegiatan bulanan (Humas & Mitra): semua kegiatan offline & online beserta gedung/ruangan,
 * ditandai bila bentrok ruangan. Dipakai sebelum menjadwalkan kegiatan baru.
 *
 * basePath    — awalan URL detail kegiatan (mis. '/humas/kelola-kegiatan')
 * onTambah    — (tanggalIso) => void: tombol "Tambah kegiatan di tanggal ini" (opsional)
 * tanggalAwal — tanggal yang dipilih saat pertama dibuka (ISO)
 * rencana     — tanggal kegiatan yang sedang disusun (ditandai pada kalender)
 */
export default function KalenderKegiatan({ basePath, onTambah, labelTambah = 'Tambah kegiatan di tanggal ini', tanggalAwal = '', rencana = [], gedungAwal = '', ringkas = false }) {
  const navigate = useNavigate();
  const [hariIni] = useState(() => iso(new Date()));
  const [bulan, setBulan] = useState(() => { const d = tanggalAwal ? dariIso(tanggalAwal) : new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [pilih, setPilih] = useState(tanggalAwal || hariIni);
  const [mode, setMode] = useState('');
  const [gedung, setGedung] = useState(gedungAwal);
  const [hanyaBentrok, setHanyaBentrok] = useState(false);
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

  const hari = useMemo(() => { const a = senin(bulan); return Array.from({ length: 42 }, (_, i) => tambahHari(a, i)); }, [bulan]);
  const dari = iso(hari[0]);
  const sampai = iso(hari[41]);
  const { data, loading, error } = useApi(() => workshopsApi.kalender({ dari, sampai }), [dari, sampai]);

  const semua = useMemo(() => data?.kegiatan || [], [data]);
  const daftarGedung = useMemo(() => [...new Set(semua.filter(p => p.gedung).map(p => p.gedung))].sort(), [semua]);
  const tampil = semua.filter(p => (!mode || p.mode === mode) && (!gedung || p.gedung === gedung) && (!hanyaBentrok || p.bentrok));
  const perHari = useMemo(() => {
    const m = new Map();
    for (const p of tampil) { if (!m.has(p.tanggal)) m.set(p.tanggal, []); m.get(p.tanggal).push(p); }
    return m;
  }, [tampil]);

  const awalBulan = iso(bulan);
  const akhirBulan = iso(new Date(bulan.getFullYear(), bulan.getMonth() + 1, 0));
  const diBulan = tampil.filter(p => p.tanggal >= awalBulan && p.tanggal <= akhirBulan);
  const jumlahKegiatan = new Set(diBulan.map(p => p.workshopId ?? `x${p.tanggal}${p.locationId}`)).size;
  const jumlahBentrok = new Set(diBulan.filter(p => p.bentrok).map(p => `${p.locationId}|${p.tanggal}`)).size;
  const hariSibuk = new Set(diBulan.map(p => p.tanggal)).size;
  const rencanaSet = new Set(rencana);

  const geserBulan = n => setBulan(new Date(bulan.getFullYear(), bulan.getMonth() + n, 1));
  const keHariIni = () => { const d = new Date(); setBulan(new Date(d.getFullYear(), d.getMonth(), 1)); setPilih(hariIni); };
  const listPilih = (perHari.get(pilih) || []);
  const bisaBuka = p => p.workshopId && p.milik && basePath;
  const bentrokDengan = p => semua.filter(y => y !== p && y.locationId && y.locationId === p.locationId && y.tanggal === p.tanggal && beririsan(p, y));

  return (
    <section className={`kk${ringkas ? ' kk--ringkas' : ''}`} aria-label="Kalender kegiatan">
      <div className="kk-toolbar">
        <div className="kk-nav">
          <div className="kk-seg" role="group" aria-label="Navigasi bulan">
            <button type="button" onClick={() => geserBulan(-1)} aria-label="Bulan sebelumnya" title="Bulan sebelumnya"><ChevronLeft size={17} /></button>
            <button type="button" className="kk-seg-teks" onClick={keHariIni}>Hari ini</button>
            <button type="button" onClick={() => geserBulan(1)} aria-label="Bulan berikutnya" title="Bulan berikutnya"><ChevronRight size={17} /></button>
          </div>
          <h3 className="kk-judul"><CalendarDays size={18} aria-hidden="true" />{BULAN[bulan.getMonth()]} {bulan.getFullYear()}</h3>
        </div>
        <div className="kk-filter">
          <Select className="form-input form-select kk-select" value={mode} onChange={e => setMode(e.target.value)} aria-label="Filter mode">
            <option value="">Semua mode</option>
            <option value="offline">Offline</option>
            <option value="online">Online</option>
          </Select>
          <Select className="form-input form-select kk-select kk-select--gedung" value={gedung} onChange={e => setGedung(e.target.value)} aria-label="Filter gedung">
            <option value="">Semua gedung</option>
            {[...new Set([...daftarGedung, ...(gedung ? [gedung] : [])])].map(g => <option key={g} value={g}>{g}</option>)}
          </Select>
          <label className={`kk-toggle${hanyaBentrok ? ' is-on' : ''}`}>
            <input type="checkbox" checked={hanyaBentrok} onChange={e => setHanyaBentrok(e.target.checked)} />
            <AlertTriangle size={14} aria-hidden="true" /> Hanya bentrok
          </label>
        </div>
      </div>

      {!ringkas && (
        <div className="kk-stat" aria-live="polite">
          <div><strong>{jumlahKegiatan}</strong><span>kegiatan bulan ini</span></div>
          <div><strong>{hariSibuk}</strong><span>hari terisi kegiatan</span></div>
          <div className={jumlahBentrok ? 'is-bentrok' : ''}><strong>{jumlahBentrok}</strong><span>{jumlahBentrok ? 'jadwal bentrok ruangan' : 'tidak ada bentrok'}</span></div>
          <div className="kk-legend" aria-label="Keterangan warna">
            <span><i className="kk-sw is-offline" />Offline (gedung)</span>
            <span><i className="kk-sw is-online" />Online</span>
            <span><i className="kk-sw is-bentrok" />Bentrok ruangan</span>
            {rencana.length > 0 && <span><i className="kk-sw is-rencana" />Rencana Anda</span>}
          </div>
        </div>
      )}

      <ErrorNotice error={error} />

      <div className="kk-body">
        <div className={`kk-bulan${loading ? ' is-loading' : ''}`}>
          <div className="kk-kepala" aria-hidden="true">{HARI.map((h, i) => <span key={h} className={i >= 5 ? 'is-libur' : ''}>{h}</span>)}</div>
          <div className="kk-grid" role="grid" aria-label={`${BULAN[bulan.getMonth()]} ${bulan.getFullYear()}`}>
            {hari.map((d, i) => {
              const t = iso(d);
              const list = perHari.get(t) || [];
              const luar = d.getMonth() !== bulan.getMonth();
              const bentrok = list.some(p => p.bentrok);
              const cls = ['kk-hari', luar && 'is-luar', t === hariIni && 'is-hari-ini', t === pilih && 'is-pilih', bentrok && 'is-bentrok', rencanaSet.has(t) && 'is-rencana', i % 7 >= 5 && 'is-libur'].filter(Boolean).join(' ');
              return (
                <div key={t} role="gridcell" aria-selected={t === pilih} className={cls} tabIndex={0}
                  onClick={() => setPilih(t)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPilih(t); } }}
                  aria-label={`${tanggalPanjang(t)}: ${list.length ? `${list.length} kegiatan${bentrok ? ', ada bentrok' : ''}` : 'kosong'}`}>
                  <div className="kk-hari-atas">
                    <span className="kk-tgl">{d.getDate()}</span>
                    {bentrok && <AlertTriangle size={13} className="kk-ikon-bentrok" aria-hidden="true" />}
                  </div>
                  <div className="kk-chips">
                    {list.slice(0, ringkas ? 2 : MAKS_CHIP).map((p, j) => (
                      <span key={`${p.workshopId}-${p.ke}-${j}`} className={`kk-chip ${p.bentrok ? 'is-bentrok' : p.mode === 'online' ? 'is-online' : 'is-offline'}${p.workshopId ? '' : ' is-samar'}`}
                        onMouseEnter={e => masuk(p, e.currentTarget)} onMouseLeave={keluar}>
                        <span className="kk-chip-nama">{p.nama}</span>
                        <small className="kk-chip-info">{p.mulai ? p.mulai.replace(':', '.') : 'Sehari'} · {p.mode === 'online' ? 'Online' : p.gedung || p.tempat || '—'}</small>
                      </span>
                    ))}
                    {list.length > (ringkas ? 2 : MAKS_CHIP) && <span className="kk-lagi">+{list.length - (ringkas ? 2 : MAKS_CHIP)} lainnya</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Panel hari terpilih ── */}
        <aside className="kk-panel" aria-live="polite">
          <header>
            <small>{pilih === hariIni ? 'Hari ini' : rencanaSet.has(pilih) ? 'Tanggal rencana Anda' : 'Tanggal dipilih'}</small>
            <h4>{tanggalPanjang(pilih)}</h4>
            <p>{listPilih.length ? `${listPilih.length} sesi kegiatan` : 'Belum ada kegiatan — semua ruangan tersedia.'}</p>
          </header>
          {onTambah && pilih >= hariIni && (
            <button type="button" className="kk-tambah" onClick={() => onTambah(pilih)}><CalendarPlus size={15} />{labelTambah}</button>
          )}
          <ul className="kk-daftar">
            {listPilih.map((p, j) => {
              const lawan = p.bentrok ? bentrokDengan(p) : [];
              return (
                <li key={`${p.workshopId}-${p.ke}-${j}`} className={`kk-item ${p.bentrok ? 'is-bentrok' : p.mode === 'online' ? 'is-online' : 'is-offline'}`}>
                  <div className="kk-item-jam"><Clock size={12} aria-hidden="true" />{jam(p)} WIB{p.jumlahSesi > 1 && <em>Sesi {p.ke}/{p.jumlahSesi}</em>}</div>
                  <strong className="kk-item-nama">{p.nama}</strong>
                  <div className="kk-item-lokasi">
                    {p.mode === 'online' ? <Video size={13} aria-hidden="true" /> : p.gedung ? <Building2 size={13} aria-hidden="true" /> : <MapPin size={13} aria-hidden="true" />}
                    {lokasi(p)}
                  </div>
                  {(p.penyelenggara || p.status) && <div className="kk-item-meta">{p.penyelenggara && <span>{p.penyelenggara}</span>}<span className={`kk-status is-${p.status}`}>{STATUS[p.status] || p.status}</span></div>}
                  {lawan.length > 0 && <p className="kk-item-bentrok"><AlertTriangle size={12} aria-hidden="true" />Bentrok dengan {lawan.map(x => `"${x.nama}" (${jam(x)})`).join(', ')}</p>}
                  {bisaBuka(p) && <button type="button" className="kk-buka" onClick={() => navigate(`${basePath}/${p.workshopId}`)}>Lihat detail <ExternalLink size={12} /></button>}
                </li>
              );
            })}
          </ul>
          {listPilih.some(p => p.gedung) && (
            <div className="kk-terpakai">
              <small>Ruangan terpakai</small>
              <div>{[...new Set(listPilih.filter(p => p.gedung).map(p => `${p.gedung} · ${p.ruangan}`))].map(r => <span key={r}><Building2 size={11} />{r}</span>)}</div>
            </div>
          )}
        </aside>
      </div>
      {hover && <KalenderHoverCard p={hover.p} anchor={hover.anchor} />}
    </section>
  );
}
