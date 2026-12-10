import AvatarFace from '../../components/Avatar';
import { Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { FileText, Clock, LayoutDashboard } from 'lucide-react';
import './rektor.css';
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
  { items: [{ to: '/rektor/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  { title: 'Tanda Tangan', items: [
    { to: '/rektor/pengajuan', label: 'Pengajuan', icon: FileText,
      badge: t => t.menungguTtdSaya?.total || 0 },
    { to: '/rektor/riwayat', label: 'Riwayat', icon: Clock },
  ] },
];


const pageTitles = {
  '/rektor/dashboard':            'Dashboard',
  '/rektor/pengajuan':            'Pengajuan Sertifikat',
  '/rektor/riwayat':              'Riwayat Tanda Tangan',
  '/rektor/profil':               'Profil',
};

export default function LayoutRektor() {
  // Navigasi sidebar untuk layar kecil
  const { navClass, toggle: navToggle, overlay: navOverlay } = useMobileNav();
  const { currentRektor } = usePortalData();
  const { hoverProps, hoverCard } = useProfileHover({ user: currentRektor });
  const { items: notifications, unread, markRead } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();



  const isDetail = location.pathname.includes('/pengajuan/') || location.pathname.includes('/riwayat/');
  const pageTitle = isDetail
    ? 'Detail Kegiatan'
    : (pageTitles[location.pathname] ?? 'Portal Rektor');
  useTopbar(pageTitle, unread);

  return (
    <div className={`app-layout role-rektor${navClass}`}>
      {navOverlay}
      {/* ── SIDEBAR REKTOR (Selaras dengan Peserta) ── */}
      <Sidebar className="sidebar" ariaLabel="Navigasi Rektor" portal="Rektor" sections={SECTIONS} />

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
              onClick={() => navigate('/rektor/profil')}
              aria-label={`Profil ${currentRektor.nama}`}
              {...hoverProps}
            >
              <div className="user-avatar"><AvatarFace user={currentRektor} /></div>
              <div className="user-info">
                <span className="user-name">{currentRektor.nama}</span>
                <span className="user-role">{currentRektor.role}</span>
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
