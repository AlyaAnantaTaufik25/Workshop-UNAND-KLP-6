import { useCallback, useId, useRef, useState } from 'react';
import konfeti from '../../utils/konfeti';
import { createPortal } from 'react-dom';
import QrScanner from '../../components/QrScanner';
import { workshopsApi } from '../../api';
import { AlertCircle, AlertTriangle, CalendarPlus, FileText, Check, CheckCircle2, ClipboardCheck, Clock3, FileImage, LoaderCircle, LockKeyhole, MapPin, QrCode, Upload, Users, XCircle } from 'lucide-react';
import BuktiPresensi from '../../components/BuktiPresensi';
import { Status } from './components';
import useCancelClock from './useCancelClock';
import SyaratKehadiran from '../../components/SyaratKehadiran';
import { attendanceStates, canCancelRegistration, getRegistrationAvailability, isProofAfterEvent, registrationStates, sesiOnlineBelumHadir, tampilkanSyarat } from './workshopStates';

export function StateMessage({ state, title, children }) {
  const Icon = state.tone === 'red' ? AlertCircle : state.tone === 'amber' ? Clock3 : state.tone === 'green' ? CheckCircle2 : LockKeyhole;
  return <div className={`peserta-state-message peserta-state-message--${state.tone}`} role="status">
    <span className="peserta-state-icon"><Icon size={24} /></span>
    <div><Status tone={state.tone}>{state.label}</Status><h3>{title || state.title}</h3><p>{children || state.description}</p></div>
  </div>;
}

export function RegistrationPanel({ workshop, state: stateKey, registration, onRegister, onCancel, onView, onLengkapi, error }) {
  const state = registrationStates[stateKey];
  const availability = registrationStates[getRegistrationAvailability(workshop)];
  const canRegister = state.canRegister && (stateKey !== 'cancelled' || availability.canRegister);
  const now = useCancelClock([workshop.batasPembatalan]);
  const canCancel = canCancelRegistration(workshop, stateKey, now);
  const batasBatal = workshop.batasPembatalan;
  const hasQuota = Number.isFinite(workshop.capacity) && !['completed', 'event-cancelled'].includes(stateKey);
  return <section className="peserta-registration-panel" aria-label="Status pendaftaran">
    <StateMessage state={state} />
    {hasQuota && <div className="peserta-seat-info"><div><span><Users size={16} />Sisa kuota</span><strong>{workshop.remaining} <small>/ {workshop.capacity} kursi</small></strong></div><progress max={workshop.capacity} value={workshop.capacity - workshop.remaining} aria-label="Kuota terisi" /><p>{stateKey === 'not-open' ? `Dibuka ${workshop.opens || 'sesuai jadwal panitia'}` : `Batas pendaftaran ${workshop.deadline}`}</p></div>}
    {['registered', 'completed'].includes(stateKey) && tampilkanSyarat(registration) && <SyaratKehadiran kehadiran={registration.kehadiran} variant="penuh" />}
    {onLengkapi && registration?.formBelumLengkap && stateKey === 'registered' && <div className="peserta-form-banner" role="status"><AlertTriangle size={17} /><div><span>Formulir pendaftaran belum lengkap.</span><button className="peserta-button" onClick={onLengkapi}><FileText size={15} />Lengkapi Formulir</button></div></div>}
    {error && <p className="peserta-inline-error" role="alert"><AlertCircle size={16} />{error}</p>}
    <div className="peserta-panel-actions">
      {canRegister ? <button className="peserta-button" onClick={onRegister}><Check size={17} />{state.action}</button>
        : ['registered', 'completed'].includes(stateKey) ? <button className="peserta-button" onClick={onView}>{state.action}</button>
          : <button className="peserta-button" disabled><LockKeyhole size={16} />{stateKey === 'cancelled' ? availability.action : state.action}</button>}
      {stateKey === 'registered' && <a className="peserta-button peserta-button--secondary" href={workshopsApi.calendarUrl(workshop.id)} download><CalendarPlus size={17} />Tambah ke kalender</a>}
      {onLengkapi && !registration?.formBelumLengkap && workshop.formPendaftaran?.length > 0 && stateKey === 'registered' && <button className="peserta-button peserta-button--secondary" onClick={onLengkapi}><FileText size={17} />Jawaban Formulir</button>}
      {canCancel && <button className="peserta-text-button peserta-text-button--danger" onClick={onCancel}>Batalkan pendaftaran</button>}
    </div>
    {stateKey === 'registered' && batasBatal && <p className="peserta-cancel-note">{canCancel
      ? `Pendaftaran dapat dibatalkan hingga ${formatTime(batasBatal)}.`
      : 'Pendaftaran tidak dapat dibatalkan lagi karena kegiatan dimulai kurang dari 24 jam.'}</p>}
  </section>;
}

const formatTime = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Belum tercatat' : new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(date) + ' WIB';
};

export function AttendancePanel({ workshop, state: stateKey, attendance, registration, onSubmit, initialCode = '', actionsTarget = null }) {
  // actionsTarget: elemen kaki popup — tombol kirim dipindah ke sana (gaya form Humas)
  const formId = useId();
  const [code, setCode] = useState(initialCode);
  const [scanning, setScanning] = useState(false);
  const [file, setFile] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [location, setLocation] = useState(null);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [feedbackState, setFeedbackState] = useState(null);
  const onScan = useCallback(({ code: scanned }) => { setCode(scanned); setScanning(false); setFeedbackState(null); }, []);
  const mounted = useRef(true);
  // The form can close while the browser's location prompt is still open.
  const ref = node => { mounted.current = Boolean(node); };
  const state = attendanceStates[feedbackState || stateKey];
  const online = workshop.mode === 'online';
  // Kegiatan online: absensi = form unggah bukti per sesi, dibuka setelah kegiatan dinyatakan selesai
  const afterEvent = isProofAfterEvent(workshop);
  const sesiBelum = online ? sesiOnlineBelumHadir(workshop, registration) : [];
  const [sesiDipilih, setSesiDipilih] = useState('');
  const sesiAktif = sesiBelum.includes(sesiDipilih) ? sesiDipilih : sesiBelum[0] || '';
  const nomorSesi = tanggal => (workshop.buktiOnline?.sesi || []).indexOf(tanggal) + 1;
  const labelTanggal = tanggal => new Date(`${tanggal}T12:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  // Absensi (online & offline) tutup otomatis tepat pada jam selesai kegiatan
  const jamTutup = workshop.mode === 'online'
    ? (workshop.buktiOnline?.dibuka && workshop.buktiOnline?.batas
      ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).format(new Date(workshop.buktiOnline.batas)) + ' WIB'
      : '')
    : (workshop.attendanceState === 'open' && workshop.waktuSelesai ? `${workshop.waktuSelesai.replace(':', '.')} WIB` : '');
  const infoTutup = jamTutup ? ` Absensi ditutup otomatis pukul ${jamTutup}.` : '';
  const canSubmit = state.canSubmit && (workshop.attendanceState === 'open' || afterEvent);

  const checkLocation = () => {
    setError('');
    setLocation(null);
    if (!navigator.geolocation) { setFeedbackState('location-denied'); setError('Browser ini tidak mendukung akses lokasi.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (!mounted.current) return;
      setLocation({ latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy });
      setLocating(false);
      setFeedbackState(null);
    }, failure => {
      if (!mounted.current) return;
      setLocating(false);
      setFeedbackState('location-denied');
      setError(failure.code === 1 ? 'Akses lokasi ditolak. Izinkan lokasi di pengaturan situs.' : 'Lokasi belum ditemukan. Aktifkan GPS dan coba lagi.');
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  };

  const selectFile = event => {
    const selected = event.target.files?.[0];
    setFile(null);
    setError('');
    if (!selected) return;
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(selected.type) || selected.size > 2 * 1024 * 1024 || !selected.size) {
      setError('Pilih JPG, PNG, atau PDF yang tidak kosong, maksimal 2 MB.');
      event.target.value = '';
      return;
    }
    setFile(selected);
  };

  const useUpload = online;
  // Mode uji (diatur Humas): lokasi tidak diperiksa sehingga kode saja sudah cukup
  const tanpaLokasi = Boolean(workshop.abaikanLokasi);
  const ready = agreed && (useUpload ? Boolean(file && sesiAktif) : Boolean(code.trim() && (location || tanpaLokasi)));
  const submit = async event => {
    event.preventDefault();
    if (!ready || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const saved = await onSubmit({ method: useUpload ? 'upload' : online ? 'code' : 'qr-location', ...(useUpload ? { fileName: file.name, file, tanggal: sesiAktif } : { code: code.trim(), location }), submittedAt: new Date().toISOString() });
      if (!saved && mounted.current) { setFeedbackState('error'); setError('Presensi belum tersimpan. Silakan coba kembali.'); }
      if (saved && mounted.current) { setFeedbackState(null); setFile(null); setAgreed(false); }
      // Langsung tercatat hadir (QR offline maupun form bukti online): rayakan
      if (saved) konfeti();
    } catch (failure) {
      // Server mengirim kode state presensi (mis. outside-radius, invalid-code) bila ditolak
      if (mounted.current) { setFeedbackState(failure?.state && attendanceStates[failure.state] ? failure.state : 'error'); setError(failure?.message || 'Terjadi kesalahan saat menyimpan presensi.'); }
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  };

  const submitButton = <button className="peserta-button" type="submit" form={formId} disabled={!ready || submitting}>{submitting ? <LoaderCircle size={17} className="peserta-spin" /> : <Check size={17} />}{submitting ? 'Mengirim…' : stateKey === 'rejected' ? (online ? 'Kirim Ulang Bukti' : 'Kirim Ulang Presensi') : online ? 'Kirim Absensi' : 'Kirim Presensi'}</button>;

  return <section className="peserta-attendance-panel" ref={ref} aria-label="Presensi peserta">
    <div className="peserta-session-heading"><span><ClipboardCheck size={17} />{online && sesiAktif ? `Sesi ${nomorSesi(sesiAktif)} · ${labelTanggal(sesiAktif)}` : `Hari 1 · ${workshop.date}`}</span><span className="peserta-mode-label">{online ? 'Online' : 'Tatap muka'}</span></div>
    <StateMessage state={state} />
    {stateKey === 'rejected' && <div className="peserta-rejection"><XCircle size={18} /><div><strong>Catatan panitia</strong><p>{attendance?.reason || 'Bukti kehadiran belum sesuai. Pastikan identitas dan sesi kegiatan terlihat dengan jelas.'}</p></div></div>}
    {['pending', 'present', 'rejected'].includes(stateKey) && <dl className="peserta-summary"><div><dt>Dikirim pada</dt><dd>{attendance?.submittedAt ? formatTime(attendance.submittedAt) : 'Belum tercatat'}</dd></div><div><dt>Metode</dt><dd>{attendance?.method === 'upload' ? 'Unggah bukti kehadiran' : online ? 'Kode presensi panitia' : 'Kode QR & lokasi'}</dd></div>{attendance?.fileName && <div><dt>Bukti</dt><dd>{attendance.fileUrl ? <BuktiPresensi url={attendance.fileUrl} fileName={attendance.fileName} label={attendance.fileName} waktu={attendance.submittedAt ? formatTime(attendance.submittedAt) : ''} /> : <><FileImage size={15} /> {attendance.fileName}</>}</dd></div>}</dl>}
    {stateKey === 'present' && <div className="peserta-attendance-success"><CheckCircle2 size={19} /><span>Kehadiran sesi ini telah memenuhi validasi panitia.</span></div>}
    {state.canSubmit && !canSubmit && <p className="peserta-registration-note">Sesi sudah ditutup. Hubungi panitia untuk perbaikan presensi.</p>}
    {canSubmit && <form id={formId} className="peserta-attendance-form" onSubmit={submit} aria-busy={submitting}>
      <div className="peserta-method-heading">{useUpload ? <Upload size={19} /> : <QrCode size={19} />}<div><strong>{online ? 'Kegiatan selesai — isi absensi' : 'Kode QR & verifikasi lokasi'}</strong><p>{online ? `Unggah bukti kehadiran untuk sesi yang dipilih, mis. tangkapan layar Zoom/Meet dengan nama Anda terlihat. Absensi langsung tercatat hadir; berkas dapat dilihat panitia.${sesiBelum.length > 1 ? ' Isi satu form untuk setiap sesi yang Anda ikuti.' : ''}` : `Masukkan kode dari QR panitia dan sertakan lokasi Anda saat ini.${infoTutup}`}</p></div></div>
      {online && sesiBelum.length > 1 && <label className="peserta-field"><span>Sesi yang diikuti <span className="req">*</span></span><select value={sesiAktif} onChange={e => setSesiDipilih(e.target.value)} disabled={submitting}>{sesiBelum.map(t => <option key={t} value={t}>Sesi {nomorSesi(t)} · {labelTanggal(t)}</option>)}</select></label>}
      {useUpload ? <label className="peserta-upload"><Upload size={26} /><strong>{file ? file.name : 'Pilih bukti kehadiran'}</strong><span>{file ? `${(file.size / 1024).toFixed(0)} KB · Klik untuk mengganti` : 'JPG, PNG, atau PDF · Maksimal 2 MB'}</span><input type="file" aria-label="Bukti kehadiran" accept="image/jpeg,image/png,application/pdf" onChange={selectFile} disabled={submitting} /></label>
        : <>{scanning && <QrScanner onResult={onScan} onClose={() => setScanning(false)} />}<label className="peserta-field"><span>Kode presensi dari panitia <span className="req">*</span></span><span className="peserta-code-row"><input value={code} onChange={event => { setCode(event.target.value); setFeedbackState(null); }} placeholder={online ? "Ketik kode dari panitia" : "Pindai QR atau ketik kode sesi"} autoComplete="off" maxLength={128} required disabled={submitting} />{!online && <button type="button" className="peserta-button peserta-button--secondary" onClick={() => setScanning(v => !v)} disabled={submitting}><QrCode size={16} />{scanning ? 'Tutup Kamera' : 'Pindai QR'}</button>}</span>{initialCode && code === initialCode && <small className="peserta-field-note">Kode terisi dari QR panitia.</small>}</label>{!online && tanpaLokasi && <p className="peserta-mode-uji"><MapPin size={15} />Mode uji aktif — lokasi tidak diperiksa. Cukup masukkan kode presensi.</p>}{!online && !tanpaLokasi && <div className={`peserta-location-check${location ? ' is-ready' : ''}`}><MapPin size={21} /><div><strong>{location ? 'Lokasi berhasil diperoleh' : 'Sertakan lokasi saat ini'}</strong><p>{location ? 'Koordinat akan disertakan untuk diperiksa panitia.' : 'Aktifkan GPS dan izinkan akses lokasi browser.'}</p></div><button type="button" className="peserta-button peserta-button--secondary" onClick={checkLocation} disabled={locating || submitting}>{locating ? <LoaderCircle className="peserta-spin" size={16} /> : <MapPin size={16} />}{locating ? 'Mencari…' : location ? 'Periksa Ulang' : 'Periksa Lokasi'}</button></div>}</>}
      <label className="peserta-checkbox"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} disabled={submitting} /><span>Saya menyatakan benar-benar mengikuti sesi kegiatan ini.</span></label>
      {error && <p className="peserta-inline-error" role="alert"><AlertCircle size={17} />{error}</p>}
      {!actionsTarget && submitButton}
    </form>}
    {canSubmit && actionsTarget && createPortal(submitButton, actionsTarget)}
  </section>;
}
