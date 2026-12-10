import './tabel-rapi.css';

/**
 * Isi sel tabel yang dipakai ulang di halaman Kelola (Humas):
 *   <Avatar nama="Bank Nagari" />  — inisial berwarna (warna tetap per nama)
 *   <Chip tone="hijau">Aktif</Chip> — label kecil berwarna
 *   <ProgresKuota isi={55} kuota={60} /> — angka + bilah keterisian
 */
const WARNA = ['#14532d', '#1d4ed8', '#7c3aed', '#b45309', '#0f766e', '#be185d', '#4d7c0f', '#0369a1'];
const hash = s => [...String(s || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const inisial = nama => {
  const kata = String(nama || '?').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean)
    .filter(k => !/^(dr|prof|ir|pt|cv|s|m|st)$/i.test(k));
  return ((kata[0]?.[0] || '?') + (kata[1]?.[0] || '')).toUpperCase();
};

export function Avatar({ nama, ikon: Ikon, size = 34 }) {
  const warna = WARNA[hash(nama) % WARNA.length];
  return (
    <span className="tr-avatar" style={{ '--tr-av': warna, width: size, height: size }} aria-hidden="true">
      {Ikon ? <Ikon size={Math.round(size * 0.47)} /> : inisial(nama)}
    </span>
  );
}

/** Nama + baris keterangan dengan avatar di kiri */
export function SelNama({ nama, sub, ikon, onClick, children }) {
  const Judul = onClick ? 'button' : 'span';
  return (
    <div className="tr-nama">
      <Avatar nama={nama} ikon={ikon} />
      <div className="tr-nama-teks">
        <Judul type={onClick ? 'button' : undefined} className={`tr-nama-judul${onClick ? ' is-link' : ''}`} onClick={onClick}>{nama}</Judul>
        {sub && <span className="tr-nama-sub">{sub}</span>}
        {children}
      </div>
    </div>
  );
}

export function Chip({ tone = 'abu', ikon: Ikon, children, title }) {
  return <span className={`tr-chip tr-chip--${tone}`} title={title}>{Ikon && <Ikon size={12} />}{children}</span>;
}

/** hadir = true: makin penuh makin baik (hadir / pendaftar) */
export function ProgresKuota({ isi = 0, kuota, hadir = false }) {
  const n = Number(isi) || 0;
  const k = Number(kuota) || 0;
  const persen = k ? Math.min(100, Math.round((n / k) * 100)) : 0;
  const tone = !k ? 'abu' : hadir
    ? (persen >= 75 ? 'hijau' : persen >= 40 ? 'kuning' : 'merah')
    : (persen >= 100 ? 'merah' : persen >= 80 ? 'kuning' : 'hijau');
  return (
    <div className={`tr-kuota tr-kuota--${tone}`} title={hadir ? (k ? `${n} hadir dari ${k} pendaftar (${persen}%)` : 'Belum ada pendaftar') : k ? `${n} dari ${k} kursi (${persen}%)` : `${n} pendaftar · kuota tidak dibatasi`}>
      <span className="tr-kuota-angka"><strong>{n}</strong> / {k || (hadir ? 0 : '∞')}</span>
      <span className="tr-kuota-bar"><i style={{ width: `${k ? Math.max(persen, n ? 4 : 0) : 0}%` }} /></span>
    </div>
  );
}
