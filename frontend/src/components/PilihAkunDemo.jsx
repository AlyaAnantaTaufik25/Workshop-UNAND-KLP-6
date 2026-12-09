import { useEffect, useRef, useState } from 'react';
import { Search, Check, LoaderCircle, X } from 'lucide-react';
import { authApi } from '../api';
import useDebouncedValue from '../hooks/useDebouncedValue';

/**
 * Uji coba: daftar akun aktif untuk satu peran (dari server, bisa dicari).
 * Memilih akun mengisi kolom "Email / NIM" di halaman login. Kata sandi tidak pernah dikirim server.
 */
export default function PilihAkunDemo({ role, label, terpilih, onPilih, onTutup }) {
  const [q, setQ] = useState('');
  const kata = useDebouncedValue(q, 250);
  const [hasil, setHasil] = useState({ loading: true, items: [], error: '' });

  useEffect(() => {
    let batal = false;
    authApi.akunDemo(role, kata || undefined)
      .then(d => { if (!batal) setHasil({ loading: false, items: d?.items || [], error: d?.aktif === false ? 'Mode uji coba dimatikan di server ini.' : '' }); })
      .catch(err => { if (!batal) setHasil({ loading: false, items: [], error: err.message || 'Daftar akun gagal dimuat.' }); });
    return () => { batal = true; };
  }, [role, kata]);

  const memuat = hasil.loading || kata !== q;

  // Tutup saat klik di luar panel (kecuali chip demo, yang punya aksinya sendiri) atau tekan Esc
  const ref = useRef(null);
  const tutupRef = useRef(onTutup);
  useEffect(() => { tutupRef.current = onTutup; });
  useEffect(() => {
    const klik = e => {
      if (ref.current?.contains(e.target) || e.target.closest?.('.login-demo-chip')) return;
      tutupRef.current();
    };
    const tombol = e => { if (e.key === 'Escape') tutupRef.current(); };
    document.addEventListener('mousedown', klik);
    document.addEventListener('keydown', tombol);
    return () => { document.removeEventListener('mousedown', klik); document.removeEventListener('keydown', tombol); };
  }, []);

  return (
    <div ref={ref} className="login-akun" role="dialog" aria-label={`Pilih akun ${label}`}>
      <div className="login-akun-head">
        <strong>Pilih akun {label}</strong>
        <button type="button" className="login-akun-tutup" onClick={onTutup} aria-label="Tutup daftar akun"><X size={14} /></button>
      </div>
      <label className="login-akun-cari">
        <Search size={14} aria-hidden="true" />
        <input
          value={q}
          onChange={e => { setQ(e.target.value); setHasil(h => ({ ...h, loading: true })); }}
          placeholder={role === 'peserta' ? 'Cari nama, NIM, atau prodi…' : 'Cari nama atau email…'}
          aria-label="Cari akun"
          autoFocus
        />
        {memuat && <LoaderCircle size={14} className="login-akun-spin" aria-hidden="true" />}
      </label>
      <ul className="login-akun-list">
        {!hasil.loading && hasil.error && <li className="login-akun-kosong">{hasil.error}</li>}
        {!hasil.loading && !hasil.error && hasil.items.length === 0 && <li className="login-akun-kosong">Tidak ada akun yang cocok.</li>}
        {hasil.items.map(a => {
          const aktif = a.identitas === terpilih;
          return (
            <li key={a.id}>
              <button type="button" className={`login-akun-item${aktif ? ' is-aktif' : ''}`} onClick={() => onPilih(a)}>
                <span className="login-akun-avatar" aria-hidden="true">{a.nama.split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase()}</span>
                <span className="login-akun-teks">
                  <strong>{a.nama}</strong>
                  <small>{a.identitas}{a.keterangan ? ` · ${a.keterangan}` : ''}</small>
                </span>
                {aktif && <Check size={15} className="login-akun-cek" aria-label="Terpilih" />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="login-akun-catatan">Kata sandi bawaan <b>password123</b>. Akun yang sandinya sudah diganti perlu kata sandi barunya.</p>
    </div>
  );
}
