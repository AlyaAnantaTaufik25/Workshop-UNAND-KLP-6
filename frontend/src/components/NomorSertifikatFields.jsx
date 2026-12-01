import './nomor-sertifikat.css';
import { contohNomor } from '../utils/nomorSertifikat';

/**
 * Isian penomoran sertifikat:
 *  - "urut": sistem memberi nomor berurutan ke setiap peserta ({n} = nomor urut)
 *  - "sama": satu nomor untuk semua peserta
 * value: { nomorMode, nomorFormat, nomorAwal }, onChange(next)
 */
export default function NomorSertifikatFields({ value, onChange, disabled = false, jumlahPeserta }) {
  const v = { nomorMode: 'urut', nomorFormat: '', nomorAwal: 1, ...value };
  const set = (k, x) => onChange({ ...v, [k]: x });
  const urut = v.nomorMode !== 'sama';
  return (
    <fieldset className="ns" disabled={disabled}>
      <legend className="ns-legend">Nomor sertifikat</legend>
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
          <span>{urut ? 'Format nomor' : 'Nomor sertifikat'}</span>
          <input className="form-input" value={v.nomorFormat} onChange={e => set('nomorFormat', e.target.value)}
            placeholder={urut ? 'Contoh: {n}/UN16/WS/XI/2026' : 'Contoh: 045/UN16/WS/XI/2026'} maxLength={120} />
        </label>
        {urut && (
          <label className="ns-field ns-awal">
            <span>Mulai dari</span>
            <input className="form-input" type="number" min={1} value={v.nomorAwal} onChange={e => set('nomorAwal', e.target.value)} />
          </label>
        )}
      </div>
      <p className="ns-hint">
        {urut
          ? <>Tulis <code>{'{n}'}</code> di posisi nomor urut. Contoh hasil: <b>{contohNomor(v, 1, jumlahPeserta)}</b>, <b>{contohNomor(v, 2, jumlahPeserta)}</b>, …</>
          : <>Semua peserta menerima nomor: <b>{contohNomor(v)}</b>. Keaslian tiap sertifikat tetap dibedakan lewat kode QR unik.</>}
      </p>
    </fieldset>
  );
}
