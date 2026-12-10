import AvatarFace from '../../components/Avatar';
import { Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { CalendarDays, Award, LayoutDashboard } from 'lucide-react';
import './sekretariat.css';
import '../../components/tabel-rapi.css';
import { usePortalData } from '../../context/PortalData';
import useNotifications from '../../hooks/useNotifications';
import { useMobileNav } from '../../components/MobileNav';
import Sidebar from '../../components/Sidebar';
import { PageLoader } from '../../components/RequireRole';
import useTopbar from '../../hooks/useTopbar';
import NotifikasiMenu from '../../components/NotifikasiMenu';
import TopbarClock from '../../components/TopbarClock';
import { useProfileHover } from '../../components/ProfileHoverCard';

const SECTIONS = [
  { items: [
    { to: '/sekretariat/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/sekretariat/kegiatan', label: 'Kegiatan', icon: CalendarDays },
    { to: '/sekretariat/sertifikat', label: 'Sertifikat', icon: Award, match: ['/sekretariat/sertifikat'] },
  ] },
];


// Maps route path → page title shown in header
const pageTitles = {
  '/sekretariat/dashboard':            'Dashboard',
  '/sekretariat/kegiatan':             'Kegiatan',
  '/sekretariat/sertifikat':           'Sertifikat',
  '/sekretariat/profil':               'Profil',
};

export default function Layout() {
  // Navigasi sidebar untuk layar kecil
  const { navClass, toggle: navToggle, overlay: navOverlay } = useMobileNav();
  const { currentUser } = usePortalData();
  const { hoverProps, hoverCard } = useProfileHover({ user: currentUser });
  const { items: notifications, unread, markRead } = useNotifications();
  const navigate  = useNavigate();
  const location  = useLocation();



  const pageTitle = pageTitles[location.pathname] ??
    Object.entries(pageTitles).find(([k]) => location.pathname.startsWith(k))?.[1] ??
    'Dashboard';
  useTopbar(pageTitle, unread);

  return (
    <div className={`app-layout role-sekretariat${navClass}`}>
      {navOverlay}

      {/* ── SIDEBAR (Selaras dengan Peserta) ── */}
      <Sidebar className="sidebar" ariaLabel="Navigasi Sekretariat Rektor" portal="Sekretariat Rektor" sections={SECTIONS} />

      {/* ── MAIN CONTENT AREA ── */}
      <div className="main-content">

        {/* Top Header (Selaras dengan Peserta) */}
        <header className="top-header">
          <div className="top-header-left">
            {navToggle}
            
            <TopbarClock />
          </div>

          <div className="top-header-right">
            {/* Notifikasi (komponen seragam semua peran) */}
            <NotifikasiMenu items={notifications} unread={unread} markRead={markRead} />

            {/* Profile User */}
            <button
              className="user-profile-btn"
              onClick={() => navigate('/sekretariat/profil')}
              aria-label={`Profil ${currentUser.nama}`}
              {...hoverProps}
            >
              <div className="user-avatar"><AvatarFace user={currentUser} /></div>
              <div className="user-info">
                <span className="user-name">{currentUser.nama}</span>
                <span className="user-role">{currentUser.role}</span>
              </div>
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
