import { useEffect, useRef, useState } from 'react';
import { ShieldCheck, Trash2, LoaderCircle, Lock } from 'lucide-react';
import { siapkanStempel } from '../utils/gambarTtd';
import { useCurrentUser } from '../context/AuthContext';
import './StempelPicker.css';

const kunciSimpan = id => `wu_stempel_${id || 'anon'}`;

/**
 * Unggah stempel resmi untuk tanda tangan elektronik (Mitra & Rektor).
 * Gambar diubah ke PNG berlatar transparan dan DIINGAT di perangkat ini, sehingga
 * penandatanganan berikutnya tidak perlu mengunggah ulang (bisa dihapus kapan saja).
 */
export default function StempelPicker({ value, onChange, label = 'Stempel', terkunci = false }) {
  const user = useCurrentUser();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Pakai stempel tersimpan bila belum ada yang dipilih
  useEffect(() => {
    if (value) return;
    try {
      const tersimpan = localStorage.getItem(kunciSimpan(user?.id));
      if (tersimpan) onChange(tersimpan);
    } catch { /* penyimpanan tidak tersedia */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const pilih = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const png = await siapkanStempel(file);
      onChange(png);
      try { localStorage.setItem(kunciSimpan(user?.id), png); } catch { /* penuh / tidak tersedia */ }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const hapus = () => {
    onChange(null);
    setError('');
    try { localStorage.removeItem(kunciSimpan(user?.id)); } catch { /* abaikan */ }
  };

  // Stempel hanya dapat dipakai setelah ada tanda tangan (digambar manual atau diunggah)
  if (terkunci) {
    return (
      <div className="stp stp--terkunci">
        <div className="stp-row">
          <button type="button" className="stp-btn" disabled aria-describedby="stp-kunci"><Lock size={14} /> {`Unggah ${label.toLowerCase()}`}</button>
        </div>
        <small id="stp-kunci" className="stp-note">
          Buat tanda tangan dulu (gambar manual atau unggah gambar). Stempel baru bisa dipakai setelah ada tanda tangan{value ? ' — stempel tersimpan akan dipasang otomatis' : ''}.
        </small>
      </div>
    );
  }

  return (
    <div className="stp">
      <div className="stp-row">
        <button type="button" className="stp-btn" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? <LoaderCircle size={14} className="stp-spin" /> : <ShieldCheck size={14} />} {value ? `Ganti ${label.toLowerCase()}` : `Unggah ${label.toLowerCase()}`}
        </button>
        {value && (
          <>
            <span className="stp-preview" title="Pratinjau stempel (latar putih dibuat transparan)"><img src={value} alt={`${label} terpilih`} /></span>
            <button type="button" className="stp-btn stp-btn-ghost" onClick={hapus} aria-label={`Hapus ${label.toLowerCase()}`}><Trash2 size={14} /> Hapus</button>
          </>
        )}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/*" hidden onChange={pilih} />
      </div>
      <small className="stp-note">
        {value ? 'Stempel dibubuhkan di atas tanda tangan pada seluruh sertifikat & diingat di perangkat ini.' : 'Opsional. PNG/JPG hasil scan atau foto; latar putih otomatis dibuat transparan.'}
      </small>
      {error && <small className="stp-error" role="alert">{error}</small>}
    </div>
  );
}
