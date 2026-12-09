import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import './password-input.css';

/**
 * Input kata sandi / PIN dengan tombol mata untuk menampilkan atau menyembunyikan isi.
 * Semua prop diteruskan ke <input>; `className` dipakai untuk input-nya.
 */
export default function PasswordInput({ className = '', wrapperClassName = '', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <span className={`ui-pw ${wrapperClassName}`.trim()}>
      <input {...props} type={show ? 'text' : 'password'} className={`${className} ui-pw-input`.trim()} />
      <button
        type="button"
        className="ui-pw-toggle"
        // Jangan ambil fokus dari kolom sandi: kursor & keyboard tetap di input
        onMouseDown={e => e.preventDefault()}
        onClick={() => setShow(v => !v)}
        aria-label={show ? 'Sembunyikan' : 'Tampilkan'}
        aria-pressed={show}
        title={show ? 'Sembunyikan' : 'Tampilkan'}
        tabIndex={0}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </span>
  );
}
