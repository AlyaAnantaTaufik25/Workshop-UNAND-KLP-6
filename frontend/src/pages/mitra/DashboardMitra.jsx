import { Link } from 'react-router-dom';
import { Briefcase, CalendarClock, Handshake, PenLine, Plus, UserCheck, Users } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import { usePortalData } from '../../context/PortalData';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import RoleHero from '../../components/RoleHero';
import { StatTile, ListCard, SertBadge } from '../../components/Dashboard';
import '../../components/analytics-panel.css';

/**
 * Dashboard Mitra — ringkasan kegiatan kerja sama instansi & hal yang perlu ditindaklanjuti:
 * persetujuan draf kegiatan, tanda tangan sertifikat, dan kegiatan terdekat.
 */
export default function DashboardMitra() {
  const { currentMitra, mitraKegiatan = [] } = usePortalData();
  const { data, loading, error, reload } = useApi(() => reportsApi.dashboard(), []);

  if (loading && !data) return <PageLoader variant="dashboard" />;
  if (!data) return <ErrorNotice error={error} onRetry={reload} />;

  const { summary, tasks, pengajuanTerbaru, kegiatanTerdekat } = data;
  const ttd = tasks.menungguTtdSaya;
  const pid = currentMitra?.partnerId;

  // Hal yang perlu tindakan instansi ini (paling penting di atas)
  const perluSetuju = mitraKegiatan.filter(k => k.status === 'draft' && (k.mitraList || []).some(m => m.id === pid && !m.setujuAt));
  const ditolak = mitraKegiatan.filter(k => k.status === 'ditolak');
  const tindakan = [
    ...ttd.items.map(s => ({ key: `ttd-${s.id}`, to: `/mitra/tanda-tangan/${s.id}`, judul: s.nama, info: `${s.jumlah} sertifikat menunggu tanda tangan pimpinan`, label: 'Tanda tangani' })),
    ...perluSetuju.map(k => ({ key: `setuju-${k.id}`, to: `/mitra/kegiatan-kerja-sama/${k.id}`, judul: k.nama, info: 'Draf kegiatan menunggu persetujuan instansi Anda', label: 'Tinjau' })),
    ...ditolak.map(k => ({ key: `tolak-${k.id}`, to: `/mitra/kegiatan-kerja-sama/${k.id}`, judul: k.nama, info: 'Ditolak Humas — perbaiki lalu ajukan ulang', label: 'Perbaiki' })),
  ];
  const namaDepan = currentMitra?.nama?.split(' ')[0] || '';

  return (
    <div className="dash-page">
      <RoleHero
        theme="humas"
        compact
        icon={Handshake}
        eyebrow={currentMitra?.instansi || 'Mitra kerja sama'}
        title={`Selamat datang${namaDepan ? `, ${namaDepan}` : ''}`}
        subtitle={tindakan.length
          ? `Ada ${tindakan.length} hal yang menunggu tindak lanjut instansi Anda.`
          : 'Pantau kegiatan kerja sama, kehadiran peserta, dan sertifikat instansi Anda.'}
        aside={
          <nav className="rh-actions" aria-label="Pintasan Mitra">
            <Link to="/mitra/tanda-tangan" className="is-primary"><PenLine size={15} />Tanda tangan <b>{ttd.total}</b></Link>
            <Link to="/mitra/kegiatan-kerja-sama?tambah=1"><Plus size={15} />Ajukan kegiatan</Link>
          </nav>
        }
      />

      <div className="dash-grid-4">
        <StatTile icon={Briefcase} tone="biru" label="Kegiatan kerja sama" value={summary.totalKegiatan}
          hint={`${summary.kegiatanAkanDatang} akan datang · ${summary.kegiatanBerlangsung} berlangsung`} to="/mitra/kegiatan-kerja-sama" />
        <StatTile icon={PenLine} tone="kuning" label="Menunggu tanda tangan" value={ttd.total}
          hint="sertifikat perlu TTD pimpinan" to="/mitra/tanda-tangan" />
        <StatTile icon={Users} tone="ungu" label="Total pendaftar" value={summary.totalPendaftar}
          hint={`${summary.kegiatanSelesai} kegiatan selesai`} to="/mitra/laporan" />
        <StatTile icon={UserCheck} tone="hijau" label="Peserta hadir" value={summary.pesertaHadir}
          hint={`dari ${summary.totalPendaftar.toLocaleString('id-ID')} pendaftar`} to="/mitra/laporan" />
      </div>

      <div className="dash-grid-2">
        <ListCard title="Perlu tindakan" subtitle="Tanda tangan sertifikat & persetujuan kegiatan"
          empty={tindakan.length ? null : 'Semua beres — tidak ada yang perlu ditindaklanjuti.'}>
          {tindakan.slice(0, 6).map(t => (
            <li key={t.key}>
              <Link to={t.to} className="dash-item-link">
                <span className="dash-item-main"><strong>{t.judul}</strong><small>{t.info}</small></span>
                <span className="dash-item-num">{t.label}</span>
              </Link>
            </li>
          ))}
        </ListCard>
        <ListCard title="Kegiatan terdekat" subtitle="Kegiatan kerja sama yang akan / sedang berlangsung" to="/mitra/kegiatan-kerja-sama"
          empty={kegiatanTerdekat?.length ? null : 'Tidak ada kegiatan terdekat.'}>
          {(kegiatanTerdekat || []).map(k => (
            <li key={k.id}>
              <Link to={`/mitra/kegiatan-kerja-sama/${k.id}`} className="dash-item-link">
                <span className="dash-item-main"><strong>{k.nama}</strong><small>{k.info}</small></span>
                <span className="dash-item-num"><CalendarClock size={14} /></span>
              </Link>
            </li>
          ))}
        </ListCard>
      </div>

      <ListCard title="Sertifikat terbaru" subtitle="Status sertifikat kegiatan kerja sama" to="/mitra/tanda-tangan"
        empty={pengajuanTerbaru.length ? null : 'Belum ada sertifikat kegiatan.'}>
        {pengajuanTerbaru.slice(0, 5).map(s => (
          <li key={s.id}>
            <Link to={`/mitra/tanda-tangan/${s.id}`} className="dash-item-link">
              <span className="dash-item-main"><strong>{s.nama}</strong><small>{s.tanggal} · {s.jumlah} sertifikat</small></span>
              <SertBadge status={s.status} />
            </Link>
          </li>
        ))}
      </ListCard>
    </div>
  );
}
