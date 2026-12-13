import './UnandLogo.css';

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
