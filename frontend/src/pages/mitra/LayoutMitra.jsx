import AvatarFace from '../../components/Avatar';
import { Suspense } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { Briefcase, FileText, Pencil, BarChart3, LayoutDashboard } from 'lucide-react';
import './mitra.css';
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
    { to: '/mitra/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  ] },
  { title: 'Kelola', items: [
    { to: '/mitra/kegiatan-kerja-sama', label: 'Kegiatan Kerja Sama', icon: Briefcase },
  ] },
  { title: 'Sertifikat', items: [
    { to: '/mitra/template-sertifikat', label: 'Kelola Template', icon: FileText },
    { to: '/mitra/tanda-tangan', label: 'Tanda Tangan', icon: Pencil, badge: t => t.menungguTtdSaya?.total },
  ] },
  { title: 'Analitik', items: [{ to: '/mitra/laporan', label: 'Laporan', icon: BarChart3 }] },
];


const pageTitles = {
  '/mitra/dashboard':            'Dashboard',
  '/mitra/kegiatan-kerja-sama':  'Kegiatan Kerja Sama',
  '/mitra/template-sertifikat':  'Kelola Template',
  '/mitra/tanda-tangan':         'Tanda Tangan',
  '/mitra/laporan':              'Laporan',
  '/mitra/profil':               'Profil',
};

export default function LayoutMitra() {
  // Navigasi sidebar untuk layar kecil
  const { navClass, toggle: navToggle, overlay: navOverlay } = useMobileNav();
  const { currentMitra } = usePortalData();
  const { hoverProps, hoverCard } = useProfileHover({ user: currentMitra });
  const { items: notifications, unread, markRead } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();



  const pageTitle =
    pageTitles[location.pathname] ??
    Object.entries(pageTitles).find(([k]) => location.pathname.startsWith(k))?.[1] ??
    'Kegiatan Kerja Sama';
  useTopbar(pageTitle, unread);

  return (
    <div className={`mitra-shell${navClass}`}>
      {navOverlay}
      {/* ── SIDEBAR ── */}
      <Sidebar className="mitra-sidebar" ariaLabel="Navigasi Mitra" portal="Mitra" sections={SECTIONS} />

      {/* ── MAIN CONTENT AREA ── */}
      <div className="mitra-main">
        {/* Topbar */}
        <header className="mitra-topbar">
          <div className="mitra-title-wrap">
            {navToggle}
            <div>
              
              <TopbarClock />
            </div>
          </div>

          <div className="mitra-top-actions">
            {/* Notifikasi (komponen seragam semua peran) */}
            <NotifikasiMenu items={notifications} unread={unread} markRead={markRead} />

            {/* Profile User */}
            <button
              className="mitra-profile-btn"
              onClick={() => navigate('/mitra/profil')}
              aria-label={`Profil ${currentMitra.nama}`}
              {...hoverProps}
            >
              <span className="mitra-avatar"><AvatarFace user={currentMitra} /></span>
              <div className="mitra-profile-text">
                <strong>{currentMitra.nama}</strong>
                <span>{currentMitra.role}</span>
              </div>
            </button>
            {hoverCard}
          </div>
        </header>

        {/* Content Outlet */}
        <main className="mitra-content">
          <Suspense fallback={<PageLoader />}><Outlet /></Suspense>
        </main>
      </div>
    </div>
  );
}
