import { Link, useOutletContext } from 'react-router-dom';
import {
  CalendarCheck2,
  Hourglass,
  CheckCircle2,
  Award,
} from 'lucide-react';
import { StatTile } from '../../components/Dashboard';
import { canSubmitAttendance, getRegistrationAvailability, registrationStates } from './workshopStates';
import { getWorkshopLocation } from './data';
import RoleHero, { HeroBars, HeroRing, HeroList } from '../../components/RoleHero';
import AnalyticsPanel from '../../components/AnalyticsPanel';
import HeroSearch from './HeroSearch';
import { TaskPanel, ListCard } from '../../components/Dashboard';
import { ClipboardCheck } from 'lucide-react';
import { GraduationCap } from 'lucide-react';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const tanggalBadge = iso => {
  if (!iso) return { hari: '-', bulan: '' };
  const [, m, d] = iso.split('-');
  return { hari: Number(d), bulan: BULAN[Number(m) - 1] };
};


/**
 * Beranda peserta: agenda kegiatan, hal yang perlu ditindaklanjuti,
 * sertifikat terbaru, dan rekomendasi workshop.
 */
export default function BerandaPeserta() {
  const { profile, workshops, registrations, certificates } = useOutletContext();
  const byId = Object.fromEntries(workshops.map(w => [w.id, w]));
  const regOf = id => registrations.find(r => r.workshopId === id);

  const aktif = registrations.filter(r => ['registered', 'waiting'].includes(r.status) && byId[r.workshopId] && !byId[r.workshopId].completed && !byId[r.workshopId].cancelled);
  const terdaftar = aktif.filter(r => r.status === 'registered');
  const antre = aktif.filter(r => r.status === 'waiting');
  const selesai = registrations.filter(r => r.status === 'completed');

  // Agenda: kegiatan aktif yang diikuti, urut tanggal terdekat
  const agenda = aktif
    .map(r => ({ reg: r, w: byId[r.workshopId] }))
    .sort((a, b) => (a.w.isoDate || '').localeCompare(b.w.isoDate || ''));

  // Presensi yang bisa dikirim sekarang
  const presensi = registrations
    .filter(r => byId[r.workshopId] && canSubmitAttendance(byId[r.workshopId], r))
    .map(r => byId[r.workshopId]);
  const bisaPresensi = new Set(presensi.map(w => w.id));

  // Tanggapan penerbit yang belum dibaca

  // Rekomendasi: pendaftaran masih dibuka dan belum diikuti
  const rekomendasi = workshops
    .filter(w => !regOf(w.id) || regOf(w.id).status === 'cancelled')
    .filter(w => registrationStates[getRegistrationAvailability(w)]?.canRegister)
    .slice(0, 4);
  const ikut = terdaftar.length + selesai.length;

  return (
    <div className="dash-page dash-board">
      <RoleHero
        theme="humas"
        compact
        icon={GraduationCap}
        eyebrow="Ruang Belajar Peserta"
        title={`Halo, ${profile.nama?.split(' ')[0] || 'Peserta'}`}
        subtitle="Temukan workshop, seminar, dan pelatihan Universitas Andalas."
        aside={
          <HeroSearch workshops={workshops} registrations={registrations} />
        }
      />

      <div className="dash-grid-4">
        <StatTile icon={CalendarCheck2} label="Workshop terdaftar" value={terdaftar.length} hint="Kursi sudah dikonfirmasi" to="/peserta/workshop-saya" />
        <StatTile icon={Hourglass} label="Dalam waiting list" value={antre.length} hint="Menunggu kursi kosong" to="/peserta/workshop-saya" />
        <StatTile icon={CheckCircle2} label="Workshop selesai" value={selesai.length} hint="Telah diikuti" to="/peserta/workshop-saya" />
        <StatTile icon={Award} label="Sertifikat" value={certificates.length} hint="Siap diunduh" to="/peserta/sertifikat" />
      </div>

      <div className="dash-board-main">
        <AnalyticsPanel
          accent="#14532d"
          subtitle="Perjalanan belajar Anda"
          slides={[
            { key: 'progres', label: 'Progres', title: 'Progres belajar', content: (
              <div className="rh-split">
                <HeroRing value={ikut ? (selesai.length / ikut) * 100 : 0} label="Kegiatan diselesaikan" sub={`${selesai.length} dari ${ikut} kegiatan`} />
                <HeroBars items={[
                  { label: 'Workshop terdaftar', value: terdaftar.length },
                  { label: 'Dalam waiting list', value: antre.length },
                  { label: 'Workshop selesai', value: selesai.length },
                  { label: 'Sertifikat diperoleh', value: certificates.length },
                ]} />
              </div>
            ) },
            { key: 'sertifikat', label: 'Sertifikat', title: 'Sertifikat terbaru', content: (
              <HeroList max={4} empty="Sertifikat muncul setelah kegiatan selesai dan kehadiran tervalidasi." items={certificates.map(c => ({ key: c.id, title: c.workshop.title, sub: `${c.issuer} · terbit ${c.issued}`, to: `/peserta/sertifikat/${c.id}`, chip: 'Lihat' }))} />
            ) },
            { key: 'rekomendasi', label: 'Rekomendasi', title: 'Kegiatan yang masih membuka pendaftaran', content: (
              <HeroList max={4} empty="Belum ada kegiatan baru yang membuka pendaftaran." items={rekomendasi.map(w => ({ key: w.id, title: w.title, sub: `${w.date} · ${w.quota || w.kind || ''}`, to: `/peserta/workshop/${w.id}`, chip: 'Daftar' }))} />
            ) },
          ]}
        />
        <div className="dash-board-side">
          <ListCard title="Agenda terdekat" to="/peserta/workshop-saya" linkLabel="Workshop Saya" empty={agenda.length ? null : 'Belum ada kegiatan yang Anda ikuti.'}>
            {agenda.slice(0, 3).map(({ reg, w }) => {
              const tgl = tanggalBadge(w.isoDate);
              return (
                <li key={w.id}>
                  <Link to={`/peserta/workshop/${w.id}`} className="dash-item-link">
                    <span className="dash-date-badge"><b>{tgl.hari}</b><small>{tgl.bulan}</small></span>
                    <span className="dash-item-main"><strong>{w.title}</strong><small>{w.time} · {getWorkshopLocation(w, 'short')}</small></span>
                    {bisaPresensi.has(w.id) ? <span className="dash-badge dash-badge--good">Presensi</span> : reg.status === 'waiting' ? <span className="dash-badge dash-badge--warning">Antre</span> : null}
                  </Link>
                </li>
              );
            })}
          </ListCard>
          <TaskPanel
            maxItems={2}
            tasks={[{
              key: 'presensi', icon: ClipboardCheck, title: 'Presensi bisa diisi sekarang', unit: 'kegiatan',
              total: presensi.length, items: presensi, doneText: 'belum ada sesi presensi yang dibuka untuk Anda',
              renderItem: w => (
                <Link to={`/peserta/workshop/${w.id}`} className="dash-item-link">
                  <span className="dash-item-main"><strong>{w.title}</strong><small>{w.mode === 'online' ? 'Kode panitia / unggah bukti' : 'Kode presensi & lokasi'}</small></span>
                </Link>
              ),
            }]}
          />
        </div>
      </div>
    </div>
  );
}
