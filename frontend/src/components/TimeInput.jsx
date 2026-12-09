import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { formatJamKetik, lengkapiJam } from '../utils/formatJam';
import './time-input.css';

const JAM = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MENIT = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));

/**
 * Input jam 24 jam yang memformat otomatis ke "HH:MM" saat diketik (semua portal).
 * onChange menerima string jam (bukan event).
 * `picker`: tampilkan tombol ikon jam yang membuka pilihan jam & menit (selain mengetik).
 */
export default function TimeInput({ value, onChange, onBlur, className = 'form-input', placeholder = '09:00', picker = false, ...rest }) {
  const [buka, setBuka] = useState(false);
  const wrap = useRef(null);
  const [jam = '', menit = ''] = String(value || '').split(':');

  useEffect(() => {
    if (!buka) return undefined;
    const tutup = e => { if (wrap.current && !wrap.current.contains(e.target)) setBuka(false); };
    const esc = e => { if (e.key === 'Escape') setBuka(false); };
    document.addEventListener('mousedown', tutup);
    document.addEventListener('keydown', esc);
    // Gulir ke jam/menit terpilih
    wrap.current?.querySelectorAll('.ti-kolom .is-aktif').forEach(el => el.scrollIntoView({ block: 'center' }));
    return () => { document.removeEventListener('mousedown', tutup); document.removeEventListener('keydown', esc); };
  }, [buka]);

  const input = (
    <input
      {...rest}
      className={className}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder={placeholder}
      value={value || ''}
      onChange={e => onChange?.(formatJamKetik(e.target.value, value))}
      onBlur={e => { onChange?.(lengkapiJam(e.target.value)); onBlur?.(e); }}
    />
  );
  if (!picker) return input;

  const pilihJam = j => onChange?.(`${j}:${menit.length === 2 ? menit : '00'}`);
  const pilihMenit = m => { onChange?.(`${jam.length === 2 ? jam : (placeholder || '09:00').slice(0, 2)}:${m}`); setBuka(false); };

  return (
    <span className="ti-wrap" ref={wrap}>
      {input}
      <button type="button" className="ti-btn" aria-label="Pilih jam" aria-expanded={buka} disabled={rest.disabled}
        onMouseDown={e => e.preventDefault()} onClick={() => setBuka(b => !b)}>
        <Clock size={15} aria-hidden="true" />
      </button>
      {buka && (
        <div className="ti-pop" role="dialog" aria-label="Pilih jam">
          <div className="ti-kolom" aria-label="Jam">
            <span className="ti-judul">Jam</span>
            {JAM.map(j => <button type="button" key={j} className={j === jam ? 'is-aktif' : ''} onClick={() => pilihJam(j)}>{j}</button>)}
          </div>
          <div className="ti-kolom" aria-label="Menit">
            <span className="ti-judul">Menit</span>
            {MENIT.map(m => <button type="button" key={m} className={m === menit ? 'is-aktif' : ''} onClick={() => pilihMenit(m)}>{m}</button>)}
          </div>
        </div>
      )}
    </span>
  );
}
