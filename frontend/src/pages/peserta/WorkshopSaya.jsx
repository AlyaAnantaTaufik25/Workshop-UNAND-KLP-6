import { useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Bookmark, CheckCircle2, LayoutList, XCircle, AlertTriangle, CalendarPlus, CalendarDays, Clock, ClipboardCheck, Eye, FileText, MapPin, Star, UserPlus, Users, Zap } from 'lucide-react';
import { getWorkshopLocation } from './data';
import { EmptyState, Modal, Status } from './components';
import OnlineMeetingInfo from './OnlineMeetingInfo';
import { attendanceStates, canCancelRegistration, canSubmitAttendance, getAttendanceState, getRegistrationAvailability, getRegistrationState, isProofAfterEvent, registrationStates, tampilkanSyarat } from './workshopStates';
import { AttendancePanel } from './WorkshopStatePanels';
import SyaratKehadiran from '../../components/SyaratKehadiran';
import WorkshopRegistrationDialog from './WorkshopRegistrationDialog';
import LengkapiFormDialog from './LengkapiFormDialog';
import './rombongan.css';
import { feedbackApi, workshopsApi } from '../../api';
import useApi from '../../hooks/useApi';
import ReviewDialog from './ReviewDialog';
import useCancelClock from './useCancelClock';
import useUrlState from '../../hooks/useUrlState';
import './workshop-saya.css';

const GAYA_STATUS = {
  '': { tone: 'biru', ikon: LayoutList },
  saved: { tone: 'ungu', ikon: Bookmark },
  registered: { tone: 'kuning', ikon: Clock },
  completed: { tone: 'hijau', ikon: CheckCircle2 },
  cancelled: { tone: 'merah', ikon: XCircle },
};

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** Ubin kalender: tanggal, bulan singkat, tahun (dari isoDate; cadangan dari teks tanggal) */
function ubinTanggal(workshop) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(workshop.isoDate || '');
  if (m) return { hari: Number(m[3]), bulan: BULAN[Number(m[2]) - 1], tahun: m[1] };
  const [hari = '-', bulan = '', tahun = ''] = String(workshop.date || '').split(' ');
  return { hari, bulan: bulan.slice(0, 3), tahun };
}

const GRUP = [
  ['aksi', 'Perlu tindakan', 'Isi presensi, daftar, atau lengkapi formulir sekarang.'],
  ['datang', 'Akan datang', 'Kegiatan yang sudah Anda daftar dan belum berlangsung.'],
  ['completed', 'Selesai', 'Riwayat kegiatan yang sudah berakhir.'],
  ['cancelled', 'Dibatalkan', 'Pendaftaran atau kegiatan yang dibatalkan.'],
];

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
    { label: 'Terdaftar', status: 'registered' },
    { label: 'Selesai', status: 'completed' },
    { label: 'Dibatalkan', status: 'cancelled' },
  ];
  const jumlahStatus = st => entries.filter(entry => entry.status === st).length;
  const tabStatus = [
    { label: 'Semua', status: '', n: entries.length },
    ...(jumlahStatus('saved') ? [{ label: 'Belum terdaftar', status: 'saved', n: jumlahStatus('saved') }] : []),
    ...counts.map(item => ({ ...item, n: jumlahStatus(item.status) })),
  ];
  // Pengelompokan tampilan "Semua": perlu tindakan → akan datang → selesai → dibatalkan
  const grupDari = item => (item.status === 'cancelled' ? 'cancelled' : item.status === 'completed' ? 'completed'
    : actionable(item) || (item.registration?.formBelumLengkap && item.registration?.status === 'registered') ? 'aksi' : 'datang');
  const urutTanggal = (a, b) => (a.workshop.isoDate || '').localeCompare(b.workshop.isoDate || '');
  const kelompok = filter
    ? [[null, filtered]]
    : GRUP.map(([key, judul, ket]) => [{ key, judul, ket }, filtered.filter(item => grupDari(item) === key)
      .sort((a, b) => (key === 'completed' || key === 'cancelled' ? urutTanggal(b, a) : urutTanggal(a, b)))])
      .filter(([, items]) => items.length);
  const startRegistration = (id, action = 'register') => setRegistrationAction({ id, action });

  return <div className="peserta-stack ws">
    <section className="peserta-intro">
      <h2>Workshop dan kegiatan Anda</h2>
      <p>Pantau kegiatan yang Anda ikuti, lengkapi formulir, dan isi presensi sesuai jadwal.</p>
    </section>
    <section className="ws-ringkas" aria-label="Filter status workshop">
      {tabStatus.map(t => {
        const g = GAYA_STATUS[t.status] || GAYA_STATUS[''];
        const aktif = filter === t.status;
        return (
          <button key={t.status || 'semua'} type="button" aria-pressed={aktif}
            className={`mitra-stat-box tone-${g.tone}${aktif ? ' is-aktif' : ''}`}
            title={t.status ? `Tampilkan workshop: ${t.label}` : 'Tampilkan semua workshop'}
            onClick={() => setFilter(t.status && aktif ? '' : t.status)}>
            <div className="mitra-stat-top">
              <p className="mitra-stat-title">{t.status ? t.label : 'Semua Workshop'}</p>
              <div className="mitra-stat-icon"><g.ikon size={18} aria-hidden="true" /></div>
            </div>
            <p className="mitra-stat-val">{t.n}</p>
          </button>
        );
      })}
    </section>
    <div className="ws-bar">
      <span className="ws-bar-info">
        Menampilkan <b>{filtered.length}</b> workshop{filter ? <> · {(tabStatus.find(t => t.status === filter) || {}).label}</> : null}
      </span>
      <div className="ws-mode" role="radiogroup" aria-label="Mode workshop">
        {[['', 'Semua mode'], ['online', 'Online'], ['offline', 'Offline']].map(([v, label]) => (
          <button key={v || 'semua'} type="button" role="radio" aria-checked={mode === v} className={mode === v ? 'is-aktif' : ''} onClick={() => setMode(v)}>{label}</button>
        ))}
      </div>
    </div>
    {filtered.length ? kelompok.map(([grup, items]) => <section className="ws-grup" key={grup?.key || 'semua'} aria-label={grup?.judul || 'Daftar workshop'}>
      {grup && <header className={`ws-grup-head ws-grup-head--${grup.key}`}><h3>{grup.key === 'aksi' && <Zap size={16} />}{grup.judul}<span>{items.length}</span></h3><p>{grup.ket}</p></header>}
      <div className="ws-list">{items.map(({ workshop, registration, status }) => {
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
      const tgl = ubinTanggal(workshop);
      return <article className={`ws-kartu ws-kartu--${status}${canAttend || canRegister ? ' is-aksi' : ''}`} key={workshop.id} aria-label={workshop.title}>
        <div className="ws-ubin" aria-hidden="true"><span className="ws-ubin-bulan">{tgl.bulan}</span><strong>{tgl.hari}</strong><small>{tgl.tahun}</small></div>
        <div className="ws-isi">
          <div className="ws-copy">
            <div className="ws-label">
              <span className={`ws-mode-label ws-mode-label--${workshop.mode === 'online' ? 'online' : 'offline'}`}>{workshop.mode === 'online' ? 'Online' : 'Offline'}</span>
              {status === 'saved' && <Status tone="gray">Belum terdaftar</Status>}
              <Status tone={state.tone}>{state.label}</Status>
              {showAttendance && <Status tone={attendanceState.tone}>{attendanceState.label}</Status>}
            </div>
            <h3><Link to={`/peserta/workshop/${workshop.id}`} state={{ from: 'workshop-saya' }}>{workshop.title}</Link></h3>
            <ul className="ws-meta">
              <li><CalendarDays size={14} />{workshop.date}</li>
              <li><Clock size={14} />{workshop.time}</li>
              <li><MapPin size={14} />{getWorkshopLocation(workshop, 'short')}</li>
            </ul>
            {!registration && !workshop.completed && !workshop.cancelled && <p className="peserta-activity-note">{stateKey === 'not-open' ? `Pendaftaran dibuka ${workshop.opens}.` : `Batas pendaftaran ${workshop.deadline}.`}</p>}
            {registration?.rombongan && status !== 'cancelled' && <p className="peserta-rombongan-label"><Users size={14} />Rombongan <strong>{registration.rombongan.nama}</strong>{registration.rombongan.sayaKetua ? ' · Anda ketua' : registration.rombongan.ketua ? ` · didaftarkan oleh ${registration.rombongan.ketua}` : ''}</p>}
            {bisaIsiForm && registration.formBelumLengkap && <div className="peserta-form-banner" role="status"><AlertTriangle size={17} /><div><span>Formulir pendaftaran belum lengkap. Panitia membutuhkan jawaban Anda sebelum kegiatan.</span><button className="peserta-button" onClick={() => setFormTarget(workshop.id)}><FileText size={15} />Lengkapi Formulir</button></div></div>}
            {showAttendance && <OnlineMeetingInfo workshop={workshop} registration={registration} compact />}
          </div>
          <div className="ws-aksi">
            {canRegister ? <button className="peserta-button" onClick={() => startRegistration(workshop.id)}><UserPlus size={16} />{state.action}</button>
              : showAttendance ? <button className={`peserta-button${canAttend ? '' : ' peserta-button--secondary'}`} onClick={() => setAttendanceId(workshop.id)}><ClipboardCheck size={16} />{attendanceAction}</button>
                : <button className="peserta-button peserta-button--secondary" disabled>{stateKey === 'cancelled' ? availability.action : state.action}</button>}
            <Link className="peserta-button peserta-button--secondary" to={`/peserta/workshop/${workshop.id}`} state={{ from: 'workshop-saya' }}><Eye size={16} />Detail</Link>
            {registration?.status === 'registered' && !workshop.completed && !workshop.cancelled ? <a className="peserta-button peserta-button--secondary" href={workshopsApi.calendarUrl(workshop.id)} download title="Unduh berkas kalender (.ics) untuk Google Calendar, Outlook, atau ponsel"><CalendarPlus size={16} />Kalender</a> : null}
            {bisaIsiForm && !registration.formBelumLengkap && <button className="peserta-button peserta-button--secondary" onClick={() => setFormTarget(workshop.id)} title="Lihat atau ubah jawaban formulir pendaftaran"><FileText size={16} />Jawaban Form</button>}
            {eligible.has(workshop.id) && (reviewOf(workshop.id)
              ? <button className="peserta-button peserta-button--secondary" onClick={() => setReviewTarget(workshop)} title="Ubah ulasan Anda"><Star size={16} fill="#f2c33a" color="#c99210" />Ulasan {reviewOf(workshop.id).rating}★</button>
              : <button className="peserta-button peserta-button--secondary" onClick={() => setReviewTarget(workshop)}><Star size={16} />Beri Ulasan</button>)}
            {canCancelRegistration(workshop, stateKey, now) && <button className="peserta-text-button peserta-text-button--danger" onClick={() => startRegistration(workshop.id, 'cancel')}>Batalkan</button>}
          </div>
        </div>
      </article>;
    })}</div></section>) : <EmptyState icon={CalendarDays} title={entries.length ? 'Tidak ada workshop dengan filter ini' : 'Belum ada workshop yang diikuti'} action={entries.length ? <button className="peserta-button peserta-button--secondary" onClick={() => { setFilter(''); setMode(''); }}>Tampilkan Semua</button> : <Link className="peserta-button" to="/peserta/cari-workshop">Cari Workshop</Link>}>{entries.length ? 'Pilih status atau mode lain untuk melihat kegiatan Anda.' : 'Temukan kegiatan yang sesuai dengan minat Anda.'}</EmptyState>}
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
