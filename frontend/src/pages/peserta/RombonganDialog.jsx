import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LoaderCircle, UserPlus, Users, XCircle } from 'lucide-react';
import { Modal } from './components';
import { registrationsApi } from '../../api';
import './rombongan.css';

const STATUS = {
  terdaftar: { label: 'Terdaftar', icon: CheckCircle2, tone: 'ok' },
  'sudah-terdaftar': { label: 'Sudah terdaftar', icon: CheckCircle2, tone: 'netral' },
  'tidak-ditemukan': { label: 'Akun tidak ditemukan', icon: XCircle, tone: 'gagal' },
  gagal: { label: 'Gagal', icon: XCircle, tone: 'gagal' },
};
const STATUS_ANGGOTA = { terdaftar: 'Terdaftar', hadir: 'Hadir', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };

const pisahkan = teks => [...new Set(teks.split(/[\s,;]+/).map(x => x.trim()).filter(Boolean))];

/**
 * Pendaftaran rombongan: satu peserta (mis. ketua himpunan) mendaftarkan beberapa anggota
 * sekaligus memakai email atau NIM akun peserta mereka.
 */
export default function RombonganDialog({ workshop, sudahTerdaftar, onClose }) {
  const { reload, notify } = useOutletContext();
  const [rombongan, setRombongan] = useState(undefined);
  const [nama, setNama] = useState('');
  const [teks, setTeks] = useState('');
  const [ikut, setIkut] = useState(!sudahTerdaftar);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [hasil, setHasil] = useState(null);

  useEffect(() => {
    let aktif = true;
    registrationsApi.rombongan(workshop.id)
      .then(r => { if (!aktif) return; setRombongan(r); if (r?.nama) setNama(r.nama); })
      .catch(() => { if (aktif) setRombongan(null); });
    return () => { aktif = false; };
  }, [workshop.id]);

  const anggota = pisahkan(teks);
  const kirim = async () => {
    if (saving) return;
    if (!nama.trim()) { setError('Isi nama rombongan, misalnya "HIMA Sistem Informasi".'); return; }
    if (!anggota.length && !ikut) { setError('Masukkan minimal satu email atau NIM anggota.'); return; }
    if (anggota.length > 30) { setError('Maksimal 30 anggota per pengiriman.'); return; }
    setSaving(true);
    setError('');
    try {
      const res = await registrationsApi.daftarRombongan({ workshopId: workshop.id, namaRombongan: nama.trim(), anggota, ikutSertakanSaya: ikut && !sudahTerdaftar });
      setHasil(res);
      setRombongan(res.rombongan);
      setTeks('');
      const n = res.hasil.filter(h => h.status === 'terdaftar').length;
      notify(n ? `${n} anggota rombongan berhasil didaftarkan.` : 'Tidak ada anggota baru yang terdaftar.');
      reload?.();
    } catch (err) {
      setError(err?.message || 'Rombongan belum terdaftar. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return <Modal title="Daftar sebagai Rombongan" wide onClose={() => { if (!saving) onClose(); }}>
    <div className="peserta-modal-body rb">
      <h3>{workshop.title}</h3>
      <p>Daftarkan beberapa anggota sekaligus (misalnya pengurus himpunan). Setiap anggota harus sudah memiliki akun peserta; mereka akan menerima notifikasi pendaftaran.</p>

      {hasil && <section className="rb-hasil" aria-live="polite">
        <h4>Hasil pendaftaran</h4>
        <ul>{hasil.hasil.map(h => { const s = STATUS[h.status] || STATUS.gagal; const Icon = s.icon; return <li key={h.kunci} className={`is-${s.tone}`}><Icon size={16} /><span><strong>{h.nama || h.kunci}</strong>{h.nama && <small>{h.kunci}</small>}</span><em>{s.label}</em>{h.pesan && h.status !== 'sudah-terdaftar' && <small className="rb-pesan">{h.pesan}</small>}</li>; })}</ul>
        {hasil.perluLengkapiForm && <p className="rb-catatan"><AlertCircle size={15} />Kegiatan ini memiliki pertanyaan wajib. Setiap anggota perlu melengkapi formulir pendaftaran di menu Workshop Saya.</p>}
      </section>}

      <div className="rb-form">
        <label className="rb-field"><span>Nama rombongan</span><input value={nama} maxLength={120} onChange={e => setNama(e.target.value)} placeholder="HIMA Sistem Informasi" disabled={saving} /></label>
        <label className="rb-field"><span>Email atau NIM anggota</span>
          <textarea rows={5} value={teks} onChange={e => setTeks(e.target.value)} placeholder={'2111522001\nanggota@student.unand.ac.id\n…'} disabled={saving} />
          <small>Satu per baris (atau pisahkan dengan koma). {anggota.length ? `${anggota.length} anggota` : ''}{anggota.length > 30 ? ' — maksimal 30' : ''}</small>
        </label>
        {!sudahTerdaftar && <label className="peserta-checkbox"><input type="checkbox" checked={ikut} onChange={e => setIkut(e.target.checked)} disabled={saving} /><span>Daftarkan saya juga sebagai anggota rombongan</span></label>}
      </div>

      {error && <p className="peserta-inline-error" role="alert">{error}</p>}

      <section className="rb-anggota">
        <h4><Users size={16} />Rombongan saya{rombongan?.nama ? `: ${rombongan.nama}` : ''}</h4>
        {rombongan === undefined ? <p className="rb-kosong"><LoaderCircle size={15} className="peserta-spin" />Memuat…</p>
          : !rombongan?.anggota?.length ? <p className="rb-kosong">Belum ada anggota yang Anda daftarkan pada kegiatan ini.</p>
            : <table><thead><tr><th>Nama</th><th>Email</th><th>Status</th></tr></thead><tbody>{rombongan.anggota.map(a => <tr key={a.registrationId}><td>{a.nama}{a.ketua && <small className="rb-ketua">ketua</small>}</td><td>{a.email}</td><td>{STATUS_ANGGOTA[a.status] || a.status}</td></tr>)}</tbody></table>}
      </section>
    </div>
    <footer>
      <button className="peserta-button peserta-button--secondary" disabled={saving} onClick={onClose}>Tutup</button>
      <button className="peserta-button" disabled={saving || (!anggota.length && !(ikut && !sudahTerdaftar))} onClick={kirim}>{saving ? <LoaderCircle size={17} className="peserta-spin" /> : <UserPlus size={17} />}{saving ? 'Mendaftarkan…' : `Daftarkan ${anggota.length + (ikut && !sudahTerdaftar ? 1 : 0) || ''} anggota`}</button>
    </footer>
  </Modal>;
}
