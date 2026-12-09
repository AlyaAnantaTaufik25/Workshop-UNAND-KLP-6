import { Link } from 'react-router-dom';
import { Award, CalendarDays, CheckCircle2, FileSignature, PenLine, ScrollText } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { reportsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { useCurrentUser } from '../../context/AuthContext';
import RoleHero from '../../components/RoleHero';
import { StatTile, ListCard, SertBadge } from '../../components/Dashboard';
import '../../components/analytics-panel.css';

/**
 * Dashboard Sekretariat Rektor — sederhana, berfokus pada tugas utamanya:
 * memeriksa nomor & template sertifikat, meneruskan ke Rektor, lalu mengirim ke peserta.
 */
export default function DashboardSekretariat() {
  const user = useCurrentUser();
  const { data, loading, error, reload } = useApi(() => reportsApi.dashboard(), []);

  if (loading && !data) return <PageLoader variant="dashboard" />;
  if (!data) return <ErrorNotice error={error} onRetry={reload} />;

  const { summary, pipeline, tasks, pengajuanTerbaru } = data;
  const perlu = tasks.menungguTtdSaya;
  const sertifikat = status => `/sekretariat/sertifikat?status=${status}`;

  return (
    <div className="dash-page">
      <RoleHero
        theme="humas"
        compact
        icon={ScrollText}
        eyebrow="Sekretariat Rektor"
        title={`Selamat datang, ${user.nama?.split(' ')[0] || ''}`}
        subtitle="Periksa nomor & template sertifikat, teruskan ke Rektor, lalu kirim ke peserta."
        aside={
          <nav className="rh-actions" aria-label="Pintasan Sekretariat">
            <Link to={sertifikat('menunggu-sekretariat')} className="is-primary"><Award size={15} />Perlu diproses <b>{perlu.total}</b></Link>
            <Link to="/sekretariat/kegiatan"><CalendarDays size={15} />Kegiatan</Link>
          </nav>
        }
      />

      <div className="dash-grid-4">
        <StatTile icon={Award} label="Perlu diproses" tone="kuning" value={pipeline.menungguSekretariat} hint="diperiksa atau siap dikirim" to={sertifikat('menunggu-sekretariat')} />
        <StatTile icon={PenLine} label="Menunggu TTD Rektor" tone="ungu" value={pipeline.menungguRektor} hint="sudah diteruskan ke Rektor" to={sertifikat('menunggu-rektor')} />
        <StatTile icon={FileSignature} label="Menunggu TTD Mitra" tone="biru" value={pipeline.menungguMitra} hint="kegiatan kerja sama" to={sertifikat('menunggu-mitra')} />
        <StatTile icon={CheckCircle2} label="Sertifikat terkirim" tone="hijau" value={summary.sertifikatTerbit} hint={`dari ${pipeline.diterbitkan} kegiatan`} to={sertifikat('diterbitkan')} />
      </div>

      <div className="dash-grid-2">
        <ListCard title="Perlu diproses" subtitle="Pengajuan yang menunggu tindakan Anda" to={sertifikat('menunggu-sekretariat')}
          empty={perlu.items.length ? null : 'Tidak ada pengajuan yang perlu diproses.'}>
          {perlu.items.map(item => (
            <li key={item.id}>
              <Link to={`/sekretariat/sertifikat/${item.id}`} className="dash-item-link">
                <span className="dash-item-main"><strong>{item.nama}</strong><small>{item.tanggal} · {item.jumlah} sertifikat</small></span>
                <span className="dash-item-num">Buka</span>
              </Link>
            </li>
          ))}
        </ListCard>
        <ListCard title="Pengajuan terbaru" subtitle="Status terakhir pengajuan sertifikat" to="/sekretariat/sertifikat"
          empty={pengajuanTerbaru.length ? null : 'Belum ada pengajuan.'}>
          {pengajuanTerbaru.slice(0, 5).map(s => (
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
  );
}
