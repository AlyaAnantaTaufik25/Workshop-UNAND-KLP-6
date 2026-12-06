import { FileUp, Paperclip, X } from 'lucide-react';
import { JENIS_BERKAS } from './formPendaftaran';
import './FormJawaban.css';

/**
 * Isian form pendaftaran kustom untuk peserta.
 * nilai = { [questionId]: string | string[] | File }
 * berkasTersimpan = { [questionId]: namaBerkas } (mode ubah — boleh tidak diunggah ulang)
 */
export default function FormJawaban({ form, nilai, onChange, galat = {}, berkasTersimpan = {}, disabled = false }) {
  if (!form?.length) return null;
  const set = (id, v) => onChange({ ...nilai, [id]: v });
  return (
    <div className="fj">
      {form.map((q, i) => {
        const v = nilai[q.id];
        const idInput = `fj-${q.id}`;
        const err = galat[q.id];
        return (
          <fieldset key={q.id} className={`fj-item${err ? ' is-error' : ''}`} disabled={disabled}>
            <legend>
              <span className="fj-no">{i + 1}.</span> {q.label}
              {q.wajib ? <b className="fj-wajib" aria-label="wajib"> *</b> : <small className="fj-opsional"> (opsional)</small>}
            </legend>
            {q.petunjuk && <p className="fj-petunjuk">{q.petunjuk}</p>}

            {q.tipe === 'teks' && <input id={idInput} type="text" maxLength={300} value={v || ''} onChange={e => set(q.id, e.target.value)} aria-invalid={Boolean(err)} />}
            {q.tipe === 'angka' && <input id={idInput} type="number" inputMode="decimal" value={v ?? ''} onChange={e => set(q.id, e.target.value)} aria-invalid={Boolean(err)} />}
            {q.tipe === 'paragraf' && <textarea id={idInput} rows={3} maxLength={2000} value={v || ''} onChange={e => set(q.id, e.target.value)} aria-invalid={Boolean(err)} />}

            {q.tipe === 'ya-tidak' && (
              <div className="fj-opsi fj-opsi--baris" role="radiogroup">
                {[['ya', 'Ya'], ['tidak', 'Tidak']].map(([val, label]) => (
                  <label key={val} className={v === val ? 'is-on' : ''}><input type="radio" name={idInput} checked={v === val} onChange={() => set(q.id, val)} />{label}</label>
                ))}
              </div>
            )}
            {q.tipe === 'pilihan' && (
              <div className="fj-opsi" role="radiogroup">
                {q.opsi.map(o => <label key={o} className={v === o ? 'is-on' : ''}><input type="radio" name={idInput} checked={v === o} onChange={() => set(q.id, o)} />{o}</label>)}
              </div>
            )}
            {q.tipe === 'centang' && (
              <div className="fj-opsi">
                {q.opsi.map(o => {
                  const arr = Array.isArray(v) ? v : [];
                  const on = arr.includes(o);
                  return <label key={o} className={on ? 'is-on' : ''}><input type="checkbox" checked={on} onChange={() => set(q.id, on ? arr.filter(x => x !== o) : [...arr, o])} />{o}</label>;
                })}
              </div>
            )}

            {q.tipe === 'berkas' && (() => {
              const terima = q.terima || ['pdf', 'jpg', 'png'];
              const accept = terima.map(t => JENIS_BERKAS.find(j => j.value === t)?.ext).filter(Boolean).join(',');
              const tersimpan = berkasTersimpan[q.id];
              return (
                <div className="fj-berkas">
                  {v instanceof File ? (
                    <div className="fj-berkas-terpilih"><Paperclip size={15} /><span>{v.name}</span><small>{v.size < 1024 * 1024 ? `${Math.max(1, Math.round(v.size / 1024))} KB` : `${(v.size / 1024 / 1024).toFixed(1)} MB`}</small>
                      <button type="button" onClick={() => set(q.id, null)} aria-label="Hapus berkas"><X size={15} /></button></div>
                  ) : tersimpan ? <div className="fj-berkas-terpilih is-tersimpan"><Paperclip size={15} /><span>{tersimpan}</span><small>tersimpan</small></div> : null}
                  <label className="fj-berkas-pilih">
                    <FileUp size={16} /> {v instanceof File || tersimpan ? 'Ganti berkas' : 'Pilih berkas'}
                    <input id={idInput} type="file" accept={accept} onChange={e => { const f = e.target.files?.[0]; if (f) set(q.id, f); e.target.value = ''; }} />
                  </label>
                  <small className="fj-petunjuk">{terima.map(t => t.toUpperCase()).join(', ')} · maks 5 MB</small>
                </div>
              );
            })()}
            {err && <p className="fj-galat" role="alert">{err}</p>}
          </fieldset>
        );
      })}
    </div>
  );
}
