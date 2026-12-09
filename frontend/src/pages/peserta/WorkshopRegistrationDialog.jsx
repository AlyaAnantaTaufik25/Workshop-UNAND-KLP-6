import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertCircle, Check, LoaderCircle } from 'lucide-react';
import { Modal } from './components';
import { getWorkshopLocation } from './data';
import { ONLINE_MEETING_NOTICE } from './meetingAccess';
import FormJawaban from '../../components/FormJawaban';
import { periksaJawaban, siapkanJawaban } from '../../components/formPendaftaran';

export default function WorkshopRegistrationDialog({ workshop, action, onClose, onSuccess }) {
  const { profile, register, cancelRegistration, notify } = useOutletContext();
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const form = workshop.formPendaftaran || [];
  const [nilai, setNilai] = useState({});
  const [galat, setGalat] = useState({});
  const cancelling = action === 'cancel';
  const close = () => { if (!saving) onClose(); };
  const confirm = async () => {
    if (saving || (!cancelling && !agreed)) return;
    if (!cancelling && form.length) {
      const g = periksaJawaban(form, nilai);
      setGalat(g);
      if (Object.keys(g).length) { setError('Lengkapi isian formulir pendaftaran yang ditandai.'); return; }
    }
    setSaving(true);
    setError('');
    try {
      const success = await (cancelling ? cancelRegistration(workshop.id) : register(workshop.id, form.length ? await siapkanJawaban(form, nilai) : undefined));
      if (!success) { setError('Perubahan belum tersimpan. Periksa status kegiatan dan coba lagi.'); return; }
      notify(cancelling ? 'Pendaftaran dibatalkan. Kursi Anda telah dilepas.' : 'Pendaftaran berhasil. Kursi Anda telah dikonfirmasi.');
      onClose();
      onSuccess?.();
    } catch (failure) {
      setError(failure?.message || 'Perubahan belum tersimpan. Silakan coba kembali.');
    } finally {
      setSaving(false);
    }
  };

  return <Modal title={cancelling ? 'Batalkan Pendaftaran?' : 'Konfirmasi Pendaftaran'} onClose={close}>
    <div className="peserta-modal-body"><h3>{workshop.title}</h3><p>{workshop.date} &middot; {workshop.time}</p>
      {cancelling ? <div className="peserta-rejection"><AlertCircle size={20} /><p>Kursi Anda akan dilepas untuk peserta lain. Anda perlu mendaftar kembali jika ingin mengikuti kegiatan.</p></div>
        : <><dl className="peserta-summary"><div><dt>Nama peserta</dt><dd>{profile.nama}</dd></div><div><dt>NIM</dt><dd>{profile.nim || '—'}</dd></div><div><dt>Lokasi</dt><dd>{getWorkshopLocation(workshop)}</dd></div></dl>{form.length > 0 && <><h4 className="peserta-form-judul">Formulir pendaftaran</h4><FormJawaban form={form} nilai={nilai} onChange={v => { setNilai(v); if (Object.keys(galat).length) { const g = periksaJawaban(form, v); setGalat(g); if (!Object.keys(g).length) setError(''); } }} galat={galat} disabled={saving} /></>}{workshop.mode === 'online' && <p className="peserta-registration-note">{ONLINE_MEETING_NOTICE}</p>}<label className="peserta-checkbox"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} disabled={saving} /><span>Saya memastikan data peserta sudah benar dan bersedia mengikuti kegiatan.</span></label></>}
      {error && <p className="peserta-inline-error" role="alert">{error}</p>}
    </div>
    <footer><button className="peserta-button peserta-button--secondary" disabled={saving} onClick={close}>{cancelling ? 'Tetap Ikut' : 'Kembali'}</button><button className={`peserta-button${cancelling ? ' peserta-button--danger' : ''}`} disabled={saving || (!cancelling && !agreed)} onClick={confirm}>{saving ? <LoaderCircle size={17} className="peserta-spin" /> : <Check size={17} />}{saving ? 'Menyimpan…' : cancelling ? 'Ya, Batalkan' : 'Konfirmasi Daftar'}</button></footer>
  </Modal>;
}
