import { CheckCircle2, AlertCircle } from 'lucide-react';
import './SyaratKehadiran.css';

/**
 * Progres kehadiran menuju syarat sertifikat (multi-sesi).
 * kehadiran = { totalSesi, hadirSesi, minSesi, persen, memenuhi } dari server.
 * variant 'ringkas' = badge di tabel; 'penuh' = kartu dengan bar progres untuk peserta.
 */
export default function SyaratKehadiran({ kehadiran, variant = 'ringkas' }) {
  if (!kehadiran) return null;
  const { totalSesi, hadirSesi, minSesi, memenuhi } = kehadiran;
  const kurang = Math.max(0, minSesi - hadirSesi);
  const label = memenuhi ? 'Memenuhi syarat sertifikat' : `Kurang ${kurang} sesi untuk sertifikat`;
  if (variant === 'ringkas') {
    return (
      <span className={`sk-badge ${memenuhi ? 'is-ok' : 'is-kurang'}`} title={`${hadirSesi} dari ${totalSesi} sesi hadir · syarat minimal ${minSesi} sesi`}>
        {memenuhi ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertCircle size={13} aria-hidden="true" />}
        {hadirSesi}/{totalSesi} sesi · {memenuhi ? 'Memenuhi' : `Kurang ${kurang}`}
      </span>
    );
  }
  return (
    <div className={`sk-kartu ${memenuhi ? 'is-ok' : 'is-kurang'}`}>
      <div className="sk-kartu-atas">
        <strong>Kehadiran {hadirSesi} dari {totalSesi} sesi</strong>
        <span>{label}</span>
      </div>
      <div className="sk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={totalSesi} aria-valuenow={hadirSesi} aria-label="Progres kehadiran">
        {Array.from({ length: totalSesi }, (_, i) => (
          <i key={i} className={i < hadirSesi ? 'is-hadir' : i < minSesi ? 'is-wajib' : ''} />
        ))}
      </div>
      <small>Syarat sertifikat: hadir minimal {minSesi} sesi.</small>
    </div>
  );
}
