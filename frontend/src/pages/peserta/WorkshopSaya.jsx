import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarCheck, CalendarPlus, CalendarDays, CalendarX, Check, ClipboardCheck, FileText, Star, UserPlus, Users } from 'lucide-react';
import { getWorkshopLocation } from './data';
import { EmptyState, Modal, Status } from './components';
import OnlineMeetingInfo from './OnlineMeetingInfo';
import { attendanceStates, canCancelRegistration, canSubmitAttendance, getAttendanceState, getRegistrationAvailability, getRegistrationState, isProofAfterEvent, registrationStates, tampilkanSyarat } from './workshopStates';
import { AttendancePanel } from './WorkshopStatePanels';
import SyaratKehadiran from '../../components/SyaratKehadiran';
import WorkshopRegistrationDialog from './WorkshopRegistrationDialog';
import LengkapiFormDialog from './LengkapiFormDialog';
import './rombongan.css';
import Select from '../../components/Select';
import { feedbackApi, workshopsApi } from '../../api';
import useApi from '../../hooks/useApi';
import ReviewDialog from './ReviewDialog';
import useCancelClock from './useCancelClock';
import useUrlState from '../../hooks/useUrlState';

export default function WorkshopSaya() {
  const { workshops, registrations, submitAttendance, notify } = useOutletContext();
  // Tombol "Batalkan" hilang otomatis begitu batas H-24 jam terlewati, tanpa muat ulang halaman
  const now = useCancelClock(workshops.map(w => w.batasPembatalan));
  // Tautan dari QR panitia: ?presensi=<slug>&kode=<KODE> langsung membuka form presensi
  const [params, setParams] = useSearchParams();
  const qrCode = params.get('kode') || '';
  const [attendanceId, setAttendanceIdState] = useState(() => params.get('presensi'));
  const setAttendanceId = value => {
    setAttendanceIdState(value);
    if (!value && (params.has('presensi') || params.has('kode'))) {
      const next = new URLSearchParams(params); next.delete('presensi'); next.delete('kode');
      setParams(next, { replace: true });
    }
  };
  const [registrationAction, setRegistrationAction] = useState(null);
  // Ulasan kegiatan (opsional): kegiatan yang boleh diulas & ulasan yang sudah ada
  const reviewsApi = useApi(() => feedbackApi.myReviews(), [], { reviews: [], eligible: [] });
  const eligible = new Set(reviewsApi.data?.eligible || []);
  const reviewOf = id => (reviewsApi.data?.reviews || []).find(r => r.workshopId === id);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [formTarget, setFormTarget] = useState(null);
  const formWorkshop = workshops.find(item => item.id === formTarget);
  // Kaki popup presensi: tombol "Kirim Presensi" dirender ke sini (sejajar tombol Tutup)
  const [modalFooter, setModalFooter] = useState(null);
  const [filter, setFilter] = useUrlState('filter');
  const [mode, setMode] = useUrlState('mode');
  const selected = workshops.find(item => item.id === attendanceId);
  const selectedRegistration = registrations.find(item => item.workshopId === attendanceId);
  const registrationWorkshop = workshops.find(item => item.id === registrationAction?.id);
  const entries = workshops.flatMap(workshop => {
    const registration = registrations.find(item => item.workshopId === workshop.id);
    if (!registration && !workshop.saved) return [];
    const status = workshop.cancelled || registration?.status === 'cancelled' ? 'cancelled'
      : workshop.completed || registration?.status === 'completed' ? 'completed' : registration?.status || 'saved';
    return [{ workshop, registration, status }];
  });
  const actionable = ({ workshop, registration }) => canSubmitAttendance(workshop, registration)
    || (registrationStates[getRegistrationState(workshop, registration)].canRegister && registrationStates[getRegistrationAvailability(workshop)].canRegister);
  entries.sort((first, second) => Number(Boolean(actionable(second))) - Number(Boolean(actionable(first))));
  const filtered = entries.filter(item => (!filter || item.status === filter) && (!mode || item.workshop.mode === mode));
  const counts = [
    { label: 'Terdaftar', status: 'registered', tone: 'green', icon: CalendarCheck },
    { label: 'Selesai', status: 'completed', tone: 'blue', icon: Check },
    { label: 'Dibatalkan', status: 'cancelled', tone: 'gray', icon: CalendarX },
  ];
  const startRegistration = (id, action = 'register') => setRegistrationAction({ id, action });

  return <div className="peserta-stack">
    <section className="peserta-intro">
      <h2>Workshop dan kegiatan Anda</h2>
      <p>Daftar workshop yang Anda ikuti, lengkapi formulir, dan isi presensi sesuai jadwal kegiatan.</p>
    </section>
    <div className="peserta-stat-grid">{counts.map(item => <button key={item.status} className={`peserta-stat peserta-stat--${item.tone}${filter === item.status ? ' is-selected' : ''}`} aria-pressed={filter === item.status} onClick={() => setFilter(filter === item.status ? '' : item.status)}><i className="peserta-stat-icon" aria-hidden="true"><item.icon size={18} /></i><span>{item.label}</span><strong>{entries.filter(entry => entry.status === item.status).length}</strong></button>)}</div>
    <div className="peserta-section-line peserta-my-workshop-heading">
      <h2>Daftar workshop <span className="peserta-count" aria-live="polite">{filtered.length}</span></h2>
      <div className="peserta-workshop-filters">
        <label className="peserta-status-filter"><span className="peserta-sr-only" id="my-workshop-mode">Mode workshop saya</span><Select aria-labelledby="my-workshop-mode" value={mode} onChange={event => setMode(event.target.value)}><option value="">Semua mode</option><option value="online">Online</option><option value="offline">Offline</option></Select></label>
        <label className="peserta-status-filter"><span className="peserta-sr-only" id="my-workshop-status">Filter status workshop saya</span><Select aria-labelledby="my-workshop-status" value={filter} onChange={event => setFilter(event.target.value)}><option value="">Semua status</option><option value="saved">Belum terdaftar</option>{counts.map(item => <option key={item.status} value={item.status}>{item.label}</option>)}</Select></label>
      </div>
    </div>
    {filtered.length ? <div className="peserta-list-cards">{filtered.map(({ workshop, registration, status }) => {
      const stateKey = getRegistrationState(workshop, registration);
      const state = registrationStates[stateKey];
      const availability = registrationStates[getRegistrationAvailability(workshop)];
      const attendanceKey = getAttendanceState(workshop, registration);
      const attendanceState = attendanceStates[attendanceKey];
      const canRegister = state.canRegister && availability.canRegister;
      const canAttend = canSubmitAttendance(workshop, registration);
      const showAttendance = registration && status !== 'cancelled';
      const bisaIsiForm = Boolean(workshop.formPendaftaran?.length) && registration?.status === 'registered' && !workshop.completed && !workshop.cancelled;
      const attendanceAction = canAttend ? attendanceKey === 'rejected' ? 'Perbaiki Presensi' : isProofAfterEvent(workshop) ? 'Isi Absensi' : workshop.mode === 'online' ? 'Absen Online' : 'Absen Offline' : 'Status Presensi';
      return <article className="peserta-activity" key={workshop.id} aria-label={workshop.title}>
        <div className={`peserta-datebox${status === 'completed' || status === 'cancelled' ? ' is-muted' : ''}`}>{status === 'completed' ? <Check size={28} /> : <><strong>{workshop.date.split(' ')[0]}</strong><span>{workshop.date.split(' ')[1].toUpperCase()}</span></>}</div>
        <div className="peserta-activity-main">
          <div className="peserta-activity-copy">
            <div className="peserta-activity-status">
              <span className="peserta-mode-label">{workshop.mode === 'online' ? 'Online' : 'Offline'}</span>
              {status === 'saved' && <Status tone="gray">Belum terdaftar</Status>}
              <Status tone={state.tone}>{state.label}</Status>
              {showAttendance && <Status tone={attendanceState.tone}>{attendanceState.label}</Status>}
            </div>
            <h3>{workshop.title}</h3>
            <p>{workshop.date} &middot; {workshop.time} &middot; {getWorkshopLocation(workshop, 'short')}</p>
            {!registration && !workshop.completed && !workshop.cancelled && <p className="peserta-activity-note">{stateKey === 'not-open' ? `Pendaftaran dibuka ${workshop.opens}.` : `Batas pendaftaran ${workshop.deadline}.`}</p>}
            {registration?.rombongan && status !== 'cancelled' && <p className="peserta-rombongan-label"><Users size={14} />Rombongan <strong>{registration.rombongan.nama}</strong>{registration.rombongan.sayaKetua ? ' · Anda ketua' : registration.rombongan.ketua ? ` · didaftarkan oleh ${registration.rombongan.ketua}` : ''}</p>}
            {bisaIsiForm && registration.formBelumLengkap && <div className="peserta-form-banner" role="status"><AlertTriangle size={17} /><div><span>Formulir pendaftaran belum lengkap. Panitia membutuhkan jawaban Anda sebelum kegiatan.</span><button className="peserta-button" onClick={() => setFormTarget(workshop.id)}><FileText size={15} />Lengkapi Formulir</button></div></div>}
            {showAttendance && <OnlineMeetingInfo workshop={workshop} registration={registration} compact />}
          </div>
          <div className="peserta-row-actions">
            {canRegister ? <button className="peserta-button" onClick={() => startRegistration(workshop.id)}><UserPlus size={16} />{state.action}</button>
              : showAttendance ? <button className={`peserta-button${canAttend ? '' : ' peserta-button--secondary'}`} onClick={() => setAttendanceId(workshop.id)}><ClipboardCheck size={16} />{attendanceAction}</button>
                : <button className="peserta-button peserta-button--secondary" disabled>{stateKey === 'cancelled' ? availability.action : state.action}</button>}
            <Link className="peserta-button peserta-button--secondary" to={`/peserta/workshop/${workshop.id}`} state={{ from: 'workshop-saya' }}>Detail</Link>
            {registration?.status === 'registered' && !workshop.completed && !workshop.cancelled ? <a className="peserta-button peserta-button--secondary" href={workshopsApi.calendarUrl(workshop.id)} download title="Unduh berkas kalender (.ics) untuk Google Calendar, Outlook, atau ponsel"><CalendarPlus size={16} />Kalender</a> : null}
            {bisaIsiForm && !registration.formBelumLengkap && <button className="peserta-button peserta-button--secondary" onClick={() => setFormTarget(workshop.id)} title="Lihat atau ubah jawaban formulir pendaftaran"><FileText size={16} />Jawaban Form</button>}
            {eligible.has(workshop.id) && (reviewOf(workshop.id)
              ? <button className="peserta-button peserta-button--secondary" onClick={() => setReviewTarget(workshop)} title="Ubah ulasan Anda"><Star size={16} fill="#f2c33a" color="#c99210" />Ulasan {reviewOf(workshop.id).rating}★</button>
              : <button className="peserta-button peserta-button--secondary" onClick={() => setReviewTarget(workshop)}><Star size={16} />Beri Ulasan</button>)}
            {canCancelRegistration(workshop, stateKey, now) && <button className="peserta-text-button peserta-text-button--danger" onClick={() => startRegistration(workshop.id, 'cancel')}>Batalkan</button>}
          </div>
        </div>
      </article>;
    })}</div> : <EmptyState icon={CalendarDays} title={entries.length ? 'Tidak ada workshop dengan filter ini' : 'Belum ada workshop yang diikuti'} action={entries.length ? <button className="peserta-button peserta-button--secondary" onClick={() => { setFilter(''); setMode(''); }}>Tampilkan Semua</button> : <Link className="peserta-button" to="/peserta/cari-workshop">Cari Workshop</Link>}>{entries.length ? 'Pilih status atau mode lain untuk melihat kegiatan Anda.' : 'Temukan kegiatan yang sesuai dengan minat Anda.'}</EmptyState>}
    {formWorkshop && <LengkapiFormDialog key={formWorkshop.id} workshop={formWorkshop} registration={registrations.find(item => item.workshopId === formWorkshop.id)} onClose={() => setFormTarget(null)} />}
    {reviewTarget && <ReviewDialog workshop={reviewTarget} review={reviewOf(reviewTarget.id)} notify={notify} onClose={() => setReviewTarget(null)} onSaved={() => reviewsApi.reload()} />}
    {registrationWorkshop && <WorkshopRegistrationDialog key={`${registrationWorkshop.id}-${registrationAction.action}`} workshop={registrationWorkshop} registration={registrations.find(item => item.workshopId === registrationWorkshop.id)} action={registrationAction.action} onClose={() => setRegistrationAction(null)} />}
    {selected && <Modal title="Presensi Workshop" wide onClose={() => setAttendanceId(null)}><div className="peserta-modal-body"><h3>{selected.title}</h3><p>{selected.time} &middot; {getWorkshopLocation(selected)}</p>{tampilkanSyarat(selectedRegistration) && <SyaratKehadiran kehadiran={selectedRegistration.kehadiran} variant="penuh" />}<AttendancePanel key={selected.id} workshop={selected} state={getAttendanceState(selected, selectedRegistration)} attendance={selectedRegistration?.attendance} initialCode={selected.id === params.get('presensi') ? qrCode : ''} actionsTarget={modalFooter} onSubmit={async evidence => {
      const success = await submitAttendance(selected.id, evidence);
      if (success) notify(evidence.method === 'upload' ? 'Bukti presensi terkirim. Status menunggu verifikasi panitia.' : 'Presensi berhasil. Kehadiran Anda tervalidasi.');
      return success;
    }} /></div><footer ref={setModalFooter}><button type="button" className="peserta-button peserta-button--secondary" onClick={() => setAttendanceId(null)}>Tutup</button></footer></Modal>}
  </div>;
}
