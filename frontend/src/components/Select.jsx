import { Children, Fragment, isValidElement, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search } from 'lucide-react';
import './select.css';

/**
 * Pengganti <select> dengan panel pilihan yang mengikuti desain aplikasi.
 *
 * Elemen <select> asli tetap dirender sebagai "kotak" sehingga seluruh CSS & tata letak
 * yang sudah ada tidak berubah; hanya daftar pilihan bawaan OS (yang tidak bisa dihias)
 * diganti panel kustom. Di perangkat sentuh, picker bawaan tetap dipakai.
 *
 *   <Select className="filter-select" value={v} onChange={e => setV(e.target.value)}>
 *     <option value="">Semua</option> ...
 *   </Select>
 *
 * Dropdown di FORM otomatis punya kotak pencarian (ketik untuk langsung menemukan opsi).
 * Dropdown FILTER tidak: dikenali dari kelas/wadah bernama "filter" atau opsi pertama "Semua …".
 * Paksa dengan prop searchable={true|false}.
 */

/** Ratakan children (termasuk array & fragment) menjadi daftar opsi */
function readOptions(children, out = []) {
  Children.forEach(children, child => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) { readOptions(child.props.children, out); return; }
    if (child.type === 'optgroup') { readOptions(child.props.children, out); return; }
    if (child.type === 'option') {
      const label = Children.toArray(child.props.children).join('');
      out.push({ value: child.props.value !== undefined ? String(child.props.value) : label, label, disabled: !!child.props.disabled });
    }
  });
  return out;
}

const isCoarsePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const MENU_MAX = 300;
const SEARCH_MIN_OPTIONS = 4; // daftar sangat pendek tidak perlu kotak pencarian
const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Dropdown filter (bilah filter / opsi "Semua …") tidak diberi pencarian */
function isFilterSelect(el, options) {
  if (!el) return false;
  if (/filter/i.test(el.className || '') || el.closest('[class*="filter"]')) return true;
  const first = options[0];
  return !!first && first.value === '' && /^semua\b/i.test(first.label.trim());
}

export default function Select({ children, value, defaultValue, onChange, onMouseDown, onKeyDown, onBlur, searchable, ...rest }) {
  const selectRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState(null); // null = tanpa kotak pencarian; string = kata kunci
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState(null);
  const [active, setActive] = useState(-1);
  const options = readOptions(children);
  const [innerValue, setInnerValue] = useState(defaultValue ?? '');
  const current = String(value ?? innerValue);
  // Opsi yang tampil (indeks asli dipertahankan agar pemilihan tetap tepat)
  const q = norm(query.trim());
  const shown = options.map((o, i) => ({ ...o, i })).filter(o => !q || norm(o.label).includes(q));

  // Hitung posisi panel (di bawah kotak, atau di atas bila ruang bawah sempit)
  const place = useCallback(() => {
    const el = selectRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    const wanted = Math.min(MENU_MAX, options.length * 40 + 12 + 52);
    const above = spaceBelow < wanted && spaceAbove > spaceBelow;
    setPos({
      left: Math.min(r.left, window.innerWidth - Math.max(r.width, 200) - 8),
      width: r.width,
      top: above ? undefined : r.bottom + 6,
      bottom: above ? window.innerHeight - r.top + 6 : undefined,
      maxHeight: Math.max(140, Math.min(MENU_MAX, above ? spaceAbove : spaceBelow)),
      above,
    });
  }, [options.length]);

  const openMenu = (initial = '') => {
    if (rest.disabled) return;
    const withSearch = searchable ?? (options.length >= SEARCH_MIN_OPTIONS && !isFilterSelect(selectRef.current, options));
    place();
    setSearch(withSearch ? initial : null);
    setQuery(withSearch ? initial : '');
    const start = initial ? options.findIndex(o => norm(o.label).includes(norm(initial))) : options.findIndex(o => o.value === current);
    setActive(Math.max(0, start));
    setOpen(true);
  };
  const close = () => { setOpen(false); setSearch(null); setQuery(''); };

  const choose = opt => {
    if (!opt || opt.disabled) return;
    const el = selectRef.current;
    if (value === undefined) { setInnerValue(opt.value); if (el) el.value = opt.value; } // mode tidak terkontrol
    // Bentuk event mengikuti onChange <select>: handler membaca e.target.value / e.target.name
    const target = { value: opt.value, name: rest.name, id: rest.id };
    onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
    close();
    el?.focus();
  };

  // Fokus ke kotak pencarian saat panel terbuka
  useEffect(() => {
    if (open && search !== null) searchRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleMouseDown = e => {
    onMouseDown?.(e);
    if (e.defaultPrevented || e.button !== 0 || isCoarsePointer()) return;
    e.preventDefault(); // cegah daftar bawaan OS
    selectRef.current?.focus();
    if (open) close(); else openMenu();
  };

  const move = step => {
    if (!shown.length) return;
    let k = shown.findIndex(o => o.i === active);
    for (let n = 0; n < shown.length; n += 1) {
      k = (k + step + shown.length) % shown.length;
      if (!shown[k].disabled) break;
    }
    setActive(shown[k].i);
  };

  // Keyboard di kotak pencarian
  const handleSearchKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(shown.find(o => o.i === active) || shown[0]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); selectRef.current?.focus(); }
    else if (e.key === 'Tab') close();
  };
  const onQuery = v => {
    setQuery(v);
    const nq = norm(v.trim());
    const first = options.findIndex(o => !o.disabled && (!nq || norm(o.label).includes(nq)));
    setActive(first);
  };

  const handleKeyDown = e => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || (e.altKey && e.key === 'ArrowDown') || e.key === 'F4') {
        e.preventDefault();
        openMenu();
        return;
      }
      // Dropdown form: langsung mengetik membuka panel dengan kata kunci tersebut
      const canSearch = searchable ?? (options.length >= SEARCH_MIN_OPTIONS && !isFilterSelect(selectRef.current, options));
      if (canSearch && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && !isCoarsePointer()) {
        e.preventDefault();
        openMenu(e.key);
      }
      return; // panah atas/bawah tanpa panel: biarkan perilaku bawaan (ganti nilai)
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setActive(0); }
    else if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(options[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') close();
    else if (e.key.length === 1) {
      // Lompat ke opsi berawalan huruf yang diketik
      const i = options.findIndex((o, idx) => idx > active && o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      const j = i >= 0 ? i : options.findIndex(o => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (j >= 0) setActive(j);
    }
  };

  // Tutup saat klik di luar; ikuti posisi saat scroll/resize
  useEffect(() => {
    if (!open) return undefined;
    const onDown = e => {
      if (menuRef.current?.contains(e.target) || selectRef.current?.contains(e.target)) return;
      close();
    };
    const onMove = () => place();
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, place]);

  // Pastikan opsi aktif terlihat di dalam panel
  useLayoutEffect(() => {
    if (!open || active < 0) return;
    menuRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const listId = rest.id ? `${rest.id}-list` : undefined;

  return (
    <>
      <select
        ref={selectRef}
        value={value}
        defaultValue={defaultValue}
        onChange={e => { if (value === undefined) setInnerValue(e.target.value); onChange?.(e); }}
        onMouseDown={handleMouseDown}
        onKeyDown={handleKeyDown}
        onBlur={e => { onBlur?.(e); }}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        data-ui-select-open={open || undefined}
        // Filter aktif (nilai bukan "Semua …" kosong) → diberi bingkai hijau oleh CSS
        data-filled={current !== '' || undefined}
        // Dropdown filter tanpa label: nama aksesibel diambil dari opsi placeholder (mis. "Semua jenis")
        aria-label={rest['aria-label'] || (rest['aria-labelledby'] || rest.id ? undefined : (options.find(o => o.value === '') || options[0])?.label)}
        {...rest}
      >
        {children}
      </select>
      {open && pos && createPortal(
        <div
          ref={menuRef}
          id={listId}
          className={`ui-select-menu${pos.above ? ' is-above' : ''}`}
          role="listbox"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: Math.max(pos.width, search !== null ? 240 : 0), maxHeight: pos.maxHeight + (search !== null ? 52 : 0) }}
          onMouseDown={e => { if (e.target !== searchRef.current) e.preventDefault(); }}
        >
          {search !== null && (
            <div className="ui-select-search">
              <Search size={15} aria-hidden="true" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={e => onQuery(e.target.value)}
                onKeyDown={handleSearchKey}
                placeholder="Ketik untuk mencari…"
                aria-label="Cari pilihan"
                aria-controls={listId}
                autoComplete="off"
                spellCheck={false}
              />
            </div>
          )}
          {search !== null && !shown.length && <div className="ui-select-empty">Tidak ada pilihan yang cocok.</div>}
          {shown.map(({ i, ...opt }) => {
            const selected = opt.value === current;
            return (
              <div
                key={`${opt.value}-${i}`}
                data-index={i}
                role="option"
                aria-selected={selected}
                aria-disabled={opt.disabled || undefined}
                className={`ui-select-option${selected ? ' is-selected' : ''}${i === active ? ' is-active' : ''}${opt.disabled ? ' is-disabled' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(opt)}
              >
                <span className="ui-select-option-label">{opt.label || ' '}</span>
                {selected && <Check size={15} className="ui-select-check" />}
              </div>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
