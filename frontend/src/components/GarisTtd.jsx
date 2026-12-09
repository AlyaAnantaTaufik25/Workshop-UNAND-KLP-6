import './garis-ttd.css';

/**
 * Panduan tempat tanda tangan di atas kanvas: tanda "×" dan garis tanda tangan.
 * Hanya tampilan (pointer-events: none) — tidak ikut tersimpan pada gambar tanda tangan.
 */
export default function GarisTtd({ kosong = true }) {
  return (
    <div className="garis-ttd" aria-hidden="true">
      <span className="garis-ttd-x">×</span>
      <span className="garis-ttd-garis" />
      {kosong && <span className="garis-ttd-ket">Tanda tangan di atas garis</span>}
    </div>
  );
}
