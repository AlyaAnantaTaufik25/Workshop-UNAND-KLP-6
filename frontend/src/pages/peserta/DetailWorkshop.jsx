import { useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, MapPin, SearchX } from 'lucide-react';
import { getWorkshopImage, getWorkshopLocation, handleWorkshopImageError, initials } from './data';
import { EmptyState } from './components';
import OnlineMeetingInfo from './OnlineMeetingInfo';
import { getRegistrationState } from './workshopStates';
import { RegistrationPanel } from './WorkshopStatePanels';
import WorkshopRegistrationDialog from './WorkshopRegistrationDialog';
import RombonganDialog from './RombonganDialog';
import LengkapiFormDialog from './LengkapiFormDialog';
import './rombongan.css';

export default function DetailWorkshop() {
  const { id } = useParams();
  const { workshops, registrations } = useOutletContext();
  const location = useLocation();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null);
  const workshop = workshops.find(item => item.id === id);
  const registration = registrations.find(item => item.workshopId === id);
  const backTo = location.state?.from === 'workshop-saya' ? '/peserta/workshop-saya' : '/peserta/cari-workshop';
  if (!workshop) return <EmptyState icon={SearchX} title="Workshop tidak ditemukan" action={<Link to="/peserta/cari-workshop" className="peserta-button">Cari Workshop</Link>}>Kegiatan ini tidak tersedia.</EmptyState>;
  const state = getRegistrationState(workshop, registration);
  const openDialog = value => setDialog(value);

  return <div className="peserta-stack">
    <Link className="peserta-back-link" to={backTo}><ArrowLeft size={16} />{backTo.endsWith('workshop-saya') ? 'Kembali ke workshop saya' : 'Kembali ke pencarian'}</Link>
    <div className="peserta-detail-layout">
      <div className="peserta-detail-main">
        <section className="peserta-detail-hero"><div><div className="peserta-detail-tags"><span className="peserta-tag">{workshop.theme}</span></div><h2>{workshop.title}</h2><p>{workshop.description}</p><div className="peserta-hero-meta"><span><CalendarDays size={20} />{workshop.date}, {workshop.time.split(' - ')[0]} WIB</span><span><MapPin size={20} />{getWorkshopLocation(workshop, 'short')}</span></div><img className="peserta-detail-poster" src={getWorkshopImage(workshop)} alt={`Poster ${workshop.title}`} loading="lazy" onError={handleWorkshopImageError} />{!workshop.cancelled && registration?.status !== 'cancelled' && <OnlineMeetingInfo workshop={workshop} registration={registration} />}</div></section>
        <section className="peserta-detail-copy"><h3>Tentang workshop</h3><p>{workshop.about}</p><h3>Yang akan Anda dapatkan</h3><ul><li>Materi dan studi kasus praktis</li><li>Sertifikat elektronik setelah kehadiran valid</li><li>Kesempatan diskusi dengan pemateri</li></ul><h3>Target peserta</h3><p>{workshop.target}</p>{workshop.jumlahSesi > 1 && <><h3>Jadwal sesi</h3><ol className="peserta-sesi-list">{workshop.jadwalSesi.map(x => <li key={x.tanggal}><strong>Sesi {x.ke}</strong><span>{new Date(`${x.tanggal}T12:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })} · {x.mulai || '—'}–{x.selesai || '—'} WIB</span>{x.judul && <em>{x.judul}</em>}</li>)}</ol></>}</section>
      </div>
      <aside className="peserta-detail-side">
        <div className="peserta-registration-sidebar"><RegistrationPanel key={id} workshop={workshop} state={state} registration={registration} onRegister={() => openDialog('register')} onCancel={() => openDialog('cancel')} onView={() => navigate('/peserta/workshop-saya')} onLengkapi={() => openDialog('form')} onRombongan={() => openDialog('rombongan')} /></div>
        <section className="peserta-speaker"><h3>Pemateri</h3><div className="peserta-person"><span className="peserta-avatar">{workshop.speakerInitials || initials(workshop.speaker)}</span><div><strong>{workshop.speaker}</strong><span>{workshop.speakerRole}</span></div></div><hr /><h3>Mitra kegiatan</h3><p>{workshop.partner}</p><h3>Lokasi</h3><p>{getWorkshopLocation(workshop, 'full')}</p></section>
        {state !== 'registered' && <Link className="peserta-text-button peserta-detail-explore" to="/peserta/cari-workshop">Jelajahi workshop lainnya</Link>}
      </aside>
    </div>
    {dialog === 'rombongan' && <RombonganDialog workshop={workshop} sudahTerdaftar={['registered', 'completed'].includes(registration?.status)} onClose={() => setDialog(null)} />}
    {dialog === 'form' && <LengkapiFormDialog workshop={workshop} registration={registration} onClose={() => setDialog(null)} />}
    {['register', 'cancel'].includes(dialog) && <WorkshopRegistrationDialog key={dialog} workshop={workshop} registration={registration} action={dialog} onClose={() => setDialog(null)} onSuccess={() => { if (dialog === 'register') navigate('/peserta/workshop-saya'); }} />}
  </div>;
}
