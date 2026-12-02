import { VideoOff } from 'lucide-react';

/**
 * Penanda kegiatan online yang link pertemuannya (Zoom/Meet) belum diisi.
 * Merah bila tinggal ≤ 3 hari sebelum sesi pertama (peserta menerima link mulai H-1).
 */
export default function LinkBelumDiisi({ kegiatan }) {
  if (!kegiatan?.linkBelumDiisi) return null;
  const sisa = kegiatan.sisaHariMulai;
  const mendesak = sisa !== null && sisa !== undefined && sisa <= 3;
  const keterangan = sisa === null || sisa === undefined || sisa > 7 ? '' : sisa <= 0 ? ' · sudah dimulai' : ` · H-${sisa}`;
  return (
    <span
      title="Isi link Zoom/Meet sebelum H-1 agar peserta menerimanya tepat waktu"
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4, padding: '2px 8px', borderRadius: 999,
        fontSize: 11.5, fontWeight: 600, whiteSpace: 'nowrap',
        background: mendesak ? '#fee2e2' : '#fef3c7', color: mendesak ? '#b91c1c' : '#92400e',
      }}
    >
      <VideoOff size={12} /> Link belum diisi{keterangan}
    </span>
  );
}
