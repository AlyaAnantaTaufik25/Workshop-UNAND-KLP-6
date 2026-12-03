import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Move, QrCode, RotateCcw, PenLine, Wand2 } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import './template-layout.css';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Editor tata letak isian di atas berkas template (PDF/PNG/JPG) yang diunggah.
 * Rumus posisi & ukuran SAMA dengan backend (services/certificateLayout.js & certificatePdf.service.js):
 *  x / y = titik tengah isian dalam persen halaman (y dari atas),
 *  ukuran tampil = size × u × (lebar tampil ÷ lebar halaman), u = min(lebar, tinggi) ÷ 595.
 */
const SERIF = 'Times New Roman, serif';
const SANS = 'Helvetica, Arial, sans-serif';
const LAYOUT_FIELDS = [
  { key: 'nama', label: 'Nama peserta', min: 12, max: 60, kind: 'text', font: SERIF, weight: 700, required: true, sample: () => '{{Nama Peserta}}' },
  { key: 'nomor', label: 'Nomor sertifikat', min: 6, max: 24, kind: 'text', sample: d => `Nomor: ${d.nomor}` },
  { key: 'keterangan', label: 'Keterangan peserta', min: 7, max: 24, kind: 'text', optional: true, sample: () => 'atas partisipasinya sebagai peserta workshop' },
  { key: 'kegiatan', label: 'Nama kegiatan', min: 8, max: 36, kind: 'text', weight: 700, optional: true, sample: d => d.kegiatan },
  { key: 'tanggal', label: 'Tanggal pelaksanaan', min: 6, max: 24, kind: 'text', optional: true, sample: () => 'Dilaksanakan 2 Desember 2026 - Padang, 2 Desember 2026' },
  { key: 'ttd', label: 'Tanda tangan & stempel', min: 7, max: 16, kind: 'ttd' },
  { key: 'qr', label: 'QR verifikasi', min: 36, max: 120, kind: 'qr' },
  { key: 'kode', label: 'Kode keaslian', min: 5, max: 12, kind: 'text', sample: () => 'Kode keaslian: 7D5838F313D7' },
];

const DEFAULT_LAYOUT = {
  nomor: { show: true, x: 50, y: 29, size: 10.5 },
  nama: { show: true, x: 50, y: 40, size: 30 },
  keterangan: { show: true, x: 50, y: 50, size: 12 },
  kegiatan: { show: true, x: 50, y: 54.5, size: 16 },
  tanggal: { show: true, x: 50, y: 59.5, size: 10.5 },
  ttd: { show: true, x: 50, y: 75, size: 10 },
  qr: { show: true, x: 90, y: 86, size: 62 },
  kode: { show: true, x: 22, y: 92, size: 7 },
};

const REQUIRED_KEYS = new Set(LAYOUT_FIELDS.filter(f => f.required).map(f => f.key));
const mergeLayout = l => Object.fromEntries(Object.entries(DEFAULT_LAYOUT).map(([k, v]) => [k, { ...v, ...(l?.[k] || {}), ...(REQUIRED_KEYS.has(k) ? { show: true } : {}) }]));

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const SNAP = 1.5; // jarak (persen) untuk menempel ke garis tengah
const INK_LIMIT = 0.035; // proporsi tepi tajam (huruf/garis) di bawah isian → dianggap menimpa desain

/** Muat halaman pertama berkas → { draw(canvas, cssWidth), pageW, pageH } */
async function loadPage(source) {
  const bytes = source instanceof Blob ? new Uint8Array(await source.arrayBuffer()) : new Uint8Array(await (await fetch(source)).arrayBuffer());
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  if (isPdf) {
    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    return {
      pageW: vp.width, pageH: vp.height,
      draw: async (canvas, cssW, dpr = window.devicePixelRatio || 1) => {
        const v = page.getViewport({ scale: (cssW / vp.width) * dpr });
        canvas.width = v.width; canvas.height = v.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise;
      },
    };
  }
  const url = URL.createObjectURL(new Blob([bytes]));
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Gambar tidak dapat dibaca')); i.src = url; });
  const pageW = 842; const pageH = Math.round((img.naturalHeight / img.naturalWidth) * pageW);
  return {
    pageW, pageH,
    draw: async (canvas, cssW, dpr = window.devicePixelRatio || 1) => {
      canvas.width = cssW * dpr; canvas.height = (cssW * pageH / pageW) * dpr;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    },
  };
}

/**
 * Peta "tinta" desain: tandai piksel bertepi tajam (huruf, garis, logo) lalu simpan sebagai
 * integral image agar kepadatan tinta pada kotak mana pun bisa dihitung cepat.
 * Koordinat dalam satuan halaman (1 unit = 1 pt).
 */
async function buildInkMap(doc) {
  const c = document.createElement('canvas');
  await doc.draw(c, doc.pageW, 1);
  const w = c.width; const h = c.height;
  const px = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const sum = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const edge = (x + 1 < w && Math.abs(lum[i] - lum[i + 1]) > 55) || (y + 1 < h && Math.abs(lum[i] - lum[i + w]) > 55) ? 1 : 0;
      row += edge;
      sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row;
    }
  }
  const s = w / doc.pageW;
  return r => {
    const x0 = clamp(Math.floor(r.x0 * s), 0, w); const x1 = clamp(Math.ceil(r.x1 * s), 0, w);
    const y0 = clamp(Math.floor(r.y0 * s), 0, h); const y1 = clamp(Math.ceil(r.y1 * s), 0, h);
    const area = (x1 - x0) * (y1 - y0);
    if (area <= 0) return 0;
    const at = (x, y) => sum[y * (w + 1) + x];
    return (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / area;
  };
}

let measureCtx;
const textWidth = (text, size, font, weight) => {
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = `${weight || 400} ${size}px ${font || SANS}`;
  return measureCtx.measureText(text).width;
};

/** Kotak isian dalam satuan halaman (sama dengan yang dicetak backend) */
function fieldBox(f, l, doc, data) {
  const u = Math.min(doc.pageW, doc.pageH) / 595;
  let w; let h;
  if (f.kind === 'qr') { w = h = l.size * u; }
  else if (f.kind === 'ttd') { const kk = l.size / 10; w = 190 * kk * u; h = 100 * kk * u; }
  else { const size = l.size * u; w = textWidth(f.sample(data), size, f.font, f.weight) + 4; h = size * 1.25; }
  const cx = (l.x / 100) * doc.pageW; const cy = (l.y / 100) * doc.pageH;
  return { x0: cx - w / 2, x1: cx + w / 2, y0: cy - h / 2, y1: cy + h / 2, w, h };
}

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** Isian teks opsional yang menimpa teks desain → disembunyikan (desain sudah memuatnya) */
function autoHide(layout, doc, ink, data) {
  const hidden = [];
  const next = { ...layout };
  for (const f of LAYOUT_FIELDS) {
    if (!f.optional || !next[f.key].show) continue;
    if (ink(fieldBox(f, next[f.key], doc, data)) > INK_LIMIT) { next[f.key] = { ...next[f.key], show: false }; hidden.push(f.label); }
  }
  return { next, hidden };
}

export default function TemplateLayoutEditor({ source, value, onChange, sample = {}, disabled = false }) {
  const layout = mergeLayout(value);
  const wrap = useRef(null);
  const canvas = useRef(null);
  const [doc, setDoc] = useState(null);
  const [ink, setInk] = useState(null);
  const [error, setError] = useState('');
  const [cssW, setCssW] = useState(0);
  const [active, setActive] = useState('nama');
  const [guide, setGuide] = useState(false);
  const [notice, setNotice] = useState('');
  const drag = useRef(null);
  const latest = useRef({ value, onChange, sample });
  useEffect(() => { latest.current = { value, onChange, sample }; });

  const data = { nomor: sample.nomor || '001/UN16/WS/XII/2026', kegiatan: sample.kegiatan || 'Nama Kegiatan' };

  // Muat berkas template + analisis area yang sudah berisi teks/gambar desain
  useEffect(() => {
    let off = false;
    if (!source) return undefined;
    loadPage(source).then(async d => {
      if (off) return;
      setDoc(d); setError(''); setNotice('');
      const map = await buildInkMap(d).catch(() => null);
      if (off || !map) return;
      setInk(() => map);
      // Template baru (belum pernah diatur): sembunyikan isian yang sudah tercetak di desain
      const cur = latest.current;
      if (!cur.value) {
        const dt = { nomor: cur.sample.nomor || '001/UN16/WS/XII/2026', kegiatan: cur.sample.kegiatan || 'Nama Kegiatan' };
        const { next, hidden } = autoHide(mergeLayout(null), d, map, dt);
        cur.onChange(next);
        if (hidden.length) setNotice(`${hidden.join(', ')} disembunyikan otomatis karena desain Anda sudah memuat teks di posisi itu.`);
      }
    }).catch(() => { if (!off) setError('Berkas template tidak dapat ditampilkan. Pastikan berkas PDF/PNG/JPG tidak rusak.'); });
    return () => { off = true; };
  }, [source]);

  // Lebar area tampil (responsif)
  useEffect(() => {
    if (!wrap.current) return undefined;
    const ro = new ResizeObserver(([e]) => setCssW(Math.round(e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, [doc]);

  useEffect(() => { if (doc && cssW && canvas.current) doc.draw(canvas.current, cssW); }, [doc, cssW]);

  const set = (key, patch) => onChange({ ...layout, [key]: { ...layout[key], ...patch } });

  /** Batasi agar seluruh kotak isian tetap di dalam halaman & tempelkan ke garis tengah */
  const place = (key, x, y) => {
    const f = LAYOUT_FIELDS.find(ff => ff.key === key);
    const b = doc ? fieldBox(f, layout[key], doc, data) : { w: 0, h: 0 };
    const hw = doc ? (b.w / 2 / doc.pageW) * 100 : 0;
    const hh = doc ? (b.h / 2 / doc.pageH) * 100 : 0;
    let nx = clamp(x, Math.min(50, hw), Math.max(50, 100 - hw));
    const ny = clamp(y, Math.min(50, hh), Math.max(50, 100 - hh));
    const snapped = Math.abs(nx - 50) <= SNAP;
    if (snapped) nx = 50;
    return { x: Math.round(nx * 2) / 2, y: Math.round(ny * 2) / 2, snapped };
  };

  const startDrag = (key, e) => {
    if (disabled) return;
    e.preventDefault();
    setActive(key);
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = key;
  };
  const moveDrag = e => {
    const key = drag.current;
    if (!key || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const { x, y, snapped } = place(key, ((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
    setGuide(snapped);
    set(key, { x, y });
  };
  const endDrag = () => { drag.current = null; setGuide(false); };
  const onKey = (key, e) => {
    const step = e.shiftKey ? 2 : 0.5;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d || disabled) return;
    e.preventDefault();
    const { x, y } = place(key, layout[key].x + d[0], layout[key].y + d[1]);
    set(key, { x, y });
  };
  const rapikan = () => {
    if (!doc || !ink) return;
    const { next, hidden } = autoHide(mergeLayout(null), doc, ink, data);
    onChange(next);
    setNotice(hidden.length ? `${hidden.join(', ')} disembunyikan karena desain Anda sudah memuat teks di posisi itu.` : 'Posisi dikembalikan ke bawaan.');
  };

  if (!source) return <p className="tle-empty">Pilih berkas desain terlebih dahulu untuk mengatur letak isian.</p>;
  if (error) return <p className="tle-error" role="alert">{error}</p>;

  const k = doc && cssW ? cssW / doc.pageW : 0;
  const u = doc ? Math.min(doc.pageW, doc.pageH) / 595 : 1;
  const px = size => size * u * k; // ukuran pada layar
  const act = LAYOUT_FIELDS.find(f => f.key === active) || LAYOUT_FIELDS[0];

  // Periksa tumpang tindih: antar-isian & dengan teks/gambar desain
  const shown = doc ? LAYOUT_FIELDS.filter(f => layout[f.key].show) : [];
  const boxes = Object.fromEntries(shown.map(f => [f.key, fieldBox(f, layout[f.key], doc, data)]));
  const issues = {};
  shown.forEach((a, i) => shown.slice(i + 1).forEach(b => {
    if (overlaps(boxes[a.key], boxes[b.key])) {
      (issues[a.key] ||= []).push(`bertumpuk dengan ${b.label.toLowerCase()}`);
      (issues[b.key] ||= []).push(`bertumpuk dengan ${a.label.toLowerCase()}`);
    }
  }));
  if (ink) shown.forEach(f => { if (ink(boxes[f.key]) > INK_LIMIT) (issues[f.key] ||= []).unshift('menimpa teks/gambar desain'); });
  const issueKeys = Object.keys(issues);

  return (
    <div className="tle">
      <div className="tle-stage-wrap">
        <div
          ref={wrap}
          className={`tle-stage${doc ? '' : ' is-loading'}`}
          style={doc ? { aspectRatio: `${doc.pageW} / ${doc.pageH}` } : undefined}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <canvas ref={canvas} className="tle-canvas" aria-hidden="true" />
          {!doc && <span className="tle-loading">Memuat desain…</span>}
          {guide && <span className="tle-guide" aria-hidden="true" />}
          {shown.map(f => {
            const l = layout[f.key];
            const style = { left: `${l.x}%`, top: `${l.y}%` };
            let body;
            if (f.kind === 'qr') {
              const s = px(l.size);
              body = <span className="tle-qr" style={{ width: s, height: s }}><QrCode size={Math.max(12, s * 0.6)} /></span>;
            } else if (f.kind === 'ttd') {
              const kk = l.size / 10;
              body = <span className="tle-ttd" style={{ width: px(190 * kk), height: px(100 * kk), fontSize: Math.max(9, px(10 * kk)) }}><PenLine size={Math.max(12, px(16 * kk))} />Tanda tangan · stempel</span>;
            } else {
              body = <span className="tle-text" style={{ fontSize: px(l.size), fontFamily: f.font || SANS, fontWeight: f.weight || 400 }}>{f.sample(data)}</span>;
            }
            return (
              <button
                type="button"
                key={f.key}
                className={`tle-chip${active === f.key ? ' is-active' : ''}${issues[f.key] ? ' is-warn' : ''}`}
                style={style}
                onPointerDown={e => startDrag(f.key, e)}
                onFocus={() => setActive(f.key)}
                onKeyDown={e => onKey(f.key, e)}
                aria-label={`${f.label} — geser untuk memindahkan (panah keyboard juga bisa)`}
                title={issues[f.key] ? `${f.label} ${issues[f.key].join(', ')}` : f.label}
                disabled={disabled}
              >
                {body}
              </button>
            );
          })}
        </div>
        <p className="tle-help"><Move size={13} aria-hidden="true" /> Geser kotak isian ke area kosong pada desain. <strong>{'{{Nama Peserta}}'}</strong>, nomor, TTD, dan QR otomatis diisi sistem dari akun setiap peserta yang hadir.</p>
      </div>

      <aside className="tle-panel" aria-label="Pengaturan isian">
        {notice && <p className="tle-notice">{notice}</p>}
        {issueKeys.length > 0 && (
          <div className="tle-warn" role="status">
            <AlertTriangle size={15} aria-hidden="true" />
            <div>
              <b>{issueKeys.length} isian perlu dirapikan</b>
              <ul>{issueKeys.map(key => <li key={key}><button type="button" onClick={() => setActive(key)}>{LAYOUT_FIELDS.find(f => f.key === key).label}</button> {issues[key][0]}.</li>)}</ul>
              <small>Geser ke area kosong, kecilkan ukurannya, atau sembunyikan bila sudah tercetak di desain.</small>
            </div>
          </div>
        )}
        <ul className="tle-list">
          {LAYOUT_FIELDS.map(f => (
            <li key={f.key} className={`${active === f.key ? 'is-active' : ''}${issues[f.key] ? ' is-warn' : ''}`}>
              <button type="button" className="tle-list-name" onClick={() => setActive(f.key)}>
                {f.label}{issues[f.key] && <AlertTriangle size={12} aria-label="perlu dirapikan" />}
              </button>
              <button type="button" className="tle-eye" onClick={() => !f.required && set(f.key, { show: !layout[f.key].show })} disabled={disabled || f.required}
                title={f.required ? `${f.label} wajib tampil karena diisi otomatis dari akun peserta` : undefined}
                aria-label={`${layout[f.key].show ? 'Sembunyikan' : 'Tampilkan'} ${f.label}`} aria-pressed={layout[f.key].show}>
                {layout[f.key].show ? <Eye size={15} /> : <EyeOff size={15} />}
              </button>
            </li>
          ))}
        </ul>
        <div className="tle-size">
          <label htmlFor="tle-size">{act.kind === 'qr' ? 'Ukuran QR' : act.kind === 'ttd' ? 'Ukuran blok tanda tangan' : 'Ukuran huruf'} — {act.label}</label>
          <input id="tle-size" type="range" min={act.min} max={act.max} step={0.5} value={layout[act.key].size}
            onChange={e => set(act.key, { size: Number(e.target.value) })} disabled={disabled || !layout[act.key].show} />
          <small>{layout[act.key].show ? `${layout[act.key].size} · posisi ${layout[act.key].x}%, ${layout[act.key].y}%` : 'Isian ini disembunyikan'}</small>
          {layout[act.key].show && layout[act.key].x !== 50 && (
            <button type="button" className="tle-link" onClick={() => set(act.key, { x: 50 })} disabled={disabled}>Ratakan ke tengah</button>
          )}
        </div>
        <button type="button" className="tle-reset" onClick={rapikan} disabled={disabled || !ink}><Wand2 size={14} />Atur ulang otomatis</button>
        <button type="button" className="tle-reset tle-reset--plain" onClick={() => { onChange(mergeLayout(null)); setNotice(''); }} disabled={disabled}><RotateCcw size={14} />Kembalikan posisi bawaan</button>
        <p className="tle-note">Isian yang sudah tercetak di desain Anda (mis. kalimat keterangan, nama kegiatan, atau tanggal) sebaiknya disembunyikan agar tidak tercetak dua kali.</p>
      </aside>
    </div>
  );
}
