import './nomor-sertifikat.css';
import { AlertTriangle } from 'lucide-react';
import { contohNomor, galatNomor } from '../utils/nomorSertifikat';

/**
 * Isian penomoran sertifikat:
 *  - "urut": sistem memberi nomor berurutan ke setiap peserta ({n} = nomor urut)
 *  - "sama": satu nomor untuk semua peserta
 * value: { nomorMode, nomorFormat, nomorAwal }, onChange(next)
 */
export default function NomorSertifikatFields({ value, onChange, disabled = false, jumlahPeserta, bare = false, required = false }) {
  const v = { nomorMode: 'urut', nomorFormat: '', nomorAwal: 1, ...value };
  const set = (k, x) => onChange({ ...v, [k]: x });
  const urut = v.nomorMode !== 'sama';
  const galat = galatNomor(v);
  return (
    <fieldset className={`ns${bare ? ' ns--bare' : ''}`} disabled={disabled}>
      {/* bare: dipakai di dalam kartu yang sudah berjudul "Nomor Sertifikat" */}
      <legend className={bare ? undefined : 'ns-legend'}>Nomor sertifikat</legend>
      <div className="ns-modes" role="radiogroup" aria-label="Cara penomoran">
        <label className={urut ? 'is-active' : ''}>
          <input type="radio" name="nomorMode" checked={urut} onChange={() => set('nomorMode', 'urut')} />
          <span><strong>Urut otomatis</strong><small>Sistem memberi nomor berbeda ke setiap peserta</small></span>
        </label>
        <label className={!urut ? 'is-active' : ''}>
          <input type="radio" name="nomorMode" checked={!urut} onChange={() => set('nomorMode', 'sama')} />
          <span><strong>Satu nomor untuk semua</strong><small>Semua peserta memakai nomor yang sama</small></span>
        </label>
      </div>
      <div className="ns-row">
        <label className="ns-field ns-format">
          <span>
            {urut ? 'Format nomor' : 'Nomor sertifikat'}
            {required && !disabled && <span style={{ color: '#dc2626' }}> *</span>}
          </span>
          <input className={`form-input${galat ? ' is-invalid' : ''}`} aria-invalid={Boolean(galat)} value={v.nomorFormat} onChange={e => set('nomorFormat', e.target.value)}
            placeholder={urut ? 'Contoh: {n}/UN16/WS/XI/2026' : 'Contoh: 045/UN16/WS/XI/2026'} maxLength={120} required={required} />
        </label>
        {urut && (
          <label className="ns-field ns-awal">
            <span>Mulai dari</span>
            <input className="form-input" type="number" min={1} value={v.nomorAwal} onChange={e => set('nomorAwal', e.target.value)} />
          </label>
        )}
      </div>
      {galat && <p className="ns-galat" role="alert"><AlertTriangle size={15} aria-hidden="true" />{galat}</p>}
      <p className="ns-hint">
        {urut
          ? galat ? <>Contoh format yang benar: <code>{'{n}/UN16/WS/XI/2026'}</code></>
          : String(v.nomorFormat || '').trim()
            ? <>Tulis <code>{'{n}'}</code> di posisi nomor urut. Contoh hasil: <b>{contohNomor(v, 1, jumlahPeserta)}</b>, <b>{contohNomor(v, 2, jumlahPeserta)}</b>, …</>
            : required
              ? <>Wajib diisi sebelum diteruskan ke Rektor. Tulis <code>{'{n}'}</code> di posisi nomor urut (contoh: <code>{'{n}/UN16/WS/XI/2026'}</code>).</>
              : <>Kosongkan untuk memakai <b>nomor otomatis sistem</b>, atau tulis format dengan <code>{'{n}'}</code> di posisi nomor urut.</>
          : <>Semua peserta menerima nomor: <b>{contohNomor(v)}</b>. Keaslian tiap sertifikat tetap dibedakan lewat kode QR unik.</>}
      </p>
    </fieldset>
  );
}
