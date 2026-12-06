import './UnandLogo.css';

/** Logo sistem SERTA (Sistem E-Registrasi & Tanda tangan Andalas): atap gonjong dengan centang emas */
export default function SertaLogo({ className = '', size = 40 }) {
  return (
    <img
      className={`unand-logo serta-logo ${className}`.trim()}
      src={`${import.meta.env.BASE_URL}serta-logo.svg`}
      alt="Logo SERTA"
      width={size}
      height={size}
      decoding="async"
    />
  );
}
