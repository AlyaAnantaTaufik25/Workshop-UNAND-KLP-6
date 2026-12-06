import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, Check, LoaderCircle } from 'lucide-react';
import { Modal } from './components';
import { registrationsApi } from '../../api';
import FormJawaban from '../../components/FormJawaban';
import { nilaiDariJawaban, periksaJawaban, siapkanJawaban } from '../../components/formPendaftaran';

/** Melengkapi / mengubah jawaban formulir pendaftaran (mis. anggota rombongan yang didaftarkan ketua) */
export default function LengkapiFormDialog({ workshop, registration, onClose }) {
  const { reload, notify } = useOutletContext();
  const form = workshop.formPendaftaran || [];
  const jawaban = registration?.jawaban || [];
  const berkasTersimpan = Object.fromEntries(jawaban.filter(j => j.berkas).map(j => [j.questionId, j.berkas.nama]));
  const [nilai, setNilai] = useState(() => nilaiDariJawaban(form, jawaban));
  const [galat, setGalat] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const sudahAda = new Set(Object.keys(berkasTersimpan));

  const simpan = async () => {
    const g = periksaJawaban(form, nilai, sudahAda);
    setGalat(g);
    if (Object.keys(g).length) { setError('Lengkapi isian yang ditandai.'); return; }
    setSaving(true);
    setError('');
    try {
      await registrationsApi.ubahJawaban(registration.registrationId, await siapkanJawaban(form, nilai));
      notify('Formulir pendaftaran tersimpan.');
      await reload?.();
      onClose();
    } catch (err) {
      setError(err?.message || 'Formulir belum tersimpan. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return <Modal title={registration?.formBelumLengkap ? 'Lengkapi Formulir Pendaftaran' : 'Ubah Jawaban Formulir'} onClose={() => { if (!saving) onClose(); }}>
    <div className="peserta-modal-body">
      <p className="peserta-form-judul"><CalendarDays size={17} aria-hidden="true" />{workshop.title}</p>
      {registration?.rombongan && <p>Didaftarkan dalam rombongan <strong>{registration.rombongan.nama}</strong>{registration.rombongan.ketua ? ` oleh ${registration.rombongan.ketua}` : ''}.</p>}
      <FormJawaban form={form} nilai={nilai} onChange={v => { setNilai(v); if (Object.keys(galat).length) { const g = periksaJawaban(form, v, sudahAda); setGalat(g); if (!Object.keys(g).length) setError(''); } }} galat={galat} berkasTersimpan={berkasTersimpan} disabled={saving} />
      {error && <p className="peserta-inline-error" role="alert">{error}</p>}
    </div>
    <footer>
      <button className="peserta-button peserta-button--secondary" disabled={saving} onClick={onClose}>Batal</button>
      <button className="peserta-button" disabled={saving} onClick={simpan}>{saving ? <LoaderCircle size={17} className="peserta-spin" /> : <Check size={17} />}{saving ? 'Menyimpan…' : 'Simpan Jawaban'}</button>
    </footer>
  </Modal>;
}
