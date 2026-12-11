import AvatarFace from '../../components/Avatar';
import { Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Home, Briefcase, Handshake, MapPin, Users, FileText, BarChart3, ChevronDown, MessageSquareWarning } from 'lucide-react';
import { useCurrentUser } from '../../context/AuthContext';
import useNotifications from '../../hooks/useNotifications';
import './humas.css';
import '../../components/tabel-rapi.css';
import { useMobileNav } from '../../components/MobileNav';
import Sidebar from '../../components/Sidebar';
import { PageLoader } from '../../components/RequireRole';
import useTopbar from '../../hooks/useTopbar';
import NotifikasiMenu from '../../components/NotifikasiMenu';
import TopbarClock from '../../components/TopbarClock';
import { useProfileHover } from '../../components/ProfileHoverCard';

const SECTIONS = [
  { items: [{ to: '/humas/ringkasan', label: 'Dashboard', icon: Home }] },
  { title: 'Kelola', items: [
    { to: '/humas/kelola-kegiatan', label: 'Kegiatan', icon: Briefcase, badge: t => t.presensiMenunggu?.total },
    { to: '/humas/kelola-mitra', label: 'Mitra', icon: Handshake },
    { to: '/humas/kelola-gedung', label: 'Gedung & Ruangan', icon: MapPin },
    { to: '/humas/kelola-pengguna', label: 'Pengguna', icon: Users },
    { to: '/humas/keluhan', label: 'Keluhan', icon: MessageSquareWarning, badge: t => t.keluhanBaru?.total },
  ] },
  { title: 'Sertifikat', items: [
    { to: '/humas/template-sertifikat', label: 'Kelola Template', icon: FileText },
  ] },
  { title: 'Analitik', items: [
    { to: '/humas/laporan', label: 'Laporan', icon: BarChart3 },
  ] },
];



const pageTitles = {
  '/humas/ringkasan':            'Dashboard',
  '/humas/kelola-kegiatan':      'Kelola Kegiatan',
  '/humas/kelola-mitra':         'Kelola Mitra',
  '/humas/kelola-gedung':        'Kelola Gedung & Ruangan',
  '/humas/kelola-pengguna':      'Kelola Pengguna',
  '/humas/template-sertifikat':  'Kelola Template',
  '/humas/laporan':              'Laporan',
  '/humas/keluhan':              'Keluhan Pengguna',
  '/humas/profil':               'Profil',
};

export default function LayoutHumas() {
  // Navigasi sidebar untuk layar kecil
  const { navClass, toggle: navToggle, overlay: navOverlay } = useMobileNav();
  const navigate = useNavigate();
  const location = useLocation();
  const currentHumas = useCurrentUser();
  const { hoverProps, hoverCard } = useProfileHover({ user: currentHumas });
  const { items: notifikasiData, unread: unreadCount, markRead } = useNotifications();


  const pageTitle =
    pageTitles[location.pathname] ??
    Object.entries(pageTitles).find(([k]) => location.pathname.startsWith(k))?.[1] ??
    'Dashboard';
  useTopbar(pageTitle, unreadCount);


  return (
    <div className={`app-layout role-humas${navClass}`}>
      {navOverlay}

      {/* ── SIDEBAR ── */}
      <Sidebar className="sidebar" ariaLabel="Navigasi Humas" portal="Humas" sections={SECTIONS} />

      {/* ── MAIN CONTENT AREA ── */}
      <div className="main-content">

        {/* Top Header */}
        <header className="top-header">
          <div className="top-header-left">
            {navToggle}
            
            <TopbarClock />
          </div>

          <div className="top-header-right">
            {/* Notifikasi (komponen seragam semua peran) */}
            <NotifikasiMenu items={notifikasiData} unread={unreadCount} markRead={markRead} />

            <button
              className="user-profile-btn"
              onClick={() => navigate('/humas/profil')}
              aria-label={`Profil ${currentHumas.nama}`}
              {...hoverProps}
            >
              <div className="user-avatar"><AvatarFace user={currentHumas} /></div>
              <div className="user-info">
                <span className="user-name">{currentHumas.nama}</span>
                <span className="user-role">{currentHumas.role}</span>
              </div>
              <ChevronDown size={14} className="user-chevron" />
            </button>
            {hoverCard}
          </div>
        </header>

        {/* Page Content */}
        <main className="content-container">
          <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
        </main>
      </div>

    </div>
  );
}
