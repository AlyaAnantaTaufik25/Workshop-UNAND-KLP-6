import { useRef, useState } from 'react';
import { Eraser, LoaderCircle, PenLine } from 'lucide-react';
import { certificatesApi } from '../../api';
import FbModal from '../../components/FbModal';
import SignatureCanvas from '../../components/SignatureCanvas';
import PasswordInput from '../../components/PasswordInput';
import { toast } from '../../components/Dialog';
import StempelPicker from '../../components/StempelPicker';
import PosisiTtdEditor from '../../components/PosisiTtdEditor';
import { potongTtd, POSISI_TTD_DEFAULT } from '../../utils/potongTtd';

/**
 * TTE massal Rektor: satu gambar tanda tangan + satu kali PIN untuk beberapa pengajuan.
 * Pengajuan yang gagal (mis. statusnya sudah berubah) dilaporkan tanpa membatalkan yang lain.
 */
export default function BatchSignModal({ items, onClose, onDone, jabatan = 'Rektor Universitas Andalas', nama = 'Rektor' }) {
  const canvas = useRef(null);
  const [pin, setPin] = useState('');
  const [stamp, setStamp] = useState(null);
  // Stempel baru bisa dipakai setelah ada tanda tangan
  const [adaTtd, setAdaTtd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [posisi, setPosisi] = useState(POSISI_TTD_DEFAULT);
  const [error, setError] = useState('');
  const total = items.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0);

  const submit = async () => {
    if (canvas.current?.isEmpty()) return setError('Gambar tanda tangan Anda pada kotak di atas.');
    if (!/^\d{6}$/.test(pin)) return setError('PIN tanda tangan elektronik harus 6 digit angka.');
    setBusy(true);
    setError('');
    try {
      const raw = canvas.current.getDataURL();
      const res = await certificatesApi.signBatch(items.map(s => s.id), pin, (await potongTtd(raw).catch(() => null)) || raw, adaTtd ? stamp : null, posisi);
      const gagal = res.results.filter(r => !r.ok);
      toast(`${res.berhasil} pengajuan berhasil ditandatangani${gagal.length ? `, ${gagal.length} dilewati` : ''}.`, { tone: gagal.length ? 'warning' : 'success' });
      onDone();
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
      title={`Tandatangani ${items.length} pengajuan sekaligus`}
      subtitle={`${total.toLocaleString('id-ID')} sertifikat · satu tanda tangan & satu kali PIN untuk semua pengajuan terpilih.`}
      onClose={onClose}
      busy={busy}
      footer={<>
        <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
        <button type="button" className="fb-btn" onClick={submit} disabled={busy}>
          {busy ? <LoaderCircle size={15} className="fb-spin" /> : <PenLine size={15} />}Tandatangani {items.length} pengajuan
        </button>
      </>}
    >
      <ul className="fb-list" style={{ maxHeight: 150 }}>
        {items.map(s => (
          <li key={s.id} className="fb-item">
            <div className="fb-item-top"><strong>{s.namaKegiatan}</strong><small>{s.jumlahSertifikat} sertifikat</small></div>
            <small>{s.sumber}{s.mitra && s.mitra !== '-' ? ` · ${s.mitra}` : ''} · diajukan {s.tanggalPengajuan}</small>
          </li>
        ))}
      </ul>
      <div className="fb-field">
        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Tanda tangan
          <button type="button" className="fb-btn fb-btn--ghost" style={{ height: 30 }} onClick={() => canvas.current?.clear()} disabled={busy}><Eraser size={14} />Hapus</button>
        </span>
        <div style={{ border: '1.5px dashed #b9cec0', borderRadius: 12, background: '#fff', overflow: 'hidden' }}>
          <SignatureCanvas ref={canvas} color="#0b1f3a" lineWidth={3} height="170px" onKosongChange={k => setAdaTtd(!k)} />
        </div>
      </div>
      <div className="fb-field">
        Stempel resmi (opsional)
        <StempelPicker value={stamp} onChange={setStamp} label="Stempel" terkunci={!adaTtd} />
      </div>
      <PosisiTtdEditor ambilTtd={() => canvas.current?.getDataURL()} stempel={adaTtd ? stamp : null} value={posisi} onChange={setPosisi} jabatan={jabatan} nama={nama} disabled={busy} />
      <label className="fb-field">PIN tanda tangan elektronik
        <PasswordInput value={pin} inputMode="numeric" maxLength={6} autoComplete="off" placeholder="6 digit" onChange={e => { setPin(e.target.value.replace(/\D/g, '')); setError(''); }} />
      </label>
      {error && <p className="fb-alert" role="alert">{error}</p>}
    </FbModal>
  );
}
