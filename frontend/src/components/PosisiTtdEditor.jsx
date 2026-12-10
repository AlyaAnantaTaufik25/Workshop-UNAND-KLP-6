import { useEffect, useRef, useState } from 'react';
import { Move, RotateCcw, Stamp, PenLine } from 'lucide-react';
import { potongTtd, POSISI_TTD_DEFAULT } from '../utils/potongTtd';
import './posisi-ttd.css';

/**
 * Pratinjau blok tanda tangan sebelum TTE: geser & ubah ukuran gambar tanda tangan dan stempel.
 * Koordinat SAMA dengan backend (services/certificateLayout.js → normalizePosisiTtd):
 * slot 190 × 100 (y dari atas, garis nama di y = 70), x / y = titik tengah gambar,
 * s = skala (1 = TTD 110×48, stempel 62×62).
 */
const UKURAN = { ttd: [110, 48], stempel: [62, 62] };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const bulat = v => Math.round(v * 10) / 10;

/**
 * @param ambilTtd  () => dataURL kanvas tanda tangan (dibaca ulang setelah menggambar)
 * @param ttd       data URL tanda tangan (alternatif ambilTtd, mis. gambar unggahan)
 * @param stempel   data URL stempel (opsional)
 */
export default function PosisiTtdEditor({ ambilTtd, ttd, stempel, value, onChange, jabatan = 'Jabatan penandatangan', nama = 'Nama penandatangan', disabled = false }) {
  const posisi = { ttd: { ...POSISI_TTD_DEFAULT.ttd, ...(value?.ttd || {}) }, stempel: { ...POSISI_TTD_DEFAULT.stempel, ...(value?.stempel || {}) } };
  const slot = useRef(null);
  const drag = useRef(null);
  const [gambarTtd, setGambarTtd] = useState(null);
  const [aktif, setAktif] = useState('ttd');
  const latest = useRef({ posisi, onChange });
  useEffect(() => { latest.current = { posisi, onChange }; });

  // Gambar tanda tangan dipotong ke goresannya (sama seperti yang dikirim ke server)
  useEffect(() => {
    let off = false;
    let terakhir = '';
    const segarkan = async () => {
      const raw = ttd || ambilTtd?.() || '';
      if (raw === terakhir) return;
      terakhir = raw;
      const hasil = await potongTtd(raw).catch(() => null);
      if (!off) setGambarTtd(hasil);
    };
    segarkan();
    if (!ambilTtd || ttd) return () => { off = true; };
    const t = setInterval(segarkan, 1200);
    const up = () => setTimeout(segarkan, 50);
    window.addEventListener('pointerup', up);
    return () => { off = true; clearInterval(t); window.removeEventListener('pointerup', up); };
  }, [ambilTtd, ttd]);

  const ubah = (key, patch) => {
    const { posisi: p, onChange: oc } = latest.current;
    oc({ ...p, [key]: { ...p[key], ...patch } });
  };

  const mulai = (key) => (e) => {
    if (disabled) return;
    e.preventDefault();
    setAktif(key);
    const rect = slot.current.getBoundingClientRect();
    drag.current = { key, rect, sx: e.clientX, sy: e.clientY, x0: posisi[key].x, y0: posisi[key].y };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const gerak = (e) => {
    const d = drag.current;
    if (!d) return;
    const x = clamp(d.x0 + ((e.clientX - d.sx) / d.rect.width) * 190, 0, 190);
    const y = clamp(d.y0 + ((e.clientY - d.sy) / d.rect.height) * 100, 0, 100);
    ubah(d.key, { x: bulat(x), y: bulat(y) });
  };
  const selesai = () => { drag.current = null; };

  const geserKeyboard = (key) => (e) => {
    const langkah = e.shiftKey ? 5 : 1;
    const arah = { ArrowLeft: [-langkah, 0], ArrowRight: [langkah, 0], ArrowUp: [0, -langkah], ArrowDown: [0, langkah] }[e.key];
    if (!arah || disabled) return;
    e.preventDefault();
    ubah(key, { x: clamp(posisi[key].x + arah[0], 0, 190), y: clamp(posisi[key].y + arah[1], 0, 100) });
  };

  const gaya = (key) => {
    const [bw, bh] = UKURAN[key]; const p = posisi[key];
    return {
      left: `${((p.x - (bw * p.s) / 2) / 190) * 100}%`, top: `${p.y - (bh * p.s) / 2}%`,
      width: `${((bw * p.s) / 190) * 100}%`, height: `${bh * p.s}%`,
    };
  };

  const item = (key, src, label, Icon) => (
    <div
      role="button" tabIndex={0} aria-label={`${label} — geser untuk memindahkan (panah keyboard untuk menggeser)`}
      className={`pt-item pt-item--${key}${aktif === key ? ' is-active' : ''}${src ? '' : ' is-kosong'}`}
      style={gaya(key)}
      onPointerDown={mulai(key)} onPointerMove={gerak} onPointerUp={selesai} onPointerCancel={selesai}
      onKeyDown={geserKeyboard(key)} onFocus={() => setAktif(key)}
    >
      {src ? <img src={src} alt="" draggable={false} /> : <span><Icon size={14} />{label}</span>}
    </div>
  );

  const adaStempel = Boolean(stempel && gambarTtd);
  const act = aktif === 'stempel' && !adaStempel ? 'ttd' : aktif;

  return (
    <div className="pt">
      <div className="pt-head">
        <strong><Move size={14} aria-hidden="true" /> Atur posisi tanda tangan{adaStempel ? ' & stempel' : ''}</strong>
        <span>Pratinjau blok tanda tangan seperti tercetak di sertifikat. Geser gambar, lalu atur ukurannya.</span>
      </div>
      <div className="pt-slot" ref={slot}>
        <span className="pt-jabatan">{jabatan}</span>
        {item('ttd', gambarTtd, 'Tanda tangan', PenLine)}
        {/* Stempel di ATAS tanda tangan; hanya tampil bila tanda tangan sudah ada */}
        {adaStempel && item('stempel', stempel, 'Stempel', Stamp)}
        <span className="pt-garis" aria-hidden="true" />
        <span className="pt-nama">{nama}</span>
        <span className="pt-ket">Ditandatangani secara elektronik</span>
      </div>
      <div className="pt-kontrol">
        {adaStempel && (
          <div className="pt-tab" role="tablist" aria-label="Pilih gambar">
            <button type="button" role="tab" aria-selected={act === 'ttd'} onClick={() => setAktif('ttd')}><PenLine size={13} />Tanda tangan</button>
            <button type="button" role="tab" aria-selected={act === 'stempel'} onClick={() => setAktif('stempel')}><Stamp size={13} />Stempel</button>
          </div>
        )}
        <label className="pt-ukuran">
          Ukuran {act === 'stempel' ? 'stempel' : 'tanda tangan'}
          <input type="range" min={0.4} max={2} step={0.05} value={posisi[act].s} disabled={disabled}
            onChange={e => ubah(act, { s: Number(e.target.value) })} />
          <small>{Math.round(posisi[act].s * 100)}%</small>
        </label>
        <button type="button" className="pt-reset" disabled={disabled} onClick={() => onChange(POSISI_TTD_DEFAULT)}>
          <RotateCcw size={13} />Posisi bawaan
        </button>
      </div>
    </div>
  );
}
