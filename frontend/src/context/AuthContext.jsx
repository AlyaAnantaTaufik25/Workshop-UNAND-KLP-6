import { setPenggunaSentry } from '../sentry';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { authApi } from '../api';
import { USER_KEY, clearSession, readStoredUser, storeUser } from '../api/client';

const AuthContext = createContext(null);

// oxlint-disable-next-line react/only-export-components -- sengaja diekspor bersama komponen (API bersama modul ini)
export const ROLE_HOME = {
  peserta: '/peserta/beranda',
  humas: '/humas/ringkasan',
  sekretariat: '/sekretariat/dashboard',
  mitra: '/mitra/dashboard',
  rektor: '/rektor/dashboard',
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readStoredUser());
  useEffect(() => { setPenggunaSentry(user); }, [user]);
  const userRef = useRef(user);
  useEffect(() => { userRef.current = user; }, [user]);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    authApi.session()
      .then(({ user: me }) => {
        if (me) { setUser(me); storeUser(me); } else { clearSession(); setUser(null); }
      })
      .catch(err => {
        if (err?.status === 0 && readStoredUser()) return;
        clearSession(); setUser(null);
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    const onStorage = e => {
      if (e.key !== USER_KEY) return;
      let baru = null;
      try { baru = e.newValue ? JSON.parse(e.newValue) : null; } catch { }
      const lama = userRef.current;
      if (lama?.id === baru?.id && lama?.role === baru?.role) { if (baru) setUser(baru); return; }
      if (lama) {
        const pesan = baru
          ? `Anda masuk sebagai ${baru.nama || baru.email} (${baru.role}) di tab lain. Halaman ini dialihkan ke akun tersebut.`
          : 'Anda keluar dari akun di tab lain.';
        import('../components/Dialog').then(m => m.toast(pesan, { tone: 'info', duration: 6000 }));
      }
      setUser(baru);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const login = useCallback(async (email, password) => {
    const { user: me } = await authApi.login(email, password);
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const register = useCallback(async data => {
    const { user: me } = await authApi.register(data);
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    clearSession();
    setUser(null);
    try { await authApi.logout(); } catch { }
  }, []);

  const updateProfile = useCallback(async data => {
    const me = await authApi.updateMe(data);
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const updatePhoto = useCallback(async foto => {
    const me = await authApi.updatePhoto(foto);
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const removePhoto = useCallback(async () => {
    const me = await authApi.removePhoto();
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const refresh = useCallback(async () => {
    const me = await authApi.me();
    storeUser(me);
    setUser(me);
    return me;
  }, []);

  const value = useMemo(() => ({ user, checking, login, register, logout, updateProfile, updatePhoto, removePhoto, refresh }), [user, checking, login, register, logout, updateProfile, updatePhoto, removePhoto, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider');
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCurrentUser() {
  const { user } = useAuth();
  return useMemo(() => {
    if (!user) return { nama: '', inisial: '', role: '', email: '' };
    return {
      ...user,
      role: user.roleLabel,
      inisialAvatar: user.inisial,
      jabatan: user.jabatan || user.roleLabel,
    };
  }, [user]);
}
