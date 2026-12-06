import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import Select from '../../../components/Select';
import { JENIS_BERKAS, MAKS_PERTANYAAN, TEMPLAT_PERTANYAAN, TIPE_PERTANYAAN, pertanyaanBaru } from '../../../components/formPendaftaran';
import './FormBuilder.css';

/**
 * Penyusun form pendaftaran kustom per kegiatan (Humas/Mitra).
 * value = [{ id, label, tipe, wajib, petunjuk?, opsi?, terima? }]
 */
export default function FormBuilder({ value = [], onChange, adaPendaftar = false }) {
  const penuh = value.length >= MAKS_PERTANYAAN;
  const ubah = (i, patch) => onChange(value.map((q, j) => {
    if (j !== i) return q;
    const next = { ...q, ...patch };
    if (patch.tipe) {
      if (['pilihan', 'centang'].includes(patch.tipe) && !(next.opsi?.length)) next.opsi = ['', ''];
      if (patch.tipe === 'berkas' && !(next.terima?.length)) next.terima = ['pdf', 'jpg', 'png'];
    }
    return next;
  }));
  const pindah = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const arr = [...value];
    [arr[i], arr[j]] = [arr[j], arr[i]];
    onChange(arr);
  };
  const hapus = i => onChange(value.filter((_, j) => j !== i));
  const tambah = q => { if (!penuh) onChange([...value, q]); };

  return (
    <div className="fbd">
      <div className="fbd-templat">
        <span>Tambah cepat:</span>
        {TEMPLAT_PERTANYAAN.map(t => <button type="button" key={t.nama} className="fbd-chip" disabled={penuh} onClick={() => tambah(t.buat())}><Plus size={13} />{t.nama}</button>)}
      </div>
      {adaPendaftar && value.length > 0 && <p className="kg-hint fbd-catatan">Kegiatan ini sudah memiliki pendaftar. Jawaban lama tetap tersimpan; pertanyaan wajib yang baru akan ditandai &quot;belum lengkap&quot; pada peserta yang sudah terdaftar.</p>}

      {value.length === 0 && <p className="fbd-kosong">Belum ada pertanyaan tambahan. Peserta cukup mengonfirmasi data profilnya saat mendaftar.</p>}

      <ol className="fbd-daftar">
        {value.map((q, i) => (
          <li key={q.id} className="fbd-item">
            <div className="fbd-baris">
              <span className="fbd-no">{i + 1}</span>
              <input className="form-input fbd-label" placeholder="Tulis pertanyaan, mis. Apakah Anda membawa laptop?" maxLength={200} value={q.label} onChange={e => ubah(i, { label: e.target.value })} aria-label={`Pertanyaan ${i + 1}`} />
              <Select className="form-input form-select fbd-tipe" value={q.tipe} onChange={e => ubah(i, { tipe: e.target.value })} aria-label={`Jenis jawaban pertanyaan ${i + 1}`}>
                {TIPE_PERTANYAAN.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </Select>
            </div>

            {['pilihan', 'centang'].includes(q.tipe) && (
              <label className="fbd-sub">
                <span>Pilihan jawaban (satu per baris)</span>
                <textarea className="form-input" rows={3} value={(q.opsi || []).join('\n')} onChange={e => ubah(i, { opsi: e.target.value.split('\n') })} placeholder={'Pemula\nMenengah\nMahir'} />
              </label>
            )}
            {q.tipe === 'berkas' && (
              <div className="fbd-sub fbd-berkas" role="group" aria-label="Jenis berkas yang diterima">
                <span>Jenis berkas diterima (maks 5 MB):</span>
                {JENIS_BERKAS.map(j => {
                  const on = (q.terima || []).includes(j.value);
                  return <label key={j.value} className="fbd-cek"><input type="checkbox" checked={on} onChange={() => ubah(i, { terima: on ? q.terima.filter(t => t !== j.value) : [...(q.terima || []), j.value] })} />{j.label}</label>;
                })}
              </div>
            )}

            <div className="fbd-bawah">
              <input className="form-input fbd-petunjuk" placeholder="Petunjuk singkat (opsional)" maxLength={200} value={q.petunjuk || ''} onChange={e => ubah(i, { petunjuk: e.target.value })} aria-label={`Petunjuk pertanyaan ${i + 1}`} />
              <label className="fbd-cek fbd-wajib"><input type="checkbox" checked={Boolean(q.wajib)} onChange={e => ubah(i, { wajib: e.target.checked })} />Wajib</label>
              <div className="fbd-aksi">
                <button type="button" onClick={() => pindah(i, -1)} disabled={i === 0} aria-label="Naikkan" title="Naikkan"><ArrowUp size={15} /></button>
                <button type="button" onClick={() => pindah(i, 1)} disabled={i === value.length - 1} aria-label="Turunkan" title="Turunkan"><ArrowDown size={15} /></button>
                <button type="button" className="is-hapus" onClick={() => hapus(i)} aria-label="Hapus pertanyaan" title="Hapus pertanyaan"><Trash2 size={15} /></button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <button type="button" className="fbd-tambah" disabled={penuh} onClick={() => tambah(pertanyaanBaru())}><Plus size={15} />{penuh ? `Maksimal ${MAKS_PERTANYAAN} pertanyaan` : 'Tambah pertanyaan'}</button>
    </div>
  );
}
