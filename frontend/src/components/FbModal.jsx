import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './feedback.css';

/** Modal ringan bergaya kaca: Esc / klik luar menutup (kecuali sedang memproses) */
export default function FbModal({ title, subtitle, onClose, busy = false, wide = false, children, footer }) {
  const titleId = useId();
  const box = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    box.current?.querySelector('input, textarea, select, button:not(.fb-modal-x)')?.focus();
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [busy, onClose]);
  return createPortal(
    <div className="fb-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={box} className={`fb-modal${wide ? ' fb-modal--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fb-modal-head">
          <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" className="fb-modal-x" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </header>
        <div className="fb-modal-body">{children}</div>
        {footer && <footer className="fb-modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
