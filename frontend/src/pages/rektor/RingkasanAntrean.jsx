import { AlertTriangle, Hourglass } from 'lucide-react';

import { BATAS_HARI, usiaHari, labelUsia } from './antrean';

/**
 * Ringkasan antrean tanda tangan Rektor dalam satu baris:
 * "1 pengajuan menunggu · 70 sertifikat · terlama 10 hari" + tombol saring yang lama menunggu.
 */
export default function RingkasanAntrean({ items, now, filterUsia, onFilterUsia }) {
  const menunggu = items.filter(s => s.statusTandaTangan === 'menunggu-rektor');
  if (!menunggu.length) return null;
  const usia = menunggu.map(s => usiaHari(s, now));
  const lama = usia.filter(h => h > BATAS_HARI).length;
  const tertua = Math.max(...usia);
  const sertifikat = menunggu.reduce((n, s) => n + (Number(s.jumlahSertifikat) || 0), 0);
  const Ikon = lama ? AlertTriangle : Hourglass;

  return (
    <section className={`ra-bar-ringkas${lama ? ' is-lama' : ''}`} aria-label="Ringkasan antrean tanda tangan">
      <Ikon size={16} aria-hidden="true" />
      <p>
        <strong>{menunggu.length} pengajuan menunggu</strong>
        {lama > 0 && <b className="ra-lama"> · {lama} lebih dari {BATAS_HARI} hari</b>}
        <span className="ra-info"> · {sertifikat} sertifikat · terlama {labelUsia(tertua)}</span>
      </p>
      {lama > 0 && (
        <button type="button" className="ra-btn" aria-pressed={filterUsia === 'lama'} onClick={() => onFilterUsia(filterUsia === 'lama' ? '' : 'lama')}>
          {filterUsia === 'lama' ? 'Tampilkan semua' : 'Lihat yang lama'}
        </button>
      )}
    </section>
  );
}

/** Badge usia antrean pada baris tabel */
export function UsiaAntrean({ item, now }) {
  if (item.statusTandaTangan !== 'menunggu-rektor' || !item.menungguRektorSejak) return null;
  const h = usiaHari(item, now);
  return <span className={`ra-usia${h > BATAS_HARI ? ' is-lama' : ''}`}>Menunggu {labelUsia(h)}</span>;
}
