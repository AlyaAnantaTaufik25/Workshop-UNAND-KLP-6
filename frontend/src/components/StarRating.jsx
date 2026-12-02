import { useId, useState } from 'react';
import { Star } from 'lucide-react';
import './feedback.css';

const LABEL = ['', 'Sangat kurang', 'Kurang', 'Cukup', 'Baik', 'Sangat baik'];

/** Bintang hanya-tampil (mis. rata-rata 4,3) */
export function Stars({ value = 0, size = 14, className = '' }) {
  const v = Number(value) || 0;
  return (
    <span className={`fb-stars ${className}`} role="img" aria-label={`${v.toLocaleString('id-ID')} dari 5 bintang`}>
      {[1, 2, 3, 4, 5].map(i => (
        <span key={i} className="fb-star-wrap" style={{ width: size, height: size }}>
          <Star size={size} className="fb-star-bg" aria-hidden="true" />
          <span className="fb-star-fill" style={{ width: `${Math.max(0, Math.min(1, v - i + 1)) * 100}%` }}>
            <Star size={size} aria-hidden="true" />
          </span>
        </span>
      ))}
    </span>
  );
}

/** Masukan bintang 1–5 yang dapat diakses keyboard (radiogroup) */
export default function StarRating({ value, onChange, label, size = 30, optional = false }) {
  const id = useId();
  const [hover, setHover] = useState(0);
  const shown = hover || value || 0;
  return (
    <div className="fb-rate">
      <span className="fb-rate-label" id={id}>{label}{optional && <small> (opsional)</small>}</span>
      <div className="fb-rate-row" role="radiogroup" aria-labelledby={id} onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map(i => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={value === i}
            aria-label={`${i} bintang — ${LABEL[i]}`}
            className={`fb-rate-star${i <= shown ? ' is-on' : ''}`}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(0)}
            onClick={() => onChange(optional && value === i ? null : i)}
          >
            <Star size={size} aria-hidden="true" />
          </button>
        ))}
        <span className="fb-rate-text" aria-live="polite">{shown ? LABEL[shown] : 'Pilih bintang'}</span>
      </div>
    </div>
  );
}
