import { useEffect, useState } from 'react';
import { CalendarCheck, LoaderCircle, Search } from 'lucide-react';
import FbModal from './FbModal';
import { certificatesApi } from '../api';
import { toast } from './Dialog';
import './feedback.css';
import './pakai-template.css';

/**
 * Pakai satu template untuk SATU kegiatan yang sudah selesai (satu template = satu kegiatan).
 * Daftar hanya berisi kegiatan yang sertifikatnya belum diterbitkan & dapat dipilih.
 * Humas: kegiatan UNAND langsung diajukan ke Sekretariat Rektor; kegiatan bermitra dikirim ke mitra.
 * Mitra: template dipasang pada pengajuan sertifikat kegiatan instansinya.
 */
export default function PakaiTemplateModal({ template, peran = 'humas', onClose, onDone }) {
  const [daftar, setDaftar] = useState(null);
  const [error, setError] = useState('');
  const [pilih, setPilih] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let off = false;
    certificatesApi.kegiatanTemplate(template.id)
      .then(d => { if (!off) setDaftar(d || []); })
      .catch(err => { if (!off) { setDaftar([]); setError(err.message); } });
    return () => { off = true; };
  }, [template.id]);

  const kata = q.trim().toLowerCase();
  const tampil = (daftar || []).filter(w => !kata || w.nama.toLowerCase().includes(kata));
  const bisa = (daftar || []).filter(w => w.bisa);

  const simpan = async () => {
    if (!pilih) return setError('Pilih satu kegiatan.');
    setBusy(true); setError('');
    try {
      const res = await certificatesApi.pakaiTemplate(template.id, [pilih]);
      const gagal = res.results.filter(r => !r.ok);
      if (gagal.length) toast(`Template tidak dapat dipakai: ${gagal[0].message}`, { tone: 'warning' });
      else toast(`Template dipakai untuk "${res.results[0]?.nama || 'kegiatan'}".`, { tone: 'success' });
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const keterangan = peran === 'mitra'
    ? 'Template dipasang pada sertifikat kegiatan instansi Anda, lalu pimpinan menandatangani dari menu Tanda Tangan.'
    : 'Kegiatan UNAND langsung diajukan ke Sekretariat Rektor. Kegiatan bermitra dikirim ke mitra untuk ditandatangani pimpinannya.';

  return (
    <FbModal
      wide
      title={`Pakai template: ${template.nama}`}
      subtitle={`Satu template hanya untuk satu kegiatan. Yang ditampilkan hanya kegiatan selesai yang sertifikatnya belum diterbitkan. ${keterangan}`}
      onClose={onClose}
      busy={busy}
      footer={<>
        <span className="pt-ringkas">{pilih ? '1 dipilih' : 'Belum dipilih'} · {bisa.length} kegiatan tersedia</span>
        <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
        <button type="button" className="fb-btn" onClick={simpan} disabled={busy || !pilih}>
          {busy ? <LoaderCircle size={15} className="fb-spin" /> : <CalendarCheck size={15} />}
          {peran === 'mitra' ? 'Pakai template' : 'Pakai & kirim'}
        </button>
      </>}
    >
      <label className="fb-cari">
        <Search size={15} aria-hidden="true" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari kegiatan selesai…" aria-label="Cari kegiatan" />
      </label>
      {daftar === null ? <p className="fb-empty">Memuat kegiatan…</p>
        : tampil.length === 0 ? <p className="fb-empty">{daftar.length ? 'Tidak ada kegiatan yang cocok.' : 'Tidak ada kegiatan selesai yang sertifikatnya belum diterbitkan.'}</p>
          : (
            <ul className="pt-list">
              {tampil.map(w => (
                <li key={w.id} className={w.bisa ? '' : 'is-off'}>
                  <label>
                    <input type="radio" name="pt-kegiatan" checked={pilih === w.id} disabled={!w.bisa || busy} onChange={() => setPilih(w.id)} />
                    <span className="pt-info">
                      <strong>{w.nama}</strong>
                      <small>
                        {w.tanggal}{peran !== 'mitra' ? ` · ${w.bermitra ? 'Bermitra — dikirim ke mitra' : 'UNAND — diajukan ke Sekretariat'}` : ''}
                        {w.templateSaatIni ? ` · Sekarang: ${w.templateSaatIni}` : ''}
                      </small>
                    </span>
                    {!w.bisa && <span className="pt-alasan">{w.alasan}</span>}
                  </label>
                </li>
              ))}
            </ul>
          )}
      {error && <p className="fb-alert" role="alert">{error}</p>}
    </FbModal>
  );
}
