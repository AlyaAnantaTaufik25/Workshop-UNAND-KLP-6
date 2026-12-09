import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, CheckCircle2, FileText, History, Landmark, PenLine, PenTool } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import RoleHero from '../../components/RoleHero';
import { StatTile, ListCard, SertBadge } from '../../components/Dashboard';
import RingkasanAntrean from './RingkasanAntrean';
import { BATAS_HARI, labelUsia, usiaHari } from './antrean';
import './RingkasanAntrean.css';
import '../../components/analytics-panel.css';

/**
 * Dashboard Rektor — fokus pada satu tugas: menandatangani sertifikat yang sudah diperiksa
 * Sekretariat Rektor. Menampilkan antrean (paling lama di atas) dan riwayat tanda tangan terbaru.
 */
export default function DashboardRektor() {
  const { sertifikatData = [], currentRektor } = usePortalData();
  const navigate = useNavigate();
  const [now] = useState(() => Date.now());

  const menunggu = sertifikatData
    .filter(s => s.statusTandaTangan === 'menunggu-rektor')
    .sort((a, b) => usiaHari(b, now) - usiaHari(a, now));
  const sudah = sertifikatData.filter(s => ['siap-dikirim', 'diterbitkan'].includes(s.statusTandaTangan));
  const sertifikatMenunggu = menunggu.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0);
  const lama = menunggu.filter(s => usiaHari(s, now) > BATAS_HARI).length;
  const pengajuan = q => `/rektor/pengajuan${q ? `?${q}` : ''}`;
  const namaDepan = currentRektor?.nama || 'Rektor';

  return (
    <div className="dash-page">
      <RoleHero
        theme="humas"
        compact
        icon={Landmark}
        eyebrow="Pimpinan Universitas"
        title={`Selamat datang, ${namaDepan}`}
        subtitle={menunggu.length
          ? `${menunggu.length} pengajuan sertifikat sudah diperiksa Sekretariat Rektor dan menunggu tanda tangan Anda.`
          : 'Semua pengajuan sertifikat sudah Anda tandatangani.'}
        aside={
          <nav className="rh-actions" aria-label="Pintasan Rektor">
            <Link to={pengajuan('status=menunggu-rektor')} className="is-primary"><PenTool size={15} />Tandatangani <b>{menunggu.length}</b></Link>
            <Link to="/rektor/riwayat"><History size={15} />Riwayat</Link>
          </nav>
        }
      />

      <div className="dash-grid-4">
        <StatTile icon={PenLine} tone="kuning" label="Menunggu tanda tangan" value={menunggu.length}
          hint={lama ? `${lama} menunggu lebih dari ${BATAS_HARI} hari` : 'pengajuan dari Sekretariat'} to={pengajuan('status=menunggu-rektor')} />
        <StatTile icon={Award} tone="ungu" label="Sertifikat menunggu" value={sertifikatMenunggu}
          hint="lembar sertifikat peserta" to={pengajuan('status=menunggu-rektor')} />
        <StatTile icon={CheckCircle2} tone="hijau" label="Sudah ditandatangani" value={sudah.length}
          hint="pengajuan selesai Anda tandatangani" to="/rektor/riwayat" />
        <StatTile icon={FileText} tone="biru" label="Total pengajuan" value={sertifikatData.length}
          hint="yang diteruskan Sekretariat" to={pengajuan()} />
      </div>

      {menunggu.length > 0 && (
        <RingkasanAntrean items={sertifikatData} now={now} filterUsia=""
          onFilterUsia={() => navigate(pengajuan('status=menunggu-rektor&usia=lama'))} />
      )}

      <div className="dash-grid-2">
        <ListCard title="Menunggu tanda tangan Anda" subtitle="Yang paling lama menunggu di atas" to={pengajuan('status=menunggu-rektor')}
          empty={menunggu.length ? null : 'Tidak ada pengajuan yang menunggu tanda tangan.'}>
          {menunggu.slice(0, 5).map(s => {
            const usia = usiaHari(s, now);
            return (
              <li key={s.id}>
                <Link to={`/rektor/pengajuan/${s.id}`} className="dash-item-link">
                  <span className="dash-item-main">
                    <strong>{s.namaKegiatan}</strong>
                    <small>{s.jumlahSertifikat} sertifikat · menunggu {labelUsia(usia)}</small>
                  </span>
                  <span className={`dash-badge ${usia > BATAS_HARI ? 'dash-badge--serious' : 'dash-badge--warning'}`}><PenLine size={12} />Tandatangani</span>
                </Link>
              </li>
            );
          })}
        </ListCard>
        <ListCard title="Riwayat tanda tangan terbaru" subtitle="Pengajuan yang sudah Anda tandatangani" to="/rektor/riwayat"
          empty={sudah.length ? null : 'Belum ada sertifikat yang ditandatangani.'}>
          {sudah.slice(0, 5).map(s => (
            <li key={s.id}>
              <Link to={`/rektor/riwayat/${s.id}`} className="dash-item-link">
                <span className="dash-item-main"><strong>{s.namaKegiatan}</strong><small>{s.tanggalPengajuan} · {s.jumlahSertifikat} sertifikat</small></span>
                <SertBadge status={s.statusTandaTangan} />
              </Link>
            </li>
          ))}
        </ListCard>
      </div>
    </div>
  );
}
