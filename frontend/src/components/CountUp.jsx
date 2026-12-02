import { useEffect, useRef, useState } from 'react';

const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Angka yang "berhitung" naik saat pertama tampil (mis. 0 → 933, 0% → 69%).
 * Nilai non-angka ditampilkan apa adanya. Menghormati prefers-reduced-motion.
 */
export default function CountUp({ value, duration = 900 }) {
  const text = String(value ?? '');
  const match = /^(\D*)(\d[\d.]*)(.*)$/.exec(text);
  const target = match ? Number(match[2].replace(/\./g, '')) : NaN;
  const [shown, setShown] = useState(() => (Number.isFinite(target) && !reduceMotion() ? 0 : target));
  const from = useRef(0);

  useEffect(() => {
    if (!Number.isFinite(target)) return undefined;
    if (reduceMotion()) return undefined;
    const start = performance.now();
    const awal = from.current;
    let frame;
    const tick = now => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(awal + (target - awal) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  if (!match || !Number.isFinite(target)) return <>{text}</>;
  const angka = reduceMotion() ? target : shown;
  return <>{match[1]}{angka.toLocaleString('id-ID')}{match[3]}</>;
}
