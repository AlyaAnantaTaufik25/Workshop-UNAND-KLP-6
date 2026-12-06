import { Clock, AlertTriangle, Hourglass, FileStack } from 'lucide-react';

import { BATAS_HARI, usiaHari, labelUsia } from './antrean';

/**
 * Ringkasan antrean tanda tangan Rektor:
 * "12 pengajuan menunggu, 3 lebih dari 3 hari" + sebaran usia antrean (< 1 hari, 1–3 hari, > 3 hari).
 * Tanpa pengingat email — hanya tampilan di portal.
 */
export default function RingkasanAntrean({ items, now, filterUsia, onFilterUsia }) {
  const menunggu = items.filter(s => s.statusTandaTangan === 'menunggu-rektor');
  if (!menunggu.length) return null;
  const usia = menunggu.map(s => usiaHari(s, now));
  const lama = usia.filter(h => h > BATAS_HARI).length;
  const sedang = usia.filter(h => h >= 1 && h <= BATAS_HARI).length;
  const baru = usia.length - lama - sedang;
  const tertua = Math.max(...usia);
  const sertifikat = menunggu.reduce((n, s) => n + (Number(s.jumlahSertifikat) || 0), 0);
  const segmen = [
    { key: 'baru', label: '< 1 hari', n: baru },
    { key: 'sedang', label: `1–${BATAS_HARI} hari`, n: sedang },
    { key: 'lama', label: `> ${BATAS_HARI} hari`, n: lama },
  ];

  return (
    <section className={`ra-card${lama ? ' is-lama' : ''}`} aria-label="Ringkasan antrean tanda tangan">
      <div className="ra-head">
        <div className="ra-judul">
          {lama ? <AlertTriangle size={20} aria-hidden="true" /> : <Hourglass size={20} aria-hidden="true" />}
          <p>
            <strong>{menunggu.length} pengajuan menunggu</strong>
            {lama > 0 ? <>, <b className="ra-lama">{lama} lebih dari {BATAS_HARI} hari</b></> : ', semuanya masih baru'}
          </p>
        </div>
        {lama > 0 && (
          <button type="button" className="ra-btn" aria-pressed={filterUsia === 'lama'} onClick={() => onFilterUsia(filterUsia === 'lama' ? '' : 'lama')}>
            {filterUsia === 'lama' ? 'Tampilkan semua' : `Tampilkan yang > ${BATAS_HARI} hari`}
          </button>
        )}
      </div>

      <div className="ra-stats">
        <span><FileStack size={15} aria-hidden="true" /> <b>{sertifikat}</b> sertifikat menunggu tanda tangan</span>
        <span><Clock size={15} aria-hidden="true" /> Terlama menunggu <b>{labelUsia(tertua)}</b></span>
      </div>

      <div className="ra-bar" role="img" aria-label={segmen.map(x => `${x.label}: ${x.n}`).join(', ')}>
        {segmen.filter(x => x.n).map(x => (
          <span key={x.key} className={`ra-seg ra-seg--${x.key}`} style={{ flexGrow: x.n }} title={`${x.label}: ${x.n} pengajuan`} />
        ))}
      </div>
      <ul className="ra-legend">
        {segmen.map(x => (
          <li key={x.key}><i className={`ra-seg--${x.key}`} aria-hidden="true" />{x.label} <b>{x.n}</b></li>
        ))}
      </ul>
    </section>
  );
}

/** Badge usia antrean pada baris tabel */
export function UsiaAntrean({ item, now }) {
  if (item.statusTandaTangan !== 'menunggu-rektor' || !item.menungguRektorSejak) return null;
  const h = usiaHari(item, now);
  return <span className={`ra-usia${h > BATAS_HARI ? ' is-lama' : ''}`}>Menunggu {labelUsia(h)}</span>;
}
