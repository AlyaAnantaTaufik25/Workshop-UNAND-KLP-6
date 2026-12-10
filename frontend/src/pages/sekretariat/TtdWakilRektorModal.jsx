import { useRef, useState } from 'react';
import { LoaderCircle, PenLine, Upload, Trash2 } from 'lucide-react';
import { certificatesApi } from '../../api';
import FbModal from '../../components/FbModal';
import PasswordInput from '../../components/PasswordInput';
import StempelPicker from '../../components/StempelPicker';
import PosisiTtdEditor from '../../components/PosisiTtdEditor';
import { potongTtd, POSISI_TTD_DEFAULT } from '../../utils/potongTtd';
import { toast } from '../../components/Dialog';
import { siapkanGambarTandaTangan } from '../../utils/gambarTtd';
import './TtdWakilRektorModal.css';

/**
 * Sekretariat Rektor membubuhkan TTD Rektor ATAS NAMA Rektor (Rektor berhalangan & memberi mandat).
 * Gambar TTD Rektor diunggah (scan/foto, latar putih dibuat transparan), stempel opsional,
 * dasar mandat wajib, dan dikonfirmasi dengan kata sandi akun Sekretariat.
 * Penandatangan di sertifikat tetap Rektor; perwakilan tercatat di audit & verifikasi publik.
 */
export default function TtdWakilRektorModal({ sert, onClose, onDone }) {
  const input = useRef(null);
  const [ttd, setTtd] = useState(null);
  const [stamp, setStamp] = useState(null);
  const [mandat, setMandat] = useState('');
  const [setuju, setSetuju] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [posisi, setPosisi] = useState(POSISI_TTD_DEFAULT);
  const [error, setError] = useState('');

  const pilihTtd = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    try {
      setTtd(await siapkanGambarTandaTangan(file));
    } catch (err) {
      setError(err.message);
    }
  };

  const submit = async () => {
    if (!ttd) return setError('Unggah gambar tanda tangan Rektor terlebih dahulu.');
    if (mandat.trim().length < 5) return setError('Tuliskan dasar mandat (mis. nomor surat kuasa / disposisi Rektor).');
    if (!setuju) return setError('Centang pernyataan mandat dari Rektor.');
    if (!password) return setError('Masukkan kata sandi akun Anda untuk konfirmasi.');
    setBusy(true);
    setError('');
    try {
      const signature = (await potongTtd(ttd).catch(() => null)) || ttd;
      await certificatesApi.signWakilRektor(sert.id, { signature, stamp: ttd ? stamp : null, posisi, mandat: mandat.trim(), setuju, password });
      toast('Tanda tangan Rektor dibubuhkan atas nama Rektor. Sertifikat siap dikirim ke peserta.');
      onDone?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FbModal
      wide
      title="Tanda tangani a.n. Rektor"
      subtitle={`${sert.namaKegiatan} · ${sert.jumlahSertifikat} sertifikat. Gunakan hanya bila Rektor berhalangan dan telah memberi mandat.`}
      onClose={onClose}
      busy={busy}
      footer={<>
        <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
        <button type="button" className="fb-btn" onClick={submit} disabled={busy}>
          {busy ? <LoaderCircle size={15} className="fb-spin" /> : <PenLine size={15} />}Bubuhkan TTD Rektor
        </button>
      </>}
    >
      <div className="fb-field">
        Gambar tanda tangan Rektor
        <div className="ttdw-drop">
          {ttd
            ? <img src={ttd} alt="Tanda tangan Rektor" className="ttdw-img" />
            : <span className="ttdw-empty">Belum ada gambar. Unggah scan/foto tanda tangan Rektor (PNG/JPG); latar putih otomatis dibuat transparan.</span>}
        </div>
        <span style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="fb-btn fb-btn--ghost" style={{ height: 32 }} onClick={() => input.current?.click()} disabled={busy}>
            <Upload size={14} />{ttd ? 'Ganti gambar' : 'Unggah gambar'}
          </button>
          {ttd && (
            <button type="button" className="fb-btn fb-btn--ghost" style={{ height: 32, color: '#b91c1c' }} onClick={() => setTtd(null)} disabled={busy}>
              <Trash2 size={14} />Hapus
            </button>
          )}
        </span>
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp,image/*" hidden onChange={pilihTtd} />
      </div>
      <div className="fb-field">
        Stempel Rektorat (opsional)
        <StempelPicker value={stamp} onChange={setStamp} label="Stempel" terkunci={!ttd} />
      </div>
      {ttd && (
        <PosisiTtdEditor ttd={ttd} stempel={stamp} value={posisi} onChange={setPosisi}
          jabatan="Rektor Universitas Andalas" nama={sert.rektorNama || 'Rektor'} disabled={busy} />
      )}
      <label className="fb-field">Dasar mandat
        <input
          className="fb-input"
          value={mandat}
          maxLength={200}
          placeholder="mis. Surat Kuasa Rektor No. 12/UN16.R/KP/2026"
          onChange={e => { setMandat(e.target.value); setError(''); }}
        />
      </label>
      <label className="ttdw-check">
        <input type="checkbox" checked={setuju} onChange={e => { setSetuju(e.target.checked); setError(''); }} />
        <span>Saya menyatakan Rektor telah memberi mandat kepada Sekretariat untuk membubuhkan tanda tangannya pada sertifikat ini. Tindakan ini dicatat (nama saya, waktu, dasar mandat) dan Rektor akan diberi tahu.</span>
      </label>
      <label className="fb-field">Kata sandi akun Anda
        <PasswordInput value={password} autoComplete="current-password" placeholder="Konfirmasi dengan kata sandi" onChange={e => { setPassword(e.target.value); setError(''); }} />
      </label>
      {error && <p className="fb-alert" role="alert">{error}</p>}
    </FbModal>
  );
}
