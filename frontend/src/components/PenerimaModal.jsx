import { useState } from 'react';
import { Search } from 'lucide-react';
import FbModal from './FbModal';
import './penerima-modal.css';

/**
 * Popup daftar penerima sertifikat (nama dari akun peserta yang hadir valid), dengan pencarian.
 * penerima: [{ userId?, nama, email, nomor? }]
 */
export default function PenerimaModal({ penerima = [], judul = 'Penerima sertifikat', onClose }) {
  const [q, setQ] = useState('');
  const kata = q.trim().toLowerCase();
  const tampil = kata ? penerima.filter(p => `${p.nama} ${p.email || ''} ${p.nomor || ''}`.toLowerCase().includes(kata)) : penerima;
  return (
    <FbModal wide title={`${judul} (${penerima.length} peserta)`} subtitle="Nama di sertifikat diambil otomatis dari akun peserta yang terdaftar & hadir valid." onClose={onClose}>
      <label className="pm-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama, email, atau nomor sertifikat…" aria-label="Cari penerima" />
        {kata && <small>{tampil.length} hasil</small>}
      </label>
      {tampil.length === 0 ? <p className="pm-kosong">Tidak ada penerima yang cocok.</p> : (
        <ol className="pm-list">
          {tampil.map((p, i) => (
            <li key={p.userId || p.email || i}>
              <span className="pm-no">{penerima.indexOf(p) + 1}</span>
              <span className="pm-who"><strong>{p.nama}</strong>{p.email && <small>{p.email}</small>}</span>
              <span className="pm-tag">{p.nomor || 'Otomatis dari akun'}</span>
            </li>
          ))}
        </ol>
      )}
    </FbModal>
  );
}
