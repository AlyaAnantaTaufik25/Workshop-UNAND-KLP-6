import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, LogOut, X } from 'lucide-react';
import SertaLogo from './SertaLogo';
import SertaMenu from './SertaMenu';
import TurPengenalan from './tur/TurPengenalan';
import { useAuth } from '../context/AuthContext';
import { reportsApi } from '../api';
import { dialog } from './Dialog';
import { subscribeNotifications, subscribeChanges } from '../api/realtime';
import './sidebar.css';

/**
 * Sidebar bersama untuk kelima portal.
 * Elemen <aside> tetap memakai kelas posisi milik tiap portal (className) agar
 * perilaku tetap/geser di layar kecil tidak berubah; isi & tampilannya seragam.
 *
 * sections: [{ title?, items: [{ to, label, icon, match?: string[], badge?: (tasks) => number }] }]
 */
export default function Sidebar({ className = '', ariaLabel, portal, sections, onClose, asideRef, ...rest }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const tasks = useSidebarTasks(sections.some(s => s.items.some(i => i.badge)));
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const [tip, setTip] = useState(null);
  // Mode ciut: label disembunyikan, jadi tampilkan tooltip di samping ikon
  const showTip = (label, extra) => e => {
    if (!collapsed || !document.documentElement.classList.contains('sb-collapsed') || window.innerWidth <= 1050) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, extra, top: r.top + r.height / 2, left: r.right + 12 });
  };
  const hideTip = () => setTip(null);
  const tipProps = (label, extra) => ({ onMouseEnter: showTip(label, extra), onFocus: showTip(label, extra), onMouseLeave: hideTip, onBlur: hideTip });

  const isActive = item => (item.match || [item.to]).some(p => location.pathname === p || location.pathname.startsWith(`${p}/`));
  const handleLogout = async () => {
    const ok = await dialog.confirm({ title: 'Keluar dari akun?', message: 'Anda perlu masuk kembali untuk melanjutkan.', confirmText: 'Keluar', tone: 'danger' });
    if (!ok) return;
    logout();
    navigate('/', { replace: true });
  };

  return (
    <aside ref={asideRef} className={`${className} ui-sb`} aria-label={ariaLabel} {...rest}>
      <div className="ui-sb-brand">
        <SertaMenu>
          <SertaLogo className="ui-sb-logo" />
          <span className="ui-sb-brand-text">
            <strong>SERTA</strong>
            <span>Universitas Andalas</span>
          </span>
        </SertaMenu>
        {onClose && (
          <button type="button" className="ui-sb-close" aria-label="Tutup navigasi" onClick={onClose}><X size={18} /></button>
        )}
      </div>

      <div className="ui-sb-nav" role="navigation" aria-label={`Menu ${portal}`}>
        {sections.map((section, si) => (
          <div className="ui-sb-section" key={section.title || si}>
            {section.title && <p className="ui-sb-section-title">{section.title}</p>}
            {section.items.map(item => {
              const active = isActive(item);
              const count = item.badge && tasks ? item.badge(tasks) : 0;
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={() => `ui-sb-link${active ? ' is-current' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  aria-label={collapsed ? (count > 0 ? `${item.label}, ${count} menunggu tindakan` : item.label) : undefined}
                  onClick={hideTip}
                  {...tipProps(item.label, count > 0 ? `${count} menunggu` : '')}
                >
                  <span className="ui-sb-icon-wrap"><Icon size={18} strokeWidth={active ? 2.2 : 1.9} className="ui-sb-icon" /></span>
                  <span className="ui-sb-label">{item.label}</span>
                  {count > 0 && <span className="ui-sb-badge" aria-label={`${count} menunggu tindakan`}>{count > 99 ? '99+' : count}</span>}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>

      <div className="ui-sb-foot">
        <button type="button" className="ui-sb-logout" onClick={handleLogout} aria-label={collapsed ? 'Keluar' : undefined} {...tipProps('Keluar')}>
          <span className="ui-sb-icon-wrap"><LogOut size={18} className="ui-sb-icon" /></span>
          <span className="ui-sb-label">Keluar</span>
        </button>
      </div>
      {/* Tombol ciut di tepi kanan sidebar (di luar <aside> yang overflow:hidden) */}
      {createPortal(
        <button type="button" className="ui-sb-toggle" onClick={() => { hideTip(); toggleCollapsed(!collapsed, setCollapsed); }}
          aria-pressed={collapsed} aria-label={collapsed ? 'Perluas menu' : 'Ciutkan menu'} title={collapsed ? 'Perluas menu' : 'Ciutkan menu'}>
          <ChevronLeft size={20} strokeWidth={2.5} className="ui-sb-toggle-icon" />
        </button>,
        document.body,
      )}
      <TurPengenalan />
      {tip && createPortal(
        <div className="ui-sb-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
          {tip.label}{tip.extra && <em>{tip.extra}</em>}
        </div>,
        document.body,
      )}
    </aside>
  );
}

const SB_EASE = 'cubic-bezier(.22, 1, .36, 1)';
const SB_MS = 280;
/**
 * Ciut/perluas dengan teknik FLIP: tata letak konten diubah sekali, lalu konten digeser
 * memakai transform (GPU) dari posisi lama ke posisi baru — tanpa reflow di setiap frame.
 */
function toggleCollapsed(next, setCollapsed) {
  const root = document.documentElement;
  const main = document.querySelector('.mitra-main, .peserta-main, .main-content, .main-area');
  const before = main?.getBoundingClientRect().left;
  root.classList.toggle('sb-collapsed', next);
  setCollapsed(next);
  if (!main || before == null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const dx = before - main.getBoundingClientRect().left;
  if (!dx) return;
  const prevOverflow = root.style.overflowX;
  root.style.overflowX = 'hidden';
  const anim = main.animate(
    [{ transform: `translateX(${dx}px)` }, { transform: 'translateX(0)' }],
    { duration: SB_MS, easing: SB_EASE },
  );
  const done = () => { root.style.overflowX = prevOverflow; };
  anim.onfinish = done;
  anim.oncancel = done;
}

/** Status ciut sidebar: disimpan di localStorage & dipasang sebagai kelas <html> agar CSS tata letak ikut menyesuaikan */
function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('wu-sb-collapsed') === '1'; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle('sb-collapsed', collapsed);
    try { localStorage.setItem('wu-sb-collapsed', collapsed ? '1' : '0'); } catch { /* abaikan */ }
    return () => document.documentElement.classList.remove('sb-collapsed');
  }, [collapsed]);
  return [collapsed, setCollapsed];
}

/** Jumlah tugas tertunda (untuk lencana menu); diperbarui berkala & saat tab kembali aktif */
function useSidebarTasks(enabled) {
  const [tasks, setTasks] = useState(null);
  const load = useCallback(async () => {
    try {
      const data = await reportsApi.dashboard();
      setTasks(data?.tasks || null);
    } catch { /* lencana bersifat tambahan; abaikan kegagalan */ }
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    // oxlint-disable-next-line react/set-state-in-effect -- ambil data dari server (sinkronisasi sistem eksternal)
    load();
    const t = setInterval(load, 60000);
    const onFocus = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onFocus);
    const unsubscribe = subscribeNotifications(() => load());
    const unsubChanges = subscribeChanges(() => load());
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onFocus); unsubscribe(); unsubChanges(); };
  }, [enabled, load]);
  return tasks;
}
