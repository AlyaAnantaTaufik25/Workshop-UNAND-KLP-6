import AvatarFace from '../../components/Avatar';
import { useCallback, useEffect, useRef, useState, Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Award, CalendarDays, House, Menu, Search, User } from 'lucide-react';
import { initials } from './data';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { useAuth } from '../../context/AuthContext';
import { attendanceApi, certificatesApi, readFileAsDataUrl, registrationsApi, workshopsApi } from '../../api';
import './peserta.css';
import './workshopStates.css';
import './sertifikat.css';
import { toast } from '../../components/Dialog';
import useAutoRefresh from '../../hooks/useAutoRefresh';
import useNotifications from '../../hooks/useNotifications';
import Sidebar from '../../components/Sidebar';
import useOnChange from '../../hooks/useOnChange';
import useTopbar from '../../hooks/useTopbar';
import { subscribeChanges } from '../../api/realtime';
import NotifikasiMenu from '../../components/NotifikasiMenu';
import TopbarClock from '../../components/TopbarClock';
import { useProfileHover } from '../../components/ProfileHoverCard';

const SECTIONS = [
  { items: [
    { to: '/peserta/beranda', label: 'Dashboard', icon: House },
    { to: '/peserta/cari-workshop', label: 'Cari Workshop', icon: Search, match: ['/peserta/cari-workshop', '/peserta/workshop'] },
  ] },
  { title: 'Kegiatan Saya', items: [
    { to: '/peserta/workshop-saya', label: 'Workshop Saya', icon: CalendarDays },
    { to: '/peserta/sertifikat', label: 'Sertifikat', icon: Award },
  ] },
];

const navItems = [
  { to: '/peserta/beranda', label: 'Dashboard', icon: House },
  { to: '/peserta/cari-workshop', label: 'Cari Workshop', icon: Search },
  { to: '/peserta/workshop-saya', label: 'Workshop Saya', icon: CalendarDays },
  { to: '/peserta/sertifikat', label: 'Sertifikat', icon: Award },
  { to: '/peserta/profil', label: 'Profil', icon: User },
];

// Portal peserta memakai slug sebagai id kegiatan (dipakai di URL & pencocokan pendaftaran)
const toParticipantWorkshop = workshop => ({ ...workshop, id: workshop.slug, dbId: workshop.id });

export default function LayoutPeserta() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef();
  const sidebarRef = useRef();
  const { user, updateProfile } = useAuth();
  const profile = { nama: user?.nama || '', email: user?.email || '', jenis: 'Mahasiswa', telepon: user?.telepon || '', nim: user?.nim || '', prodi: user?.prodi || '' };
  const { hoverProps, hoverCard } = useProfileHover({ user, nama: profile.nama, roleLabel: 'Peserta', inisial: initials(profile.nama) });
  const [workshops, setWorkshops] = useState([]);
  const [registrations, setRegistrations] = useState([]);
  const [issued, setIssued] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Ambil seluruh data peserta dari backend
  const reload = useCallback(async () => {
    try {
      const [ws, regs, certs] = await Promise.all([
        workshopsApi.list(), registrationsApi.my(), certificatesApi.my(),
      ]);
      setWorkshops(ws.map(toParticipantWorkshop));
      setRegistrations(regs);
      setIssued(certs);
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    } finally {
      setLoading(false);
    }
  }, []);
  // oxlint-disable-next-line react/set-state-in-effect -- ambil data dari server (sinkronisasi sistem eksternal)
  useEffect(() => { reload(); }, [reload]);
  useAutoRefresh(reload, { interval: 60000 });
  // Real-time: perubahan oleh panitia (presensi, kuota, sertifikat) langsung terlihat
  useEffect(() => subscribeChanges(() => reload()), [reload]);

  const certificateOriginals = issued
    .map(certificate => ({ ...certificate, workshop: workshops.find(item => item.id === certificate.workshopId) }))
    .filter(certificate => certificate.workshop);
  const certificates = certificateOriginals;
  // Notifikasi server (pendaftaran, pengingat H-1, sertifikat terbit) — real-time via SSE
  const { items: serverNotifications, unread: serverUnread, markRead } = useNotifications({ onNew: reload });
  const totalUnread = serverUnread;
  // Pesan singkat memakai toast global yang seragam dengan portal lain
  const notify = useCallback(text => {
    toast(text, { tone: /belum|gagal|tidak|salah|ditolak/i.test(text) ? 'error' : 'success', duration: 5000 });
  }, []);
  useOnChange(location.pathname, () => setMenuOpen(false));
  useEffect(() => {
    const menuButton = menuButtonRef.current;
    if (!menuOpen) return;
    const sidebar = sidebarRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const buttons = sidebar.querySelectorAll('button, a');
    buttons[0]?.focus();
    const handleKey = event => {
      if (event.key === 'Escape') setMenuOpen(false);
      if (event.key !== 'Tab') return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    sidebar.addEventListener('keydown', handleKey);
    return () => { sidebar.removeEventListener('keydown', handleKey); document.body.style.overflow = previousOverflow; menuButton?.focus(); };
  }, [menuOpen]);

  // ── Aksi peserta (semua tersimpan di database melalui API)
  const saveProfile = async value => {
    try {
      await updateProfile(value);
      return true;
    } catch (err) {
      notify(err.message || 'Profil belum tersimpan.');
      return false;
    }
  };
  // Melempar error agar dialog dapat menampilkan pesan dari server
  const register = async (workshopId, jawaban) => {
    await registrationsApi.register(workshopId, jawaban);
    await reload();
    return true;
  };
  const cancelRegistration = async workshopId => {
    const entry = registrations.find(item => item.workshopId === workshopId);
    if (!entry) throw new Error('Pendaftaran tidak ditemukan.');
    await registrationsApi.cancel(entry.registrationId);
    await reload();
    return true;
  };
  const submitAttendance = async (workshopId, evidence) => {
    if (evidence.method === 'upload') {
      const fileData = await readFileAsDataUrl(evidence.file);
      await attendanceApi.upload({ workshopId, tanggal: evidence.tanggal, fileName: evidence.fileName, fileData });
    } else {
      // Data pendukung anti fake GPS (akurasi & waktu pengambilan titik) diperiksa server
      const loc = evidence.location;
      await attendanceApi.checkIn({
        workshopId, code: evidence.code, latitude: loc?.latitude, longitude: loc?.longitude,
        accuracy: loc?.accuracy, posisiAt: loc?.posisiAt, dikirimAt: Date.now(), sumber: 'web',
      });
    }
    await reload();
    return true;
  };
  const pageTitle = location.pathname.startsWith('/peserta/sertifikat') ? 'Sertifikat' : location.pathname.includes('/workshop/') ? 'Detail Workshop' : navItems.find(item => location.pathname === item.to)?.label || 'Cari Workshop';
  useTopbar(pageTitle, totalUnread);

  return <div className="peserta-shell">
    <a className="peserta-skip" href="#peserta-content">Ke konten utama</a>
    {menuOpen && <button className="peserta-overlay" aria-label="Tutup navigasi" tabIndex={-1} onClick={() => setMenuOpen(false)} />}
    <Sidebar asideRef={sidebarRef} id="peserta-navigation" className={`peserta-sidebar${menuOpen ? ' is-open' : ''}`} ariaLabel="Navigasi peserta" portal="Peserta" sections={SECTIONS} onClose={() => setMenuOpen(false)} />
    <div className="peserta-main">
      <header className="peserta-topbar">
        <div className="peserta-title-wrap"><button ref={menuButtonRef} className="peserta-menu-button peserta-icon-button" aria-label="Buka navigasi" title="Buka navigasi" aria-expanded={menuOpen} aria-controls="peserta-navigation" onClick={() => setMenuOpen(true)}><Menu size={22} /></button><div><TopbarClock /></div></div>
        <div className="peserta-top-actions">
          <NotifikasiMenu className="peserta-notifications" items={serverNotifications} unread={totalUnread} markRead={markRead} />
          <NavLink to="/peserta/profil" className="peserta-profile-link" aria-label={`Profil ${profile.nama}`} {...hoverProps}><span className="peserta-avatar"><AvatarFace user={user} inisial={initials(profile.nama)} /></span><div><strong>{profile.nama}</strong><span>Peserta</span></div></NavLink>
          {hoverCard}
        </div>
      </header>
      <main id="peserta-content" className="peserta-content">{loading ? <PageLoader variant={location.pathname.endsWith('/beranda') ? 'dashboard' : 'list'} /> : loadError && !workshops.length ? <ErrorNotice error={loadError} onRetry={() => { setLoading(true); reload(); }} /> : <Suspense fallback={<PageLoader />}><Outlet context={{ profile, saveProfile, workshops, registrations, certificates, certificateOriginals, register, cancelRegistration, submitAttendance, notify, reload }} /></Suspense>}</main>
    </div>
  </div>;
}
