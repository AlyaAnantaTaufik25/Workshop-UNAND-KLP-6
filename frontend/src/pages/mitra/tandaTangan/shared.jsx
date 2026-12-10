/* Konstanta & komponen bantu bersama (dipindah dari TandaTanganMitra.jsx) */
import { useRef, useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import GarisTtd from '../../../components/GarisTtd';

/* ------------------------------------------------------------------ */
/* Canvas Tanda Tangan — mendukung Pen & Eraser, expose via ref        */
/* ------------------------------------------------------------------ */
export const SignatureCanvas = forwardRef(({ tool, lineWidth, color, onKosongChange }, ref) => {
  const canvasRef = useRef(null);
  const isDrawing = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  // Keterangan "Tanda tangan di atas garis" disembunyikan setelah mulai menggambar
  const [kosong, setKosong] = useState(true);
  // Beri tahu induk (mis. stempel baru aktif setelah ada tanda tangan)
  useEffect(() => { onKosongChange?.(kosong); }, [kosong, onKosongChange]);

  const getPos = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if (e.touches && e.touches[0]) {
      return {
        x: (e.touches[0].clientX - rect.left) * scaleX,
        y: (e.touches[0].clientY - rect.top) * scaleY,
      };
    }
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const start = (e) => {
    e.preventDefault();
    isDrawing.current = true;
    setKosong(false);
    lastPos.current = getPos(e);
  };

  const draw = (e) => {
    if (!isDrawing.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pos = getPos(e);
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : (color || '#000000');
    ctx.lineWidth = tool === 'eraser' ? (lineWidth || 3) * 6 : (lineWidth || 3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    lastPos.current = pos;
  };

  const end = (e) => {
    if (!isDrawing.current) return;
    e.preventDefault();
    isDrawing.current = false;
  };

  useImperativeHandle(ref, () => ({
    getDataURL: () => canvasRef.current?.toDataURL('image/png'),
    clear: () => {
      setKosong(true);
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    /** Gambar tanda tangan yang diunggah ditempatkan di tengah kanvas (menggantikan coretan) */
    loadImage: (dataUrl) => new Promise((resolve, reject) => {
      setKosong(false);
      const canvas = canvasRef.current;
      if (!canvas) return resolve();
      const img = new Image();
      img.onload = () => {
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const k = Math.min((canvas.width * 0.9) / img.width, (canvas.height * 0.85) / img.height, 1.5);
        const w = img.width * k; const h = img.height * k;
        ctx.globalCompositeOperation = 'source-over';
        ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
        ctx.restore();
        resolve();
      };
      img.onerror = () => reject(new Error('Gambar tanda tangan tidak dapat dibaca'));
      img.src = dataUrl;
    }),
    isEmpty: () => {
      const canvas = canvasRef.current;
      if (!canvas) return true;
      const ctx = canvas.getContext('2d');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      return !data.some((v) => v !== 0);
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.width = canvas.offsetWidth * window.devicePixelRatio;
      canvas.height = canvas.offsetHeight * window.devicePixelRatio;
      const ctx = canvas.getContext('2d');
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    }
  }, []);

  return (
    <div className="ttd-kanvas-wrap">
      <canvas
        ref={canvasRef}
        style={{
          width: '100%',
          height: '220px',
          border: '1.5px solid #d1d5db',
          borderRadius: '6px',
          background: '#ffffff',
          touchAction: 'none',
          cursor: tool === 'eraser' ? 'cell' : 'crosshair',
          display: 'block',
        }}
        onMouseDown={start}
        onMouseMove={draw}
        onMouseUp={end}
        onMouseLeave={end}
        onTouchStart={start}
        onTouchMove={draw}
        onTouchEnd={end}
      />
      <GarisTtd kosong={kosong} />
    </div>
  );
});

// oxlint-disable-next-line react/only-export-components -- sengaja diekspor bersama komponen (API bersama modul ini)
export const statusConfig = {
  'menunggu-ttd': {
    label: 'Menunggu TTD',
    className: 'mitra-badge mitra-badge-menunggu',
  },
  // Kegiatan 2 mitra: pimpinan instansi ini sudah tanda tangan, tinggal mitra lainnya
  'menunggu-mitra-lain': {
    label: 'Menunggu TTD Mitra Lain',
    className: 'mitra-badge mitra-badge-diproses',
  },
  'menunggu-sekretariat': {
    label: 'Di Sekretariat Rektor',
    className: 'mitra-badge mitra-badge-diproses',
  },
  'siap-dikirim': {
    label: 'Siap Dikirim',
    className: 'mitra-badge mitra-badge-diproses',
  },
  'menunggu-rektor': {
    label: 'Menunggu Rektor',
    className: 'mitra-badge mitra-badge-diproses',
  },
  'diterbitkan': {
    label: 'Terkirim ke Peserta',
    className: 'mitra-badge mitra-badge-sudah-ttd',
  },
  'sudah-ditandatangani': {
    label: 'Sudah Ditandatangani',
    className: 'mitra-badge mitra-badge-sudah-ttd',
  },
  'selesai': {
    label: 'Selesai',
    className: 'mitra-badge mitra-badge-selesai-proses',
  },
};
