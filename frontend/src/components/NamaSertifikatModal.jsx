import { useMemo, useState } from 'react';
import { Check, LoaderCircle, RotateCcw, Search } from 'lucide-react';
import FbModal from './FbModal';
import { certificatesApi } from '../api';
import { toast } from './Dialog';
import './penerima-modal.css';

/**
 * Mitra penerbit mengisi nama yang dicetak di sertifikat untuk setiap penerima
 * (mis. menambah gelar atau membetulkan ejaan). Kosongkan → kembali ke nama akun peserta.
 * penerima: [{ userId, nama, namaAkun, namaKustom, email }]
 */
export default function NamaSertifikatModal({ submissionId, penerima = [], onClose, onSaved }) {
  const awal = useMemo(() => Object.fromEntries(penerima.map(p => [p.userId, p.nama])), [penerima]);
  const [nama, setNama] = useState(awal);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const kata = q.trim().toLowerCase();
  const tampil = kata ? penerima.filter(p => `${p.namaAkun} ${nama[p.userId] || ''} ${p.email || ''}`.toLowerCase().includes(kata)) : penerima;
  const bersih = v => String(v || '').replace(/\s+/g, ' ').trim();
  const berubah = penerima.filter(p => bersih(nama[p.userId]) !== bersih(awal[p.userId]));
  const kustom = penerima.filter(p => bersih(nama[p.userId]) && bersih(nama[p.userId]) !== p.namaAkun).length;

  const simpan = async () => {
    const salah = penerima.find(p => { const v = bersih(nama[p.userId]); return v && v.length < 3; });
    if (salah) return setError(`Nama untuk ${salah.namaAkun} minimal 3 karakter (kosongkan untuk memakai nama akun).`);
    if (!berubah.length) return onClose();
    setBusy(true); setError('');
    try {
      const hasil = await certificatesApi.ubahNamaPenerima(submissionId, berubah.map(p => ({ userId: p.userId, nama: bersih(nama[p.userId]) })));
      toast(`${berubah.length} nama di sertifikat disimpan.`, { tone: 'success' });
      onSaved?.(hasil);
      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan nama.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FbModal
      wide
      title={`Nama di sertifikat (${penerima.length} penerima)`}
      subtitle="Isi nama persis seperti yang akan tercetak di sertifikat, mis. dengan gelar. Kosongkan untuk memakai nama akun peserta."
      onClose={onClose}
      busy={busy}
      footer={<>
        <span className="ns-ringkas">{kustom} nama khusus{berubah.length ? ` · ${berubah.length} belum disimpan` : ''}</span>
        <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
        <button type="button" className="fb-btn" onClick={simpan} disabled={busy}>
          {busy ? <LoaderCircle size={15} className="fb-spin" /> : <Check size={15} />}Simpan Nama
        </button>
      </>}
    >
      <label className="pm-search">
        <Search size={16} aria-hidden="true" />
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Cari nama atau email…" aria-label="Cari penerima" />
        {kata && <small>{tampil.length} hasil</small>}
      </label>
      {tampil.length === 0 ? <p className="pm-kosong">Tidak ada penerima yang cocok.</p> : (
        <ol className="pm-list ns-list">
          {tampil.map(p => {
            const v = nama[p.userId] ?? '';
            const beda = bersih(v) && bersih(v) !== p.namaAkun;
            return (
              <li key={p.userId}>
                <span className="pm-no">{penerima.indexOf(p) + 1}</span>
                <div className="ns-isi">
                  <input
                    className={`ns-input${beda ? ' is-kustom' : ''}`}
                    value={v}
                    maxLength={150}
                    placeholder={p.namaAkun}
                    aria-label={`Nama di sertifikat untuk ${p.namaAkun}`}
                    onChange={e => { setNama(n => ({ ...n, [p.userId]: e.target.value })); setError(''); }}
                    disabled={busy}
                  />
                  <small>Akun: {p.namaAkun}{p.email ? ` · ${p.email}` : ''}</small>
                </div>
                {beda ? (
                  <button type="button" className="ns-reset" title="Kembalikan ke nama akun" aria-label={`Kembalikan nama ${p.namaAkun}`}
                    onClick={() => setNama(n => ({ ...n, [p.userId]: p.namaAkun }))} disabled={busy}>
                    <RotateCcw size={13} />
                  </button>
                ) : <span className="pm-tag ns-tag">Nama akun</span>}
              </li>
            );
          })}
        </ol>
      )}
      {error && <p className="fb-alert" role="alert">{error}</p>}
    </FbModal>
  );
}
