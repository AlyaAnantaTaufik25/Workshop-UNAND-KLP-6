import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Mail, Phone, Building2, ShieldCheck, KeyRound, Eye, EyeOff, Check, LoaderCircle,
  UserRound, BadgeCheck, CalendarDays, Lock, IdCard, RotateCcw, GraduationCap, Headset,
} from 'lucide-react';
import ProfilePhoto from './ProfilePhoto';
import LaporKeluhan from './LaporKeluhan';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../api';
import { dialog, toast } from './Dialog';
import Select from './Select';
import './profile.css';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

/**
 * Halaman profil seragam untuk semua role.
 * Field ditentukan per role; email & NIP pegawai bersifat resmi (hanya-baca).
 */
const ROLE_CONFIG = {
  peserta: {
    intro: 'Data peserta dipakai pada sertifikat dan dikunci. Anda dapat mengganti foto profil dan kata sandi.',
    // Data peserta hanya-baca — perubahan data melalui Humas
    locked: true,
    personal: [
      { key: 'nama', label: 'Nama lengkap', full: true, icon: UserRound, hint: 'Tercetak persis seperti ini pada sertifikat.' },
      { key: 'nim', label: 'NIM', icon: IdCard, hint: 'Dipakai untuk masuk ke SERTA.' },
      { key: 'prodi', label: 'Program studi', icon: GraduationCap },
      { key: 'email', label: 'Email', icon: Mail },
      { key: 'telepon', label: 'Nomor HP', icon: Phone },
    ],
  },
  humas: {
    intro: 'Kelola informasi akun Humas. Akun Humas berperan sebagai administrator sistem dan selalu aktif.',
    // Humas = administrator: tanpa NIP / unit kerja / status; jabatan baku & tidak dapat diubah
    cardTitle: 'Informasi',
    cardSub: 'Data akun administrator SERTA UNAND.',
    hideStatus: true,
    personal: [
      { key: 'nama', label: 'Nama akun', required: true, full: true },
      { key: 'email', label: 'Email resmi', readOnly: true },
      { key: 'telepon', label: 'Nomor telepon', type: 'tel', required: true },
      { key: 'jabatan', label: 'Jabatan', readOnly: true, fixed: 'Administrator' },
    ],
  },
  sekretariat: {
    intro: 'Pastikan data Anda benar untuk kebutuhan administrasi dan penerbitan sertifikat.',
    personal: [
      { key: 'nama', label: 'Nama lengkap', required: true, full: true },
      { key: 'email', label: 'Email resmi', readOnly: true },
      { key: 'telepon', label: 'Nomor telepon', type: 'tel', required: true },
      { key: 'nip', label: 'NIP', readOnly: true },
      { key: 'jabatan', label: 'Jabatan' },
      { key: 'unitKerja', label: 'Unit kerja', full: true },
    ],
  },
  rektor: {
    intro: 'Data identitas pimpinan dan keamanan tanda tangan elektronik sertifikat resmi.',
    personal: [
      { key: 'nama', label: 'Nama lengkap & gelar', required: true, full: true, hint: 'Nama ini tercetak di bawah tanda tangan sertifikat.' },
      { key: 'email', label: 'Email resmi', readOnly: true },
      { key: 'telepon', label: 'Nomor telepon', type: 'tel', required: true },
      { key: 'nip', label: 'NIP', readOnly: true },
      { key: 'jabatan', label: 'Jabatan' },
      { key: 'unitKerja', label: 'Unit kerja', full: true },
    ],
    pin: true,
  },
  mitra: {
    intro: 'Informasi penanggung jawab dan instansi mitra kerja sama, serta keamanan tanda tangan elektronik.',
    personal: [
      { key: 'nama', label: 'Nama penanggung jawab', required: true, full: true },
      { key: 'email', label: 'Email akun', readOnly: true },
      { key: 'telepon', label: 'Nomor telepon', type: 'tel', required: true },
      { key: 'jabatan', label: 'Jabatan', full: true },
    ],
    instansi: [
      { key: 'instansi', label: 'Nama instansi', readOnly: true },
      { key: 'jenisMitra', label: 'Jenis mitra', readOnly: true },
      { key: 'bidangUsaha', label: 'Bidang usaha', full: true },
      { key: 'alamat', label: 'Alamat instansi', full: true, multiline: true },
    ],
    pin: true,
  },
};

const formatTanggal = value => {
  if (!value) return '-';
  const d = new Date(String(value).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '-' : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
};

function Field({ field, value, onChange, error }) {
  const id = `profil-${field.key}`;
  return (
    <label className={`pf-field${field.full ? ' pf-field--full' : ''}${field.readOnly ? ' is-readonly' : ''}`} htmlFor={id}>
      <span className="pf-label">
        {field.label}
        {field.required && !field.readOnly && <i aria-hidden="true">*</i>}
        {field.readOnly && <Lock size={12} aria-label="Hanya-baca" />}
      </span>
      {field.select ? (
        <Select id={id} value={value} onChange={e => onChange(field.key, e.target.value)}>
          {field.select.map(o => <option key={o} value={o}>{o}</option>)}
        </Select>
      ) : field.multiline ? (
        <textarea id={id} rows={3} value={value} readOnly={field.readOnly} onChange={e => onChange(field.key, e.target.value)} />
      ) : (
        <input id={id} type={field.type || 'text'} value={value} readOnly={field.readOnly} onChange={e => onChange(field.key, e.target.value)} inputMode={field.type === 'tel' ? 'tel' : undefined} />
      )}
      {error ? <small className="pf-error">{error}</small> : field.hint && <small className="pf-hint">{field.hint}</small>}
    </label>
  );
}

function SecretInput({ id, label, value, onChange, numeric, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <label className="pf-field pf-field--full" htmlFor={id}>
      <span className="pf-label">{label}</span>
      <span className="pf-secret">
        <input
          id={id}
          type={show ? 'text' : 'password'}
          value={value}
          autoComplete={autoComplete}
          inputMode={numeric ? 'numeric' : undefined}
          maxLength={numeric ? 6 : 128}
          onChange={e => onChange(numeric ? e.target.value.replace(/\D/g, '') : e.target.value)}
        />
        <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Sembunyikan' : 'Tampilkan'}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );
}

/** Kartu ganti kata sandi */
function PasswordCard() {
  const [form, setForm] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = k => v => { setForm(f => ({ ...f, [k]: v })); setError(''); };
  const submit = async e => {
    e.preventDefault();
    if (!form.oldPassword || !form.newPassword) return setError('Lengkapi kata sandi lama dan baru.');
    if (form.newPassword.length < 8) return setError('Kata sandi baru minimal 8 karakter.');
    if (form.newPassword !== form.confirm) return setError('Konfirmasi kata sandi tidak cocok.');
    setSaving(true);
    try {
      await authApi.changePassword({ oldPassword: form.oldPassword, newPassword: form.newPassword });
      setForm({ oldPassword: '', newPassword: '', confirm: '' });
      toast('Kata sandi berhasil diubah.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="pf-card" onSubmit={submit}>
      <header className="pf-card-head">
        <span className="pf-card-icon"><ShieldCheck size={18} /></span>
        <div><h3>Kata sandi</h3><p>Gunakan minimal 8 karakter yang sulit ditebak.</p></div>
      </header>
      <div className="pf-grid pf-grid--single">
        <SecretInput id="pw-old" label="Kata sandi saat ini" value={form.oldPassword} onChange={set('oldPassword')} autoComplete="current-password" />
        <SecretInput id="pw-new" label="Kata sandi baru" value={form.newPassword} onChange={set('newPassword')} autoComplete="new-password" />
        <SecretInput id="pw-confirm" label="Ulangi kata sandi baru" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />
      </div>
      {error && <p className="pf-alert" role="alert">{error}</p>}
      <div className="pf-actions">
        <button type="submit" className="pf-btn pf-btn--primary" disabled={saving}>
          {saving ? <LoaderCircle size={16} className="pf-spin" /> : <Check size={16} />}Ubah Kata Sandi
        </button>
      </div>
    </form>
  );
}

/** Kartu PIN tanda tangan elektronik (Rektor & Mitra) */
function PinCard() {
  const [form, setForm] = useState({ oldPin: '', newPin: '', confirm: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = k => v => { setForm(f => ({ ...f, [k]: v })); setError(''); };
  const submit = async e => {
    e.preventDefault();
    if (!/^\d{6}$/.test(form.oldPin)) return setError('PIN saat ini harus 6 digit angka.');
    if (!/^\d{6}$/.test(form.newPin)) return setError('PIN baru harus 6 digit angka.');
    if (form.newPin !== form.confirm) return setError('Konfirmasi PIN tidak cocok.');
    setSaving(true);
    try {
      await authApi.changePin(form.oldPin, form.newPin);
      setForm({ oldPin: '', newPin: '', confirm: '' });
      toast('PIN tanda tangan berhasil diperbarui.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    const ok = await dialog.confirm({
      title: 'Reset PIN tanda tangan?',
      message: 'PIN akan dikembalikan ke PIN awal 123456. Segera ganti setelah reset demi keamanan dokumen.',
      confirmText: 'Reset PIN',
      tone: 'warning',
    });
    if (!ok) return;
    try { await authApi.resetPin(); toast('PIN dikembalikan ke 123456.'); }
    catch (err) { toast(err.message, { tone: 'error' }); }
  };
  return (
    <form className="pf-card" onSubmit={submit}>
      <header className="pf-card-head">
        <span className="pf-card-icon pf-card-icon--gold"><KeyRound size={18} /></span>
        <div><h3>PIN tanda tangan elektronik</h3><p>Dipakai setiap kali membubuhkan TTE pada sertifikat.</p></div>
      </header>
      <div className="pf-grid pf-grid--single">
        <SecretInput id="pin-old" label="PIN saat ini" value={form.oldPin} onChange={set('oldPin')} numeric autoComplete="off" />
        <SecretInput id="pin-new" label="PIN baru (6 digit)" value={form.newPin} onChange={set('newPin')} numeric autoComplete="off" />
        <SecretInput id="pin-confirm" label="Ulangi PIN baru" value={form.confirm} onChange={set('confirm')} numeric autoComplete="off" />
      </div>
      {error && <p className="pf-alert" role="alert">{error}</p>}
      <div className="pf-actions pf-actions--split">
        <button type="button" className="pf-link" onClick={reset}><RotateCcw size={14} />Lupa PIN? Reset</button>
        <button type="submit" className="pf-btn pf-btn--primary" disabled={saving}>
          {saving ? <LoaderCircle size={16} className="pf-spin" /> : <Check size={16} />}Simpan PIN
        </button>
      </div>
    </form>
  );
}

/** Data peserta hanya-baca (dikunci) */
function LockedData({ fields }) {
  const [params, setParams] = useSearchParams();
  const fokusId = Number(params.get('keluhan')) || null;
  const lepasFokus = () => setParams(p => { const n = new URLSearchParams(p); n.delete('keluhan'); return n; }, { replace: true });
  return (
    <section className="pf-card">
      <header className="pf-card-head">
        <span className="pf-card-icon"><UserRound size={18} /></span>
        <div><h3>Data peserta</h3><p>Data resmi yang tercetak pada sertifikat Anda.</p></div>
        <span className="pf-lock-badge"><Lock size={12} />Terkunci</span>
      </header>
      <dl className="pf-readonly">
        {fields.map(f => {
          const Icon = f.icon || UserRound;
          return (
            <div key={f.key} className={f.full ? 'is-full' : undefined}>
              <dt><Icon size={14} aria-hidden="true" />{f.label}</dt>
              <dd>
                {f.value || <span className="pf-empty">Belum diisi</span>}
                {f.hint && <small>{f.hint}</small>}
              </dd>
            </div>
          );
        })}
      </dl>
      <div className="pf-locknote pf-locknote--lapor">
        <Headset size={16} aria-hidden="true" />
        <span>Ada data yang keliru? <LaporKeluhan className="kl-link">Laporkan ke Humas UNAND</LaporKeluhan> untuk memperbaikinya agar sertifikat Anda tetap sah.</span>
        <LaporKeluhan fokusId={fokusId} onFokusSelesai={lepasFokus} />
      </div>
    </section>
  );
}

/** Ringkasan aktivitas belajar peserta */
function ActivityCard({ stats }) {
  return (
    <section className="pf-card">
      <header className="pf-card-head">
        <span className="pf-card-icon"><GraduationCap size={18} /></span>
        <div><h3>Aktivitas belajar</h3><p>Rekap kegiatan yang Anda ikuti.</p></div>
      </header>
      <ul className="pf-activity">
        {stats.map(s => (
          <li key={s.label} style={{ '--tone': s.tone }}>
            <s.icon size={18} aria-hidden="true" />
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function ProfilePage({ role, stats }) {
  const { user, updateProfile } = useAuth();
  const config = ROLE_CONFIG[role];
  const allFields = useMemo(() => [...config.personal, ...(config.instansi || [])], [config]);
  const fromUser = () => Object.fromEntries(allFields.map(f => [f.key, user?.[f.key] ?? '']));
  const [form, setForm] = useState(fromUser);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  // Sinkron saat data user dimuat ulang dari server
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setForm(fromUser()); }, [user]);

  const initial = fromUser();
  const dirty = !config.locked && allFields.some(f => !f.readOnly && String(form[f.key] ?? '') !== String(initial[f.key] ?? ''));
  useUnsavedChanges(dirty && !saving);
  const visible = list => list.filter(f => !f.when || f.when(form));
  const change = (key, value) => { setForm(f => ({ ...f, [key]: value })); setErrors(e => ({ ...e, [key]: undefined })); };

  const validate = () => {
    const next = {};
    visible(allFields).forEach(f => {
      if (f.readOnly) return;
      const v = String(form[f.key] ?? '').trim();
      if (f.required && !v) next[f.key] = `${f.label} wajib diisi.`;
      if (v && f.type === 'tel' && (v.replace(/\D/g, '').length < 8 || !/^\+?[\d\s()-]+$/.test(v))) next[f.key] = 'Nomor telepon tidak valid (minimal 8 digit).';
      if (v && f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) next[f.key] = 'Format email tidak valid.';
    });
    setErrors(next);
    return !Object.keys(next).length;
  };

  const save = async e => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = Object.fromEntries(allFields.filter(f => !f.readOnly).map(f => [f.key, String(form[f.key] ?? '').trim()]));
      await updateProfile(payload);
      toast('Perubahan profil berhasil disimpan.');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;
  const subtitle = role === 'mitra'
    ? `${user.jabatan || 'Penanggung jawab'} · ${user.instansi}`
    : role === 'peserta' ? `Mahasiswa${user.nim ? ` · NIM ${user.nim}` : ''}${user.prodi ? ` · ${user.prodi}` : ''}`
      : role === 'humas' ? 'Administrator' : user.jabatan || user.roleLabel;

  const saveBar = (
    <footer className={`pf-card-foot${dirty ? ' is-dirty' : ''}`}>
      <span role="status">{dirty ? 'Ada perubahan yang belum disimpan.' : 'Semua perubahan sudah tersimpan.'}</span>
      <div>
        <button type="button" className="pf-btn pf-btn--ghost" disabled={!dirty || saving} onClick={() => { setForm(fromUser()); setErrors({}); }}>Batal</button>
        <button type="submit" className="pf-btn pf-btn--primary" disabled={!dirty || saving}>
          {saving ? <LoaderCircle size={16} className="pf-spin" /> : <Check size={16} />}Simpan Perubahan
        </button>
      </div>
    </footer>
  );
  const hasActivity = stats?.length > 0;
  const securityCount = 1 + (config.pin ? 1 : 0) + (hasActivity ? 1 : 0);

  return (
    <div className="pf-page pf-page--humas">
      {/* ── Judul halaman (pola sama dengan halaman lain) ── */}
      <header className="pf-header">
        <h2>Profil saya</h2>
        <p>{config.intro}</p>
      </header>

      <div className="pf-shell">
        {/* ── Baris 1 kiri: kartu identitas ── */}
        <aside className="pf-card pf-identity" aria-label="Ringkasan akun">
          <span className="pf-summary-band" aria-hidden="true" />
          <div className="pf-identity-inner">
            <ProfilePhoto user={user} />
            <div className="pf-identity-name">
              <h3>{user.nama}</h3>
              <span className="pf-role"><BadgeCheck size={13} />{user.roleLabel}</span>
              {subtitle && <p className="pf-hero-sub">{subtitle}</p>}
            </div>
            <ul className="pf-identity-meta">
              <li><Mail size={15} aria-hidden="true" /><span>{user.email}</span></li>
              {user.telepon && <li><Phone size={15} aria-hidden="true" /><span>{user.telepon}</span></li>}
              {role === 'mitra' && user.instansi && <li><Building2 size={15} aria-hidden="true" /><span>{user.instansi}</span></li>}
            </ul>
            <dl className="pf-identity-stats">
              {!config.hideStatus && <div><dt>Status</dt><dd><span className="pf-status"><i />{user.status || 'Aktif'}</span></dd></div>}
              <div><dt><CalendarDays size={13} aria-hidden="true" />Bergabung</dt><dd>{formatTanggal(user.createdAt)}</dd></div>
            </dl>
          </div>
        </aside>

        {/* ── Baris 1 kanan: data utama (satu kartu) ── */}
        <div className="pf-main">
          {config.locked ? (
            <LockedData fields={visible(config.personal).map(f => ({ ...f, value: user[f.key] }))} />
          ) : (
            <form className={`pf-card pf-data${config.instansi ? ' pf-data--split' : ''}`} onSubmit={save} noValidate>
              <div className="pf-data-cols">
              <div className="pf-data-col">
              <header className="pf-card-head">
                <span className="pf-card-icon"><UserRound size={18} /></span>
                <div><h3>{config.cardTitle || 'Informasi pribadi'}</h3><p>{config.cardSub || 'Data ini tampil pada akun dan dokumen resmi.'}</p></div>
              </header>
              <div className="pf-grid">
                {visible(config.personal).map(f => <Field key={f.key} field={f} value={f.fixed ?? form[f.key] ?? ''} onChange={change} error={errors[f.key]} />)}
              </div>

              </div>
              {config.instansi && (
                <div className="pf-data-col">
                  <header className="pf-card-head">
                    <span className="pf-card-icon"><Building2 size={18} /></span>
                    <div><h3>Informasi instansi</h3><p>Nama & jenis mitra diatur oleh Humas UNAND.</p></div>
                  </header>
                  <div className="pf-grid">
                    {config.instansi.map(f => <Field key={f.key} field={f} value={form[f.key] ?? ''} onChange={change} error={errors[f.key]} />)}
                  </div>
                </div>
              )}
              </div>
              {saveBar}
            </form>
          )}
        </div>

        {/* ── Baris 2 (selebar halaman): aktivitas & keamanan akun ── */}
        <section className={`pf-security pf-security--${securityCount}`} aria-label="Aktivitas dan keamanan akun">
          {hasActivity && <ActivityCard stats={stats} />}
          <PasswordCard />
          {config.pin && <PinCard />}
        </section>
      </div>
    </div>
  );
}
