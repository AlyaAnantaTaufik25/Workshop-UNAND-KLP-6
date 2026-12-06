import { useState } from 'react';
import FbModal from './FbModal';
import './pakai-template.css';

const WARNA = {
  draf: 'is-abu', 'ditolak-sekretariat': 'is-merah', 'menunggu-mitra': 'is-kuning', 'menunggu-sekretariat': 'is-kuning',
  'menunggu-rektor': 'is-kuning', 'siap-dikirim': 'is-hijau', diterbitkan: 'is-biru',
};

function Baris({ p }) {
  return (
    <li>
      <span className="pt-pakai-nama" title={p.nama}>{p.nama}</span>
      <span className={`pt-status ${WARNA[p.status] || 'is-abu'}`}>{p.statusLabel}</span>
      {p.status === 'ditolak-sekretariat' && p.catatanTolak && <span className="pt-catatan">Catatan: {p.catatanTolak}</span>}
    </li>
  );
}

/** Kegiatan yang memakai template: 2 teratas tampil, sisanya di popup */
export default function PemakaianTemplate({ pemakaian = [], judul = 'Template' }) {
  const [buka, setBuka] = useState(false);
  if (!pemakaian.length) return <span className="ui-cell-muted">Belum dipakai</span>;
  return (
    <>
      <ul className="pt-pakai">
        {pemakaian.slice(0, 2).map(p => <Baris key={p.submissionId} p={p} />)}
        {pemakaian.length > 2 && (
          <li><button type="button" className="pt-lainnya" onClick={() => setBuka(true)}>+{pemakaian.length - 2} kegiatan lainnya</button></li>
        )}
      </ul>
      {buka && (
        <FbModal title={`${judul} — dipakai ${pemakaian.length} kegiatan`} subtitle="Status sertifikat tiap kegiatan yang memakai template ini." onClose={() => setBuka(false)}>
          <ul className="pt-pakai pt-pakai--semua">
            {pemakaian.map(p => <Baris key={p.submissionId} p={p} />)}
          </ul>
        </FbModal>
      )}
    </>
  );
}
