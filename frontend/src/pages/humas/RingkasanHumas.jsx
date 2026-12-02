import TrendYearly from '../../components/TrendYearly';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Users,
} from 'lucide-react';
import useKegiatan from './useKegiatan';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { StatTile } from '../../components/Dashboard';
import { UserCheck, Award } from 'lucide-react';
import { useCurrentUser } from '../../context/AuthContext';
import RoleHero, { HeroBars, HeroTrend, HeroRing, HeroList } from '../../components/RoleHero';
import AnalyticsPanel from '../../components/AnalyticsPanel';
import { TaskPanel, ListCard } from '../../components/Dashboard';
import { ClipboardCheck, FileSignature } from 'lucide-react';
import { Building2, BarChart3 } from 'lucide-react';

// ─── helpers ────────────────────────────────────────────
const statusConfig = {
  berlangsung: { label: 'Berlangsung', className: 'humas-badge humas-badge-berlangsung' },
  publik:      { label: 'Publik',      className: 'humas-badge humas-badge-publik'      },
  selesai:     { label: 'Selesai',     className: 'humas-badge humas-badge-selesai'     },
  draft:       { label: 'Draft',       className: 'humas-badge humas-badge-draft'       },
  dibatalkan:  { label: 'Dibatalkan',  className: 'humas-badge humas-badge-selesai'     },
};

// ─── Main Component ──────────────────────────────────────
export default function RingkasanHumas() {
  const { kegiatan, loading, error, reload } = useKegiatan();
  const { data: dash } = useApi(() => reportsApi.dashboard(), [kegiatan.length]);
  const summary = dash?.summary;
  const user = useCurrentUser();
  // Statistik
  const totalPendaftar = summary?.totalPendaftar ?? kegiatan.reduce((s, k) => s + (k.pendaftar || 0), 0);
  const totalKegiatan  = summary?.totalKegiatan ?? kegiatan.length;
  const pesertaHadir   = summary?.pesertaHadir ?? kegiatan.reduce((s, k) => s + (k.hadir || 0), 0);

  // Kegiatan terdekat: publik/berlangsung, urut tanggal terdekat
  const kegiatanTerdekat = kegiatan
    .filter(k => ['publik', 'berlangsung'].includes(k.status))
    .sort((x, y) => x.tanggalMulai.localeCompare(y.tanggalMulai))
    .slice(0, 3);
  const kegiatanTerbaru  = kegiatan.slice(0, 5);

  if (loading && !kegiatan.length) return <PageLoader variant="dashboard" />;
  const tugas = [
    {
      key: 'presensi', icon: ClipboardCheck, title: 'Presensi menunggu verifikasi', unit: 'bukti presensi',
      total: dash?.tasks?.presensiMenunggu?.total || 0, items: dash?.tasks?.presensiMenunggu?.items || [],
      doneText: 'semua bukti presensi sudah diverifikasi',
      renderItem: item => (
        <Link to={`/humas/kelola-kegiatan/${item.id}?tab=presensi`} className="dash-item-link">
          <span className="dash-item-main"><strong>{item.nama}</strong><small>{item.tanggal}</small></span>
          <span className="dash-item-num">{item.jumlah}</span>
        </Link>
      ),
    },
    {
      key: 'ajukan', icon: FileSignature, tone: 'danger', title: 'Sertifikat belum diajukan', unit: 'kegiatan selesai',
      total: dash?.tasks?.belumDiajukan?.total || 0, items: dash?.tasks?.belumDiajukan?.items || [],
      doneText: 'semua kegiatan selesai sudah diajukan sertifikatnya',
      renderItem: item => (
        <Link to={`/humas/kelola-kegiatan/${item.id}`} className="dash-item-link">
          <span className="dash-item-main"><strong>{item.nama}</strong><small>{item.hadir} peserta hadir · {item.tanggal}</small></span>
        </Link>
      ),
    },
  ];
  return (
    <div className="humas-ringkasan-page">
      <ErrorNotice error={error} onRetry={reload} />
      <div className="dash-page dash-board">
        <RoleHero
          theme="humas"
          compact
          icon={Building2}
          eyebrow="Pusat Kendali Kegiatan"
          title={`Selamat datang, ${user.nama || 'Humas UNAND'}`}
          subtitle="Pantau kegiatan, presensi, dan sertifikat Workshop Universitas Andalas."
          aside={
            <nav className="rh-actions" aria-label="Pintasan Humas">
              <Link to="/humas/kelola-kegiatan" className="is-primary"><Briefcase size={15} />Kelola kegiatan <b>{totalKegiatan}</b></Link>
              <Link to="/humas/kelola-pengguna"><Users size={15} />Pengguna</Link>
              <Link to="/humas/laporan"><BarChart3 size={15} />Laporan</Link>
            </nav>
          }
        />

        <div className="dash-grid-4">
          <StatTile icon={Briefcase} label="Total kegiatan" value={totalKegiatan} hint={summary ? `${summary.kegiatanBerlangsung} sedang berlangsung` : null} to="/humas/kelola-kegiatan" />
          <StatTile icon={Users} label="Total pendaftar" value={totalPendaftar} hint={summary ? `${summary.kegiatanAkanDatang} kegiatan akan datang` : null} to="/humas/laporan" />
          <StatTile icon={UserCheck} label="Tingkat kehadiran" value={`${summary?.persentaseHadir ?? 0}%`} hint={`${pesertaHadir} peserta hadir`} to="/humas/laporan" />
          <StatTile icon={Award} label="Sertifikat terbit" value={summary?.sertifikatTerbit ?? 0} hint={summary ? `${summary.menungguTtd} pengajuan menunggu TTE` : null} />
        </div>

        <div className="dash-board-main">
          <AnalyticsPanel
            accent="#14532d"
            subtitle="Ringkasan data seluruh kegiatan"
            slides={[
              { key: 'tren', label: 'Tren', title: 'Tren pendaftar per bulan',
                content: <HeroTrend items={(dash?.trend || []).map(t => ({ label: t.label, value: t.pendaftar }))} totalLabel="Total pendaftar" /> },
              { key: 'hadir', label: 'Kehadiran', title: 'Tingkat kehadiran peserta', content: (
                <div className="rh-split">
                  <HeroRing value={summary?.persentaseHadir ?? 0} label="Rata-rata kehadiran" sub={`${pesertaHadir.toLocaleString('id-ID')} dari ${totalPendaftar.toLocaleString('id-ID')} pendaftar`} />
                  <HeroBars max={100} items={(dash?.kehadiran || []).slice(0, 5).map(k => ({ label: k.nama, value: k.persen, display: `${k.persen}%`, to: `/humas/kelola-kegiatan/${k.id}` }))} />
                </div>
              ) },
              { key: 'tahunan', label: 'Tahunan', title: 'Perbandingan antar tahun & semester', content: <TrendYearly /> },
              { key: 'terbaru', label: 'Kegiatan terbaru', title: 'Kegiatan terbaru', content: (
                <HeroList max={4} items={kegiatanTerbaru.map(k => ({ key: k.id, title: k.nama, sub: `${k.tanggal} · ${k.pendaftar ?? 0} / ${k.kuota ?? '∞'} pendaftar`, to: `/humas/kelola-kegiatan/${k.id}`, chip: (statusConfig[k.status] ?? statusConfig.draft).label }))} />
              ) },
            ]}
          />
          <div className="dash-board-side">
            <TaskPanel tasks={tugas} maxItems={2} />
            <ListCard title="Kegiatan terdekat" to="/humas/kelola-kegiatan" empty={kegiatanTerdekat.length ? null : 'Tidak ada kegiatan terdekat.'}>
              {kegiatanTerdekat.map(k => (
                <li key={k.id}>
                  <Link to={`/humas/kelola-kegiatan/${k.id}`} className="dash-item-link">
                    <span className="dash-date-badge"><b>{(k.tanggal || '').split(' ')[0]}</b><small>{(k.tanggal || '').split(' ')[1]?.slice(0, 3)}</small></span>
                    <span className="dash-item-main"><strong>{k.nama}</strong><small>{k.jenis} · {k.lokasi}</small></span>
                  </Link>
                </li>
              ))}
            </ListCard>
          </div>
        </div>
      </div>
    </div>
  );
}
