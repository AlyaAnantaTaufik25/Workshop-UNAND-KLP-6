import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ROLE_HOME, useAuth } from '../context/AuthContext';
import UnandLogo from '../components/UnandLogo';
import SertaLogo from '../components/SertaLogo';
import './login.css';
import {
  User, Building2, FileText, Landmark, Users
} from 'lucide-react';
import { dialog } from '../components/Dialog';
import { authApi } from '../api';

const HUMAS_EMAIL = 'humas@unand.ac.id';
import PasswordInput from '../components/PasswordInput';

const roles = [
  { key: 'peserta',            label: 'Peserta',            icon: User,      path: '/peserta/cari-workshop' },
  { key: 'humas',              label: 'Humas',              icon: Building2, path: '/humas/ringkasan' },
  { key: 'sekretariat', label: 'Sekretariat Rektor', icon: FileText,  path: '/sekretariat/kegiatan' },
  { key: 'mitra',              label: 'Mitra',              icon: Users,     path: '/mitra/kegiatan-kerja-sama' },
  { key: 'rektor',             label: 'Rektor',             icon: Landmark,  path: '/rektor/pengajuan' },
];

const DEMO_PASSWORD = 'password123';
const TAHUN = new Date().getFullYear();

export default function Login() {
  const [email, setEmail]       = useState('peserta@unand.ac.id');
  const [password, setPassword] = useState(DEMO_PASSWORD);
  const [selectedRole, setSelectedRole] = useState('peserta');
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

  // Lupa kata sandi: reset dilakukan oleh Humas UNAND (tidak lewat email otomatis)
  const lupaSandi = async () => {
    const ok = await dialog.confirm({
      title: 'Lupa kata sandi?',
      message: 'Hubungi Humas UNAND untuk mereset kata sandi. Setelah direset, masuk dengan kata sandi bawaan dari Humas, lalu Anda akan diminta membuat kata sandi baru.',
      confirmText: 'Hubungi Humas',
      cancelText: 'Tutup',
      tone: 'info',
    });
    if (!ok) return;
    const subjek = encodeURIComponent('Permohonan reset kata sandi akun SERTA UNAND');
    const isi = encodeURIComponent(`Halo Humas UNAND,\n\nMohon bantu reset kata sandi akun saya.\nEmail akun: ${email || '(isi email akun Anda)'}\nNama lengkap: \n\nTerima kasih.`);
    window.location.href = `mailto:${HUMAS_EMAIL}?subject=${subjek}&body=${isi}`;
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

  // Akses cepat demo: isi otomatis akun demo sesuai role
  const handleDemoSelect = (roleKey) => {
    setSelectedRole(roleKey);
    setEmail(`${roleKey}@unand.ac.id`);
    setPassword(DEMO_PASSWORD);
    setError('');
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
              <label className="form-label">Email</label>
              <input
                className="form-input"
                type="email"
                placeholder="nama@email.com"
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

          <p className="login-panduan">Baru memakai SERTA? <Link to="/panduan">Lihat tata cara pemakaian</Link></p>

          {/* Akses cepat akun demo */}
          <div className="login-demo" role="group" aria-label="Akun demo">
            <span className="login-demo-title">Demo</span>
            {roles.map(role => {
              const Icon = role.icon;
              return (
                <button type="button" key={role.key}
                  className={`login-demo-chip${selectedRole === role.key ? ' is-active' : ''}`}
                  onClick={() => handleDemoSelect(role.key)} title={`Isi akun demo ${role.label}`}>
                  <Icon size={13} />{role.key === 'sekretariat' ? 'Sekretariat' : role.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

