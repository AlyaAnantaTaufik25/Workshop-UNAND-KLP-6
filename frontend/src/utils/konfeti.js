/**
 * Efek konfeti ringan (canvas, tanpa pustaka). Dipakai untuk merayakan momen peserta:
 * absensi tercatat hadir dan sertifikat baru terbit.
 *
 *   konfeti();                       // ledakan dari tengah atas
 *   konfeti({ jumlah: 80, asal: { x: 0.5, y: 0.6 } });
 *
 * Tidak dijalankan bila pengguna memilih "kurangi animasi" (prefers-reduced-motion).
 */
const WARNA = ['#14532d', '#16a34a', '#facc15', '#f59e0b', '#0ea5e9', '#ec4899', '#a855f7'];

export default function konfeti({ jumlah = 140, durasi = 2600, asal = { x: 0.5, y: 0.35 } } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '9999' });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return; }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const resize = () => { canvas.width = window.innerWidth * dpr; canvas.height = window.innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  resize();
  window.addEventListener('resize', resize);

  const W = () => window.innerWidth;
  const H = () => window.innerHeight;
  const partikel = Array.from({ length: jumlah }, () => {
    const sudut = (Math.random() * Math.PI) + Math.PI; // ke atas (setengah lingkaran atas)
    const laju = 6 + Math.random() * 9;
    return {
      x: W() * asal.x, y: H() * asal.y,
      vx: Math.cos(sudut) * laju * (0.6 + Math.random() * 0.8),
      vy: Math.sin(sudut) * laju - Math.random() * 3,
      w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
      warna: WARNA[Math.floor(Math.random() * WARNA.length)],
      bulat: Math.random() < 0.3,
    };
  });

  const mulai = performance.now();
  const frame = (now) => {
    const t = now - mulai;
    ctx.clearRect(0, 0, W(), H());
    const pudar = t > durasi - 700 ? Math.max(0, (durasi - t) / 700) : 1;
    for (const p of partikel) {
      p.vy += 0.28; // gravitasi
      p.vx *= 0.99;
      p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save();
      ctx.globalAlpha = pudar;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.warna;
      if (p.bulat) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.rot * 2)) + 2);
      ctx.restore();
    }
    if (t < durasi) requestAnimationFrame(frame);
    else { window.removeEventListener('resize', resize); canvas.remove(); }
  };
  requestAnimationFrame(frame);
}

/**
 * Rayakan sekali saja per kunci (mis. id sertifikat) — disimpan di localStorage.
 * Mengembalikan daftar kunci baru yang dirayakan.
 */
export function konfetiSekali(namespace, kunci = []) {
  try {
    const key = `wu_konfeti_${namespace}`;
    const sudah = new Set(JSON.parse(localStorage.getItem(key) || '[]'));
    const baru = kunci.map(String).filter(k => !sudah.has(k));
    if (!baru.length) return [];
    localStorage.setItem(key, JSON.stringify([...sudah, ...baru].slice(-500)));
    konfeti();
    return baru;
  } catch {
    return [];
  }
}
