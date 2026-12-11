import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, FlipHorizontal2, ImagePlus, LoaderCircle, Move, RotateCcw, RotateCw, Trash2, Undo2, UploadCloud, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { dialog, toast } from './Dialog';
import AvatarFace from './Avatar';
import { FOTO_MAKS_MB, FOTO_TIPE, bacaFotoProfil, batasiGeser, muatGambar, potongFotoProfil, skalaTampil, ubahGambar, ukuran } from '../utils/fotoProfil';

/** Ukuran area atur-posisi (px) */
const VIEW = 220;
const ZOOM_MAKS = 4;
const ZOOM_MIN = 0.5;
const AWAL = { zoom: 1, x: 0, y: 0 };

/**
 * Foto profil (semua aktor): klik avatar → popup untuk memilih/seret foto,
 * lalu geser, perbesar, putar & cerminkan di dalam lingkaran (dengan pratinjau langsung).
 */
export default function ProfilePhoto({ user }) {
  const { updatePhoto, removePhoto } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <>
      <span className="pf-avatar-wrap">
        <button
          type="button"
          className="pf-avatar pf-avatar--edit"
          onClick={() => setOpen(true)}
          aria-label="Ubah foto profil"
          title="Ubah foto profil"
        >
          <AvatarFace user={user} />
        </button>
        <span className="pf-avatar-cam" aria-hidden="true"><Camera size={15} strokeWidth={2.2} /></span>
      </span>
      {open && <PhotoModal user={user} onClose={() => setOpen(false)} updatePhoto={updatePhoto} removePhoto={removePhoto} />}
    </>
  );
}

/** URL foto tersimpan → jalur relatif (asal sama) agar bisa dipotong ulang di canvas */
function jalurFoto(url) {
  try { const u = new URL(url, window.location.origin); return u.pathname + u.search; } catch { return url; }
}

/** Foto dengan posisi editor, diskalakan ke ukuran lingkaran lain (pratinjau) */
function FotoPosisi({ kerja, pos, size }) {
  const k = size / VIEW;
  const { w, h } = ukuran(kerja.canvas);
  const s = skalaTampil(kerja.canvas, VIEW, pos.zoom) * k;
  return (
    <img
      src={kerja.url}
      alt=""
      draggable={false}
      style={{ width: w * s, height: h * s, transform: `translate(calc(-50% + ${pos.x * k}px), calc(-50% + ${pos.y * k}px))` }}
    />
  );
}

function PhotoModal({ user, onClose, updatePhoto, removePhoto }) {
  const input = useRef(null);
  const closeBtn = useRef(null);
  const geser = useRef(null);
  const [asli, setAsli] = useState(null); // gambar sumber
  const [ubah, setUbah] = useState({ putar: 0, cermin: false });
  const [kerja, setKerja] = useState(null); // { canvas, url } hasil putar/cermin
  const [baru, setBaru] = useState(false);
  const [pos, setPos] = useState(AWAL);
  const [menggeser, setMenggeser] = useState(false);
  const [busy, setBusy] = useState(false);
  const [memuat, setMemuat] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState('');
  const diubah = Boolean(kerja) && (baru || pos.zoom !== 1 || pos.x !== 0 || pos.y !== 0 || ubah.putar !== 0 || ubah.cermin);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  // Gambar kerja dibuat ulang setiap foto / putaran / cermin berubah
  useEffect(() => {
    if (!asli) return undefined;
    let batal = false;
    let url = '';
    const canvas = ubahGambar(asli, ubah);
    canvas.toBlob(blob => {
      if (batal || !blob) return;
      url = URL.createObjectURL(blob);
      setKerja({ canvas, url });
      setPos(p => ({ ...p, ...batasiGeser(canvas, VIEW, p.zoom, p) }));
    }, 'image/jpeg', 0.92);
    return () => { batal = true; if (url) URL.revokeObjectURL(url); };
  }, [asli, ubah]);

  const pasang = (gambar, dariBerkas) => {
    setKerja(null); setAsli(gambar); setBaru(dariBerkas); setUbah({ putar: 0, cermin: false }); setPos(AWAL);
  };

  const pilihBerkas = async file => {
    if (!file) return;
    setError('');
    setMemuat(true);
    try { pasang(await bacaFotoProfil(file), true); }
    catch (err) { setError(err.message); }
    finally { setMemuat(false); if (input.current) input.current.value = ''; }
  };

  // Atur ulang posisi foto yang sudah diunggah
  const aturFotoLama = async () => {
    setError('');
    setMemuat(true);
    try { pasang(await muatGambar(jalurFoto(user.fotoProfil)), false); }
    catch { setError('Foto lama tidak dapat dimuat. Silakan pilih foto baru.'); }
    finally { setMemuat(false); }
  };

  const ubahZoom = z => {
    if (!kerja) return;
    const zoom = Math.min(ZOOM_MAKS, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));
    setPos(p => ({ zoom, ...batasiGeser(kerja.canvas, VIEW, zoom, p) }));
  };
  const geserKe = (x, y) => setPos(p => ({ ...p, ...batasiGeser(kerja.canvas, VIEW, p.zoom, { x, y }) }));
  const putar = arah => setUbah(u => ({ ...u, putar: (u.putar + arah + 360) % 360 }));
  const cerminkan = () => { setUbah(u => ({ ...u, cermin: !u.cermin })); setPos(p => ({ ...p, x: -p.x })); };
  const reset = () => { setUbah({ putar: 0, cermin: false }); setPos(AWAL); };

  const onPointerDown = e => {
    if (!kerja) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    geser.current = { id: e.pointerId, x: e.clientX, y: e.clientY, awal: pos };
    setMenggeser(true);
  };
  const onPointerMove = e => {
    const g = geser.current;
    if (!g || g.id !== e.pointerId) return;
    geserKe(g.awal.x + e.clientX - g.x, g.awal.y + e.clientY - g.y);
  };
  const onPointerUp = () => { geser.current = null; setMenggeser(false); };
  const onWheel = e => ubahZoom(pos.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  const onKeyDown = e => {
    const l = e.shiftKey ? 20 : 6;
    const arah = { ArrowLeft: [l, 0], ArrowRight: [-l, 0], ArrowUp: [0, l], ArrowDown: [0, -l] }[e.key];
    if (arah) { e.preventDefault(); geserKe(pos.x + arah[0], pos.y + arah[1]); }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); ubahZoom(pos.zoom + 0.2); }
    if (e.key === '-') { e.preventDefault(); ubahZoom(pos.zoom - 0.2); }
  };

  const simpan = async () => {
    setBusy(true);
    setError('');
    try {
      await updatePhoto(potongFotoProfil(kerja.canvas, { view: VIEW, ...pos }));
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

  const editor = Boolean(asli);

  return createPortal(
    <div className="pf-modal-backdrop pf-page--humas" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className={`pf-modal${editor ? ' pf-modal--editor' : ''}`} role="dialog" aria-modal="true" aria-labelledby="pf-modal-title">
        <header className="pf-modal-head">
          <div>
            <h2 id="pf-modal-title">{editor ? 'Atur foto profil' : 'Foto profil'}</h2>
            <p>{editor ? 'Seret foto ke kanan, kiri, atas, atau bawah. Perbesar/perkecil, putar, atau cerminkan bila perlu.' : 'Foto tampil di menu atas dan halaman profil Anda.'}</p>
          </div>
          <button ref={closeBtn} type="button" className="pf-modal-x" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </header>

        {editor ? (
          <div className="pf-editor">
            <div className="pf-editor-kanvas">
              <div
                className={`pf-crop${menggeser ? ' is-geser' : ''}`}
                style={{ width: VIEW, height: VIEW }}
                role="application"
                tabIndex={0}
                aria-label="Area atur posisi foto. Seret atau gunakan tombol panah untuk menggeser, plus/minus untuk memperbesar."
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onWheel={onWheel}
                onKeyDown={onKeyDown}
              >
                {kerja ? <FotoPosisi kerja={kerja} pos={pos} size={VIEW} /> : <LoaderCircle size={28} className="pf-spin pf-crop-muat" />}
                <span className="pf-crop-grid" aria-hidden="true" />
                {!menggeser && kerja && <span className="pf-crop-hint" aria-hidden="true"><Move size={13} />Seret untuk menggeser</span>}
              </div>
              <div className="pf-zoom">
                <button type="button" onClick={() => ubahZoom(pos.zoom - 0.25)} disabled={pos.zoom <= ZOOM_MIN || busy} aria-label="Perkecil"><ZoomOut size={16} /></button>
                <input
                  type="range" min={ZOOM_MIN} max={ZOOM_MAKS} step="0.01" value={pos.zoom}
                  onChange={e => ubahZoom(Number(e.target.value))} aria-label="Perbesar foto" disabled={busy || !kerja}
                  style={{ '--isi': `${((pos.zoom - ZOOM_MIN) / (ZOOM_MAKS - ZOOM_MIN)) * 100}%` }}
                />
                <button type="button" onClick={() => ubahZoom(pos.zoom + 0.25)} disabled={pos.zoom >= ZOOM_MAKS || busy} aria-label="Perbesar"><ZoomIn size={16} /></button>
                <output className="pf-zoom-nilai" aria-live="polite">{Math.round(pos.zoom * 100)}%</output>
              </div>
            </div>

            <div className="pf-editor-sisi">
              <div className="pf-alat" role="group" aria-label="Alat foto">
                <button type="button" onClick={() => putar(-90)} disabled={busy || !kerja}><RotateCcw size={16} /><span>Putar kiri</span></button>
                <button type="button" onClick={() => putar(90)} disabled={busy || !kerja}><RotateCw size={16} /><span>Putar kanan</span></button>
                <button type="button" className={ubah.cermin ? 'is-aktif' : ''} aria-pressed={ubah.cermin} onClick={cerminkan} disabled={busy || !kerja}><FlipHorizontal2 size={16} /><span>Cerminkan</span></button>
                <button type="button" onClick={reset} disabled={busy || !kerja || (!ubah.putar && !ubah.cermin && pos.zoom === 1 && !pos.x && !pos.y)}><Undo2 size={16} /><span>Atur ulang</span></button>
              </div>
              <div className="pf-pratinjau">
                <span className="pf-pratinjau-judul">Pratinjau</span>
                <div className="pf-pratinjau-isi">
                  {[{ size: 72, label: 'Profil' }, { size: 40, label: 'Menu atas' }, { size: 28, label: 'Daftar' }].map(p => (
                    <figure key={p.size}>
                      <span className="pf-pratinjau-bulat" style={{ width: p.size, height: p.size }}>
                        {kerja && <FotoPosisi kerja={kerja} pos={pos} size={p.size} />}
                      </span>
                      <figcaption>{p.label}</figcaption>
                    </figure>
                  ))}
                </div>
              </div>
              <button type="button" className="pf-btn pf-btn--ghost pf-drop-btn" onClick={() => input.current?.click()} disabled={busy || memuat}>
                <ImagePlus size={15} />Pilih foto lain
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`pf-drop${drag ? ' is-drag' : ''}`}
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); pilihBerkas(e.dataTransfer.files?.[0]); }}
          >
            <span className="pf-drop-avatar">
              {memuat ? <LoaderCircle size={28} className="pf-spin" /> : <AvatarFace user={user} />}
            </span>
            <p className="pf-drop-text"><UploadCloud size={16} aria-hidden="true" />Seret foto ke sini, atau</p>
            <div className="pf-drop-actions">
              <button type="button" className="pf-btn pf-btn--ghost pf-drop-btn" onClick={() => input.current?.click()} disabled={busy || memuat}>
                <ImagePlus size={15} />Pilih foto
              </button>
              {user?.fotoProfil && (
                <button type="button" className="pf-btn pf-btn--ghost pf-drop-btn" onClick={aturFotoLama} disabled={busy || memuat}>
                  <Move size={15} />Atur posisi foto
                </button>
              )}
            </div>
            <small className="pf-drop-hint">PNG, JPG, atau WebP · maks. {FOTO_MAKS_MB} MB</small>
          </div>
        )}
        <input ref={input} type="file" accept={FOTO_TIPE.join(',')} hidden onChange={e => pilihBerkas(e.target.files?.[0])} />

        {error && <p className="pf-alert pf-modal-alert" role="alert">{error}</p>}

        <footer className="pf-modal-foot">
          {user?.fotoProfil && !editor ? (
            <button type="button" className="pf-link pf-link--danger" onClick={hapus} disabled={busy}><Trash2 size={14} />Hapus foto</button>
          ) : <span />}
          <div>
            <button type="button" className="pf-btn pf-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
            <button type="button" className="pf-btn pf-btn--primary" onClick={simpan} disabled={!diubah || busy}>
              {busy ? <LoaderCircle size={16} className="pf-spin" /> : <Check size={16} />}Simpan foto
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
