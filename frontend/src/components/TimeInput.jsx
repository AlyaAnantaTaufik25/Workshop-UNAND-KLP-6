import { formatJamKetik, lengkapiJam } from '../utils/formatJam';

/**
 * Input jam 24 jam yang memformat otomatis ke "HH:MM" saat diketik (semua portal).
 * onChange menerima string jam (bukan event).
 */
export default function TimeInput({ value, onChange, onBlur, className = 'form-input', placeholder = '09:00', ...rest }) {
  return (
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
}
