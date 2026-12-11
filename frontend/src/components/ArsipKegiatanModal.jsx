import { useState } from 'react';
import useApi from '../hooks/useApi';
import { ArchiveRestore, Archive, LoaderCircle } from 'lucide-react';
import FbModal from './FbModal';
import { toast } from './Dialog';
import { workshopsApi } from '../api';

/**
 * Daftar kegiatan yang diarsipkan (Humas: semua; Mitra: kegiatan instansinya) + tombol Pulihkan.
 * `onBerubah` dipanggil setelah kegiatan dipulihkan agar daftar utama dimuat ulang.
 */
export default function ArsipKegiatanModal({ onClose, onBerubah }) {
  const { data, loading, error: galat, reload: muat } = useApi(() => workshopsApi.list({ arsip: 1 }), [], []);
  const items = loading && !data?.length ? null : (data || []);
  const error = galat ? (galat.message || 'Arsip gagal dimuat.') : '';
  const [busyId, setBusyId] = useState(null);

  const pulihkan = async k => {
    setBusyId(k.id);
    try {
      await workshopsApi.pulihkan(k.id);
      toast(`Kegiatan "${k.nama}" dipulihkan.`);
      await muat();
      await onBerubah?.();
    } catch (err) {
      toast(err.message || 'Kegiatan gagal dipulihkan.', { tone: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <FbModal
      wide
      title="Arsip Kegiatan"
      subtitle="Kegiatan yang diarsipkan tidak tampil di daftar & katalog; sertifikat peserta tetap sah dan dapat diverifikasi."
      onClose={onClose}
      busy={busyId !== null}
      footer={<button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busyId !== null}>Tutup</button>}
    >
      {items === null ? (
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#64748b' }}><LoaderCircle size={16} className="fb-spin" />Memuat arsip…</p>
      ) : error ? (
        <p style={{ color: '#b91c1c' }}>{error}</p>
      ) : items.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '28px 0', color: '#64748b' }}>
          <Archive size={28} style={{ opacity: .5 }} />
          <p style={{ margin: '8px 0 0' }}>Belum ada kegiatan yang diarsipkan.</p>
        </div>
      ) : (
        <ul className="fb-list" style={{ maxHeight: 380 }}>
          {items.map(k => (
            <li key={k.id} className="fb-item" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="fb-item-top"><strong>{k.nama}</strong></div>
                <small>
                  {[k.jenis, k.tanggal || k.tanggalMulai, k.penyelenggara].filter(Boolean).join(' · ')}
                  {k.diarsipkanAt ? ` · diarsipkan ${k.diarsipkanAt}` : ''}
                </small>
              </div>
              <button type="button" className="fb-btn fb-btn--ghost" style={{ height: 34, flexShrink: 0 }} onClick={() => pulihkan(k)} disabled={busyId !== null}>
                {busyId === k.id ? <LoaderCircle size={14} className="fb-spin" /> : <ArchiveRestore size={14} />}Pulihkan
              </button>
            </li>
          ))}
        </ul>
      )}
    </FbModal>
  );
}
