import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_HOME, useAuth } from '../context/AuthContext';
import UnandLogo from '../components/UnandLogo';
import SertaLogo from '../components/SertaLogo';
import './login.css';
import {
  User, Building2, FileText, Landmark, Users
} from 'lucide-react';
import { dialog } from '../components/Dialog';
import { authApi } from '../api';

import PasswordInput from '../components/PasswordInput';
import PilihAkunDemo from '../components/PilihAkunDemo';

const roles = [
  { key: 'peserta',            label: 'Peserta',            icon: User,      path: '/peserta/cari-workshop' },
  { key: 'humas',              label: 'Humas',              icon: Building2, path: '/humas/ringkasan' },
  { key: 'sekretariat', label: 'Sekretariat Rektor', icon: FileText,  path: '/sekretariat/kegiatan' },
  { key: 'mitra',              label: 'Mitra',              icon: Users,     path: '/mitra/dashboard' },
  { key: 'rektor',             label: 'Rektor',             icon: Landmark,  path: '/rektor/dashboard' },
];

const DEMO_PASSWORD = 'password123';
// Peserta (mahasiswa UNAND) masuk memakai NIM; peran lain memakai email
const NIM_DEMO = '2111522017';
const akunDemo = roleKey => (roleKey === 'peserta' ? NIM_DEMO : `${roleKey}@unand.ac.id`);
const TAHUN = new Date().getFullYear();

export default function Login() {
  const [email, setEmail]       = useState(NIM_DEMO);
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [selectedRole, setSelectedRole] = useState('peserta');
  // Panel pilih akun uji coba (peran yang sedang dibuka, '' = tertutup)
  const [panelRole, setPanelRole] = useState('');
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  // Akun nonaktif: tawarkan pengiriman permintaan peninjauan ke Humas
  const [nonaktif, setNonaktif] = useState(false);
  const [alasan, setAlasan]     = useState('');
  const [kirim, setKirim]       = useState({ busy: false, info: '' });
  const navigate = useNavigate();
  const location = useLocation();
  const { user, login } = useAuth();

  // Tujuan setelah masuk: halaman yang tadi dibuka (bila milik role yang sama), selain itu beranda role
  const from = location.state?.from;
  const targetFor = role => {
    const home = ROLE_HOME[role] || '/';
    const prefix = home.split('/').slice(0, 2).join('/');
    return typeof from === 'string' && from.startsWith(`${prefix}/`) ? from : home;
  };

  if (user) return <Navigate to={targetFor(user.role)} replace />;

  // Lupa kata sandi: permintaan reset dikirim langsung ke Humas UNAND (notifikasi di SERTA),
  // tanpa membuka aplikasi email
  const lupaSandi = async () => {
    const isian = await dialog.prompt({
      title: 'Lupa kata sandi?',
      message: 'Peserta: masukkan NIM. Pengguna lain: masukkan email akun. Permintaan reset dikirim ke Humas UNAND; setelah direset, masuk dengan kata sandi bawaan dari Humas lalu buat kata sandi baru.',
      label: 'Email / NIM',
      placeholder: 'mis. 2311522008 atau nama@unand.ac.id',
      defaultValue: email.trim(),
      multiline: false,
      confirmText: 'Kirim permintaan',
      cancelText: 'Batal',
      tone: 'info',
    });
    if (!isian) return;
    try {
      const res = await authApi.requestPasswordReset(isian.trim());
      await dialog.alert({ title: 'Permintaan terkirim', message: res?.pesan || 'Permintaan reset kata sandi sudah dikirim ke Humas UNAND.', tone: 'success' });
    } catch (err) {
      await dialog.alert({ title: 'Permintaan belum terkirim', message: err.message, tone: 'danger' });
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setNonaktif(false);
    setKirim({ busy: false, info: '' });
    setLoading(true);
    try {
      const me = await login(email.trim(), password);
      navigate(targetFor(me.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Gagal masuk. Silakan coba lagi.');
      setNonaktif(Boolean(err.errors?.includes?.('ACCOUNT_INACTIVE')));
    } finally {
      setLoading(false);
    }
  };

  const mintaPeninjauan = async () => {
    if (kirim.busy) return;
    setKirim({ busy: true, info: '' });
    try {
      const res = await authApi.requestReactivation(email.trim(), password, alasan.trim());
      setKirim({ busy: false, info: res?.pesan || 'Permintaan terkirim ke Humas UNAND.' });
      setError('');
    } catch (err) {
      setKirim({ busy: false, info: '' });
      setError(err.message || 'Permintaan belum terkirim. Coba lagi.');
    }
  };

  // Akses cepat demo: isi akun utama peran tsb, lalu buka daftar akun lain untuk dipilih
  const handleDemoSelect = (roleKey) => {
    if (panelRole === roleKey) { setPanelRole(''); return; }
    setSelectedRole(roleKey);
    setEmail(akunDemo(roleKey));
    setPassword(DEMO_PASSWORD);
    setError('');
    setPanelRole(roleKey);
  };
  const pilihAkun = (akun) => {
    setEmail(akun.identitas);
    setPassword(DEMO_PASSWORD);
    setError('');
    setPanelRole('');
  };

  return (
    <div className="login-root">
      {/* ── LEFT PANEL ── */}
      <aside className="login-left">
        <div className="login-logo">
          <SertaLogo className="login-logo-icon login-logo-serta" />
          <div className="login-logo-text">
            <span className="login-logo-name">SERTA</span>
            <span className="login-logo-sub">Sistem E-Registrasi &amp; Tanda tangan Andalas</span>
          </div>
          <UnandLogo className="login-logo-unand" />
        </div>

        <div className="login-left-bottom">
          <h1 className="login-tagline-heading">Belajar, berkembang, bersertifikat.</h1>
          <p className="login-copyright">© {TAHUN} Universitas Andalas</p>
          <p className="login-photo-credit">Foto: Gedung Rektorat Unand oleh Rhmtdns, <a href="https://commons.wikimedia.org/wiki/File:Rektorat_Universitas_Andalas_Sep_2021.jpg" target="_blank" rel="noreferrer">CC BY-SA 4.0</a></p>
        </div>
      </aside>

      {/* ── RIGHT PANEL ── */}
      <div className="login-right">
        <div className="login-form-container">
          <div className="login-mobile-brand">
            <SertaLogo className="login-mobile-logo" />
            <span>SERTA <small>· Universitas Andalas</small></span>
          </div>
          <h2 className="login-heading">Masuk</h2>
          <p className="login-subheading">Selamat datang di SERTA — ikut serta, hadir, tersertifikasi.</p>

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label className="form-label" htmlFor="login-identitas">Email / NIM</label>
              <input
                id="login-identitas"
                className="form-input"
                type="text"
                autoComplete="username"
                placeholder="NIM (peserta) atau email"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            <div className="form-group">
              <div className="login-label-row">
                <label className="form-label">Kata sandi</label>
                <button type="button" className="login-forgot" onClick={lupaSandi}>Lupa kata sandi?</button>
              </div>
              <PasswordInput
                className="form-input"
                placeholder="Minimal 8 karakter"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>
            {error && <p role="alert" style={{ color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '8px 12px', fontSize: 13, margin: '0 0 12px' }}>{error}</p>}
            {nonaktif && (
              <div className="login-reaktivasi">
                {kirim.info ? (
                  <p role="status" className="login-reaktivasi-ok">{kirim.info}</p>
                ) : (
                  <>
                    <label className="form-label" htmlFor="alasan-aktivasi">Pesan untuk Humas (opsional)</label>
                    <textarea id="alasan-aktivasi" className="form-input login-reaktivasi-text" rows={2} maxLength={300}
                      placeholder="Contoh: saya akan mengikuti workshop bulan depan" value={alasan} onChange={e => setAlasan(e.target.value)} />
                    <button type="button" className="login-reaktivasi-btn" onClick={mintaPeninjauan} disabled={kirim.busy}>
                      {kirim.busy ? 'Mengirim…' : 'Minta Humas meninjau akun saya'}
                    </button>
                  </>
                )}
              </div>
            )}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Memproses…' : 'Masuk'}
            </button>
          </form>

          {/* Akses cepat akun demo — panel pilih akun melayang di atas chip (tidak menggeser halaman) */}
          <div className="login-demo-wrap">
          <div className="login-demo" role="group" aria-label="Akun demo">
            <span className="login-demo-title">Demo</span>
            {roles.map(role => {
              const Icon = role.icon;
              return (
                <button type="button" key={role.key}
                  className={`login-demo-chip${selectedRole === role.key ? ' is-active' : ''}`}
                  aria-expanded={panelRole === role.key}
                  onClick={() => handleDemoSelect(role.key)} title={`Pilih akun uji coba ${role.label}`}>
                  <Icon size={13} />{role.key === 'sekretariat' ? 'Sekretariat' : role.label}
                </button>
              );
            })}
          </div>
          {panelRole && (
            <PilihAkunDemo
              key={panelRole}
              role={panelRole}
              label={roles.find(r => r.key === panelRole)?.label || panelRole}
              terpilih={email.trim()}
              onPilih={pilihAkun}
              onTutup={() => setPanelRole('')}
            />
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

