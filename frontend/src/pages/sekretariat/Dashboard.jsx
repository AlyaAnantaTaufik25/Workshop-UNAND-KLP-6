import TrendYearly from '../../components/TrendYearly';
import { CalendarDays, Users, UserCheck, Award } from 'lucide-react';
import { Link } from 'react-router-dom';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { useCurrentUser } from '../../context/AuthContext';
import { StatTile } from '../../components/Dashboard';
import RoleHero, { HeroBars, HeroTrend, HeroRing } from '../../components/RoleHero';
import AnalyticsPanel from '../../components/AnalyticsPanel';
import { TaskPanel, ListCard, SertBadge } from '../../components/Dashboard';
import { ClipboardCheck } from 'lucide-react';
import { ScrollText } from 'lucide-react';

/**
 * Dashboard Sekretariat Rektor: memantau penerbitan sertifikat,
 * presensi yang menunggu verifikasi, dan tingkat kehadiran kegiatan.
 */
export default function DashboardSekretariat() {
  const user = useCurrentUser();
  const { data, loading, error, reload } = useApi(() => reportsApi.dashboard(), []);

  if (loading && !data) return <PageLoader variant="dashboard" />;
  if (!data) return <ErrorNotice error={error} onRetry={reload} />;

  const { summary, pipeline, tasks, trend, kehadiran, pengajuanTerbaru } = data;
  return (
    <div className="dash-page dash-board">
      <RoleHero
        theme="humas"
        compact
        icon={ScrollText}
        eyebrow="Meja Verifikasi Sertifikat"
        title={`Selamat datang, ${user.nama?.split(' ')[0] || ''}`}
        subtitle="Periksa nomor & template, teruskan ke Rektor, lalu kirim sertifikat ke peserta."
        aside={
          <nav className="rh-actions" aria-label="Pintasan Sekretariat">
            <Link to="/sekretariat/sertifikat?status=menunggu-sekretariat" className="is-primary"><Award size={15} />Perlu diproses <b>{tasks.menungguTtdSaya.total}</b></Link>
            <Link to="/sekretariat/presensi"><ClipboardCheck size={15} />Presensi</Link>
            <Link to="/sekretariat/kegiatan"><CalendarDays size={15} />Kegiatan</Link>
          </nav>
        }
      />

      <div className="dash-grid-4">
        <StatTile icon={CalendarDays} label="Total kegiatan" value={summary.totalKegiatan} hint={`${summary.kegiatanBerlangsung} sedang berlangsung`} to="/sekretariat/kegiatan" />
        <StatTile icon={Users} label="Total pendaftar" value={summary.totalPendaftar} hint={`${summary.kegiatanAkanDatang} kegiatan akan datang`} />
        <StatTile icon={UserCheck} label="Tingkat kehadiran" value={`${summary.persentaseHadir}%`} hint={`${summary.pesertaHadir} peserta hadir`} to="/sekretariat/presensi" />
        <StatTile icon={Award} label="Sertifikat terbit" value={summary.sertifikatTerbit} hint={`${pipeline.diterbitkan} kegiatan`} to="/sekretariat/sertifikat" />
      </div>

      <div className="dash-board-main">
        <AnalyticsPanel
          accent="#14532d"
          subtitle="Partisipasi peserta kegiatan"
          slides={[
            { key: 'tren', label: 'Tren', title: 'Tren pendaftar per bulan',
              content: <HeroTrend items={(trend || []).map(t => ({ label: t.label, value: t.pendaftar }))} totalLabel="Total pendaftar" /> },
            { key: 'tahunan', label: 'Tahunan', title: 'Perbandingan antar tahun & semester', content: <TrendYearly /> },
            { key: 'hadir', label: 'Kehadiran', title: 'Tingkat kehadiran peserta', content: (
              <div className="rh-split">
                <HeroRing value={summary.persentaseHadir} label="Rata-rata kehadiran" sub={`${summary.pesertaHadir.toLocaleString('id-ID')} peserta hadir`} />
                <HeroBars max={100} items={(kehadiran || []).slice(0, 5).map(k => ({ label: k.nama, value: k.persen, display: `${k.persen}%`, to: `/sekretariat/kegiatan/${k.id}` }))} />
              </div>
            ) },
          ]}
        />
        <div className="dash-board-side">
          <TaskPanel
            maxItems={2}
            tasks={[
              {
                key: 'sertifikat', icon: Award, title: 'Sertifikat perlu diproses', unit: 'pengajuan',
                total: tasks.menungguTtdSaya.total, items: tasks.menungguTtdSaya.items,
                doneText: 'tidak ada sertifikat yang perlu diteruskan atau dikirim',
                renderItem: item => (
                  <Link to={`/sekretariat/sertifikat/${item.id}`} className="dash-item-link">
                    <span className="dash-item-main"><strong>{item.nama}</strong><small>{item.tanggal} · {item.jumlah} peserta</small></span>
                  </Link>
                ),
              },
              {
                key: 'presensi', icon: ClipboardCheck, tone: 'info', title: 'Presensi menunggu verifikasi', unit: 'bukti presensi',
                total: tasks.presensiMenunggu.total, items: tasks.presensiMenunggu.items,
                doneText: 'semua bukti presensi sudah diverifikasi',
                renderItem: item => (
                  <Link to={`/sekretariat/kegiatan/${item.id}`} className="dash-item-link">
                    <span className="dash-item-main"><strong>{item.nama}</strong><small>{item.tanggal}</small></span>
                    <span className="dash-item-num">{item.jumlah}</span>
                  </Link>
                ),
              },
            ]}
          />
          <ListCard title="Pengajuan terbaru" to="/sekretariat/sertifikat" empty={pengajuanTerbaru.length ? null : 'Belum ada pengajuan.'}>
            {pengajuanTerbaru.slice(0, 4).map(s => (
              <li key={s.id}>
                <Link to={`/sekretariat/sertifikat/${s.id}`} className="dash-item-link">
                  <span className="dash-item-main"><strong>{s.nama}</strong><small>{s.tanggal} · {s.jumlah} sertifikat</small></span>
                  <SertBadge status={s.status} />
                </Link>
              </li>
            ))}
          </ListCard>
        </div>
      </div>
    </div>
  );
}
