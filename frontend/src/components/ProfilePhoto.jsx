import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, ImagePlus, LoaderCircle, Trash2, UploadCloud, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dialog, toast } from './Dialog';
import AvatarFace from './Avatar';
import { FOTO_MAKS_MB, FOTO_TIPE, siapkanFotoProfil } from '../utils/fotoProfil';

/**
 * Foto profil (semua aktor): klik avatar → popup untuk memilih/seret foto,
 * pratinjau, lalu Simpan (langsung tersimpan ke server) atau Hapus foto.
 */
export default function ProfilePhoto({ user }) {
  const { updatePhoto, removePhoto } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="pf-avatar pf-avatar--edit"
        onClick={() => setOpen(true)}
        aria-label="Ubah foto profil"
        title="Ubah foto profil"
      >
        <AvatarFace user={user} />
        <span className="pf-avatar-cam" aria-hidden="true"><Camera size={16} /></span>
      </button>
      {open && <PhotoModal user={user} onClose={() => setOpen(false)} updatePhoto={updatePhoto} removePhoto={removePhoto} />}
    </>
  );
}

function PhotoModal({ user, onClose, updatePhoto, removePhoto }) {
  const input = useRef(null);
  const closeBtn = useRef(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const pilihBerkas = async file => {
    if (!file) return;
    setError('');
    try { setPreview(await siapkanFotoProfil(file)); }
    catch (err) { setError(err.message); }
    finally { if (input.current) input.current.value = ''; }
  };

  const simpan = async () => {
    setBusy(true);
    try {
      await updatePhoto(preview);
      toast('Foto profil berhasil diperbarui.');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const hapus = async () => {
    const ok = await dialog.confirm({
      title: 'Hapus foto profil?',
      message: 'Avatar akan kembali menampilkan inisial nama Anda.',
      confirmText: 'Hapus Foto',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    try { await removePhoto(); toast('Foto profil dihapus.'); onClose(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return createPortal(
    <div className="pf-modal-backdrop pf-page--humas" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="pf-modal" role="dialog" aria-modal="true" aria-labelledby="pf-modal-title">
        <header className="pf-modal-head">
          <div>
            <h2 id="pf-modal-title">Foto profil</h2>
            <p>Foto tampil di menu atas dan halaman profil Anda.</p>
          </div>
          <button ref={closeBtn} type="button" className="pf-modal-x" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </header>

        <div
          className={`pf-drop${drag ? ' is-drag' : ''}`}
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); pilihBerkas(e.dataTransfer.files?.[0]); }}
        >
          <span className={`pf-drop-avatar${preview ? ' is-preview' : ''}`}>
            <AvatarFace user={user} src={preview || user?.fotoProfil || null} />
          </span>
          <p className="pf-drop-text">
            <UploadCloud size={16} aria-hidden="true" />
            {preview ? 'Pratinjau foto baru' : 'Seret foto ke sini, atau'}
          </p>
          <button type="button" className="pf-btn pf-btn--ghost pf-drop-btn" onClick={() => input.current?.click()} disabled={busy}>
            <ImagePlus size={15} />{preview ? 'Pilih foto lain' : 'Pilih foto'}
          </button>
          <small className="pf-drop-hint">PNG, JPG, atau WebP · maks. {FOTO_MAKS_MB} MB · otomatis dipotong persegi</small>
          <input ref={input} type="file" accept={FOTO_TIPE.join(',')} hidden onChange={e => pilihBerkas(e.target.files?.[0])} />
        </div>

        {error && <p className="pf-alert pf-modal-alert" role="alert">{error}</p>}

        <footer className="pf-modal-foot">
          {user?.fotoProfil && !preview ? (
            <button type="button" className="pf-link pf-link--danger" onClick={hapus} disabled={busy}><Trash2 size={14} />Hapus foto</button>
          ) : <span />}
          <div>
            <button type="button" className="pf-btn pf-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
            <button type="button" className="pf-btn pf-btn--primary" onClick={simpan} disabled={!preview || busy}>
              {busy ? <LoaderCircle size={16} className="pf-spin" /> : <Check size={16} />}Simpan foto
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
