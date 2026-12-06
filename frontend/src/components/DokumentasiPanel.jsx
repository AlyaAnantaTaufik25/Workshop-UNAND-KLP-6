import { useRef, useState } from 'react';
import { ImagePlus, Trash2, FileDown, Camera } from 'lucide-react';
import useApi from '../hooks/useApi';
import { workshopsApi, readFileAsDataUrl } from '../api';
import { toast, dialog } from './Dialog';
import { ErrorNotice } from './RequireRole';
import './DokumentasiPanel.css';

const MAKS_MB = 5;
const MAKS_FOTO = 30;

/** Perkecil foto besar di peramban (sisi terpanjang 1600 px, JPEG) agar unggahan ringan */
async function kompres(file) {
  const dataUrl = await readFileAsDataUrl(file);
  if (file.size < 600 * 1024) return dataUrl;
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = dataUrl; });
  const skala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * skala); c.height = Math.round(img.height * skala);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85);
}

/**
 * Foto dokumentasi kegiatan untuk Laporan Pertanggungjawaban (LPJ).
 * Humas & mitra penyelenggara dapat mengunggah; foto otomatis masuk PDF LPJ.
 */
export default function DokumentasiPanel({ workshopId, nama, bolehUnggah = true }) {
  const { data: fotos = [], loading, error, reload, setData } = useApi(() => workshopsApi.dokumentasi(workshopId), [workshopId], []);
  const [keterangan, setKeterangan] = useState('');
  const [busy, setBusy] = useState(false);
  const [unduh, setUnduh] = useState(false);
  const input = useRef(null);

  const unggah = async files => {
    const list = [...files].filter(Boolean);
    if (!list.length) return;
    setBusy(true);
    let berhasil = 0;
    for (const f of list) {
      if (!/^image\/(jpe?g|png)$/.test(f.type)) { toast(`${f.name}: hanya JPG atau PNG.`, { tone: 'error' }); continue; }
      if (f.size > 15 * 1024 * 1024) { toast(`${f.name}: ukuran terlalu besar.`, { tone: 'error' }); continue; }
      try {
        const foto = await kompres(f);
        setData(await workshopsApi.tambahDokumentasi(workshopId, foto, keterangan.trim()));
        berhasil += 1;
      } catch (err) { toast(err.message || 'Foto gagal diunggah.', { tone: 'error' }); break; }
    }
    setBusy(false);
    if (input.current) input.current.value = '';
    if (berhasil) { setKeterangan(''); toast(`${berhasil} foto dokumentasi diunggah.`); }
  };

  const hapus = async f => {
    if (!(await dialog.confirm({ title: 'Hapus foto dokumentasi?', message: 'Foto ini tidak akan lagi muncul di LPJ.', confirmText: 'Hapus', tone: 'danger' }))) return;
    try { setData(await workshopsApi.hapusDokumentasi(workshopId, f.id)); toast('Foto dihapus.'); }
    catch (err) { toast(err.message, { tone: 'error' }); }
  };

  const unduhLpj = async () => {
    setUnduh(true);
    try { await workshopsApi.laporanPdf(workshopId, nama); toast('LPJ (PDF) berhasil diunduh.'); }
    catch (err) { toast(err.message || 'LPJ gagal diunduh.', { tone: 'error' }); }
    finally { setUnduh(false); }
  };

  const penuh = fotos.length >= MAKS_FOTO;
  return (
    <section className="dok" aria-label="Dokumentasi kegiatan">
      <div className="dok-head">
        <div>
          <h3>Dokumentasi Kegiatan</h3>
          <p>Foto kegiatan otomatis dilampirkan pada Laporan Pertanggungjawaban (LPJ) bersama daftar hadir, rekap evaluasi, dan jumlah sertifikat.</p>
        </div>
        <button type="button" className="dok-btn dok-btn--utama" onClick={unduhLpj} disabled={unduh}>
          <FileDown size={15} /> {unduh ? 'Menyiapkan…' : 'Unduh LPJ (PDF)'}
        </button>
      </div>

      {bolehUnggah && (
        <div className="dok-unggah">
          <input className="form-input" placeholder="Keterangan foto (opsional), mis. Sesi tanya jawab" maxLength={200} value={keterangan} onChange={e => setKeterangan(e.target.value)} disabled={busy || penuh} aria-label="Keterangan foto" />
          <input ref={input} type="file" accept="image/jpeg,image/png" multiple hidden onChange={e => unggah(e.target.files)} />
          <button type="button" className="dok-btn" onClick={() => input.current?.click()} disabled={busy || penuh}>
            <ImagePlus size={15} /> {busy ? 'Mengunggah…' : 'Unggah foto'}
          </button>
          <small>JPG/PNG · foto besar diperkecil otomatis (maks. {MAKS_MB} MB) · {fotos.length}/{MAKS_FOTO} foto</small>
        </div>
      )}

      <ErrorNotice error={error} onRetry={reload} />
      {!loading && !fotos.length ? (
        <div className="dok-kosong"><Camera size={28} aria-hidden="true" /><p>Belum ada foto dokumentasi.</p></div>
      ) : (
        <ul className="dok-grid">
          {fotos.map((f, i) => (
            <li key={f.id}>
              <a href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.keterangan || `Foto dokumentasi ${i + 1}`} loading="lazy" /></a>
              <div className="dok-cap">
                <span><b>Foto {i + 1}</b>{f.keterangan ? ` — ${f.keterangan}` : ''}<small>{f.pengunggah || ''}</small></span>
                {bolehUnggah && f.bisaHapus && (
                  <button type="button" className="dok-hapus" onClick={() => hapus(f)} aria-label={`Hapus foto ${i + 1}`}><Trash2 size={14} /></button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
