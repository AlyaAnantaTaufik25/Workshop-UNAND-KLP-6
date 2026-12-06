import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, CalendarDays, Clock, MapPin, Mic, Users, Video } from 'lucide-react';
import './KalenderHoverCard.css';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const STATUS = { draft: 'Draf', diajukan: 'Diajukan', publik: 'Dipublikasikan', berlangsung: 'Berlangsung', selesai: 'Selesai', terjadwal: 'Terjadwal' };
const tgl = s => { const d = new Date(`${s}T00:00:00`); return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };
const rentang = (a, b) => (!a ? '' : !b || a === b ? tgl(a) : `${tgl(a)} – ${tgl(b)}`);
const jam = p => (p.mulai || p.selesai ? `${(p.mulai || '00:00').replace(':', '.')}–${(p.selesai || '23:59').replace(':', '.')} WIB` : 'Sehari penuh');
const lokasi = p => (p.mode === 'online' ? 'Online' : p.gedung ? `${p.gedung} · ${p.ruangan}` : p.tempat || 'Lokasi belum diatur');

const LEBAR = 320;
const JARAK = 10;

/**
 * Kartu info kegiatan saat kursor diarahkan ke kegiatan di kalender (seperti kartu pratinjau toko game):
 * poster, status, kuota, jenis/mode/tema, jadwal, lokasi, penyelenggara, pemateri.
 * anchor = DOMRect elemen yang di-hover; kartu menempel di kanan (atau kiri bila tidak muat).
 */
export default function KalenderHoverCard({ p, anchor }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight || 360;
    const vw = window.innerWidth; const vh = window.innerHeight;
    let left = anchor.right + JARAK;
    if (left + LEBAR > vw - 8) left = anchor.left - LEBAR - JARAK;
    if (left < 8) left = Math.min(Math.max(8, anchor.left), vw - LEBAR - 8);
    const top = Math.min(Math.max(8, anchor.top - 12), vh - h - 8);
    setPos({ left, top });
  }, [anchor, p]);

  const samar = !p.workshopId;
  const penuh = p.kuota != null && p.terdaftar >= p.kuota;
  const persen = p.kuota ? Math.min(100, Math.round((p.terdaftar / p.kuota) * 100)) : 0;

  return createPortal(
    <div ref={ref} className={`khc${pos ? ' is-tampil' : ''}`} role="tooltip" style={{ width: LEBAR, left: pos?.left ?? -9999, top: pos?.top ?? 0 }}>
      <div className={`khc-media${p.poster ? '' : ' is-kosong'}`}>
        {p.poster
          ? <img src={p.poster} alt="" loading="lazy" />
          : <div className="khc-media-ganti">{p.mode === 'online' ? <Video size={34} /> : <CalendarDays size={34} />}<span>{samar ? 'Kegiatan lain' : p.jenis || 'Kegiatan'}</span></div>}
        <span className={`khc-status is-${p.status}`}>{STATUS[p.status] || p.status}</span>
        {!samar && (
          <span className={`khc-kuota${penuh ? ' is-penuh' : ''}`}>
            <Users size={13} aria-hidden="true" />
            {p.kuota == null ? `${p.terdaftar} terdaftar` : penuh ? 'Kuota penuh' : `${p.terdaftar}/${p.kuota}`}
          </span>
        )}
      </div>

      <div className="khc-isi">
        <h4>{p.nama}</h4>
        {!samar && (
          <div className="khc-tag">
            {p.jenis && <span>{p.jenis}</span>}
            <span>{p.mode === 'online' ? 'Online' : 'Offline'}</span>
            {p.tema && <span>{p.tema}</span>}
            {p.jumlahSesi > 1 && <span>Sesi {p.ke}/{p.jumlahSesi}</span>}
          </div>
        )}
        {p.judul && <p className="khc-judul-sesi">{p.judul}</p>}

        <ul className="khc-info">
          <li><CalendarDays size={14} aria-hidden="true" />{rentang(p.tanggalMulai || p.tanggal, p.tanggalSelesai)}</li>
          <li><Clock size={14} aria-hidden="true" />{jam(p)}</li>
          <li>{p.mode === 'online' ? <Video size={14} aria-hidden="true" /> : <MapPin size={14} aria-hidden="true" />}{lokasi(p)}</li>
          {p.penyelenggara && <li><Building2 size={14} aria-hidden="true" />{p.penyelenggara}</li>}
          {p.pemateri && <li><Mic size={14} aria-hidden="true" />{p.pemateri}</li>}
        </ul>

        {!samar && p.kuota != null && (
          <div className="khc-meter" aria-label={`Terisi ${persen}%`}><i style={{ width: `${persen}%` }} className={penuh ? 'is-penuh' : ''} /></div>
        )}
        {p.bentrok && <p className="khc-bentrok"><AlertTriangle size={13} aria-hidden="true" />Bentrok ruangan dengan kegiatan lain</p>}
        {samar && <p className="khc-catatan">Detail disembunyikan — kegiatan instansi lain yang belum dipublikasikan.</p>}
      </div>
    </div>,
    document.body,
  );
}
