import { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import PasswordInput from './PasswordInput';
import UnandLogo from './UnandLogo';
import { authApi } from '../api';
import { useAuth } from '../context/AuthContext';
import { toast } from './Dialog';
import './wajib-ganti-sandi.css';

/**
 * Ditampilkan saat pertama kali masuk dengan akun yang dibuat Humas, atau setelah Humas mereset
 * kata sandi: pengguna masuk dengan kata sandi bawaan lalu WAJIB membuat kata sandi baru.
 */
export default function WajibGantiSandi() {
  const { user, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setError(''); };

  const submit = async e => {
    e.preventDefault();
    if (form.newPassword.length < 8) return setError('Kata sandi baru minimal 8 karakter.');
    if (form.newPassword !== form.confirm) return setError('Konfirmasi kata sandi tidak sama.');
    if (form.newPassword === form.oldPassword) return setError('Kata sandi baru harus berbeda dari kata sandi bawaan.');
    setSaving(true);
    try {
      await authApi.changePassword({ oldPassword: form.oldPassword, newPassword: form.newPassword });
      await refresh();
      toast('Kata sandi baru tersimpan. Selamat datang kembali!');
    } catch (err) {
      setError(err.message || 'Kata sandi belum tersimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="wgs-page">
      <form className="wgs-card" onSubmit={submit}>
        <div className="wgs-head">
          <UnandLogo className="wgs-logo" />
          <div>
            <strong>Buat kata sandi baru</strong>
            <span>{user?.nama} · {user?.email}</span>
          </div>
        </div>
        <p className="wgs-info"><KeyRound size={16} aria-hidden="true" /> Akun Anda masih memakai kata sandi bawaan dari Humas UNAND (akun baru atau kata sandi baru direset). Demi keamanan, buat kata sandi baru sebelum melanjutkan.</p>
        <label className="wgs-field">
          <span>Kata sandi saat ini (dari Humas)</span>
          <PasswordInput className="form-input" value={form.oldPassword} onChange={e => set('oldPassword', e.target.value)} autoComplete="current-password" required />
        </label>
        <label className="wgs-field">
          <span>Kata sandi baru</span>
          <PasswordInput className="form-input" value={form.newPassword} onChange={e => set('newPassword', e.target.value)} placeholder="Minimal 8 karakter" autoComplete="new-password" required />
        </label>
        <label className="wgs-field">
          <span>Ulangi kata sandi baru</span>
          <PasswordInput className="form-input" value={form.confirm} onChange={e => set('confirm', e.target.value)} autoComplete="new-password" required />
        </label>
        {error && <p className="wgs-error" role="alert">{error}</p>}
        <button type="submit" className="ui-btn ui-btn--primary wgs-submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan & lanjutkan'}</button>
        <button type="button" className="wgs-logout" onClick={async () => { await logout(); navigate('/', { replace: true }); }}><LogOut size={15} /> Keluar</button>
      </form>
    </div>
  );
}
