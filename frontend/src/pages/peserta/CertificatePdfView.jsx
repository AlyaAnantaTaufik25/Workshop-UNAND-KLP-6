import { useEffect, useRef, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Menampilkan PDF sertifikat resmi dari server (template, tata letak, tanda tangan, QR)
 * sebagai gambar di halaman — tampilannya persis sama dengan PDF yang diunduh,
 * dan tetap tampil di ponsel (tanpa penampil PDF bawaan browser).
 */
export default function CertificatePdfView({ blob, title }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | error

  useEffect(() => {
    if (!blob) return undefined;
    let batal = false;
    let task = null;
    let pdf = null;
    const gambar = async () => {
      try {
        const data = new Uint8Array(await blob.arrayBuffer());
        pdf = await pdfjsLib.getDocument({ data }).promise;
        if (batal) return;
        const page = await pdf.getPage(1);
        const canvas = canvasRef.current;
        if (batal || !canvas) return;
        const lebar = wrapRef.current?.clientWidth || 800;
        const dasar = page.getViewport({ scale: 1 });
        // Resolusi tinggi agar teks tajam (layar retina), tampil selebar wadah
        const skala = (lebar / dasar.width) * Math.min(3, Math.max(2, window.devicePixelRatio || 1));
        const viewport = page.getViewport({ scale: skala });
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        task = page.render({ canvasContext: canvas.getContext('2d'), viewport });
        await task.promise;
        if (!batal) setState('ready');
      } catch (err) {
        if (!batal && err?.name !== 'RenderingCancelledException') setState('error');
      }
    };
    gambar();
    return () => {
      batal = true;
      task?.cancel();
      pdf?.destroy();
    };
  }, [blob]);

  return (
    <div ref={wrapRef} className="cd-pdf-view">
      {state === 'loading' && <p className="cd-pdf-status"><LoaderCircle size={16} className="peserta-spin" /> Memuat sertifikat…</p>}
      {state === 'error' && <p className="cd-pdf-status">Pratinjau tidak dapat ditampilkan. Gunakan tombol <b>Unduh PDF</b>.</p>}
      <canvas ref={canvasRef} role="img" aria-label={title} style={{ display: state === 'ready' ? 'block' : 'none' }} />
    </div>
  );
}
