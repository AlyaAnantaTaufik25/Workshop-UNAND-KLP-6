import { useState } from 'react';
import { Award, Download, Send, CheckCircle2, Clock3 } from 'lucide-react';
import useApi from '../hooks/useApi';
import { certificatesApi } from '../api';
import { dialog, toast } from './Dialog';
import './SertifikatKegiatanPanel.css';

// Lebih dari ini → ZIP dipecah per bagian, agar tiap unduhan selesai di bawah batas waktu server
const ZIP_PER_BAGIAN = 50;

/**
 * Sertifikat yang sudah terbit untuk satu kegiatan: berapa yang sudah diunduh peserta,
 * unduh semua sekaligus (ZIP), dan kirim ulang pemberitahuan ke peserta yang belum mengunduh.
 * Tidak tampil bila belum ada sertifikat terbit.
 */
export default function SertifikatKegiatanPanel({ workshopId, namaKegiatan, bisaKirimUlang = true }) {
  const { data, reload } = useApi(() => certificatesApi.sertifikatKegiatan(workshopId), [workshopId], null);
  const [busy, setBusy] = useState('');
  const [tampilSemua, setTampilSemua] = useState(false);

  if (!data || !data.total) return null;
  const persen = Math.round((data.diunduh / data.total) * 100);
  const belum = data.items.filter(x => !x.diunduh);

  const unduhZip = async () => {
    setBusy('zip');
    try {
      const nama = namaKegiatan || data.nama;
      const totalBagian = Math.ceil(data.total / ZIP_PER_BAGIAN);
      if (totalBagian <= 1) {
        await certificatesApi.zipKegiatan(workshopId, nama);
        toast(`${data.total} sertifikat diunduh dalam satu berkas ZIP.`);
      } else {
        for (let bagian = 1; bagian <= totalBagian; bagian += 1) {
          setBusy(`zip:${bagian}/${totalBagian}`);
          await certificatesApi.zipKegiatan(workshopId, nama, { bagian, per: ZIP_PER_BAGIAN, totalBagian });
        }
        toast(`${data.total} sertifikat diunduh dalam ${totalBagian} berkas ZIP (maks. ${ZIP_PER_BAGIAN} per berkas).`);
      }
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally { setBusy(''); }
  };

  const kirimUlang = async () => {
    const ok = await dialog.confirm({
      title: 'Kirim ulang pemberitahuan sertifikat?',
      message: `Notifikasi dan email pengingat dikirim ke ${data.belumDiunduh} peserta yang belum mengunduh sertifikatnya. Peserta yang sudah dikirimi ulang dalam 1 jam terakhir dilewati.`,
      confirmText: 'Kirim Ulang',
    });
    if (!ok) return;
    setBusy('kirim');
    try {
      const r = await certificatesApi.kirimUlang(workshopId);
      toast(r.dikirim
        ? `Pengingat dikirim ke ${r.dikirim} peserta${r.dilewati ? ` (${r.dilewati} dilewati karena baru saja dikirimi)` : ''}.`
        : 'Semua peserta yang belum mengunduh baru saja dikirimi pengingat. Coba lagi setelah 1 jam.');
      await reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally { setBusy(''); }
  };

  const daftar = tampilSemua ? belum : belum.slice(0, 5);
  return (
    <section className="skp" aria-labelledby={`skp-${workshopId}`}>
      <div className="skp-head">
        <span className="skp-icon" aria-hidden="true"><Award size={18} /></span>
        <div className="skp-title">
          <h3 id={`skp-${workshopId}`}>Sertifikat terbit</h3>
          <p>{data.total} sertifikat · <b>{data.diunduh}</b> sudah diunduh peserta ({persen}%)</p>
        </div>
        <div className="skp-actions">
          <button type="button" className="skp-btn" onClick={unduhZip} disabled={!!busy}>
            <Download size={15} /> {busy === 'zip' ? 'Menyiapkan ZIP…' : busy.startsWith('zip:') ? `Menyiapkan ZIP ${busy.slice(4)}…` : 'Unduh Semua (ZIP)'}
          </button>
          {bisaKirimUlang && data.belumDiunduh > 0 && (
            <button type="button" className="skp-btn skp-btn-primary" onClick={kirimUlang} disabled={!!busy}>
              <Send size={15} /> {busy === 'kirim' ? 'Mengirim…' : `Kirim Ulang (${data.belumDiunduh})`}
            </button>
          )}
        </div>
      </div>
      <div className="skp-bar" role="progressbar" aria-valuenow={persen} aria-valuemin={0} aria-valuemax={100} aria-label="Sertifikat sudah diunduh">
        <span style={{ width: `${persen}%` }} />
      </div>
      {belum.length > 0 ? (
        <div className="skp-belum">
          <p className="skp-sub"><Clock3 size={13} aria-hidden="true" /> Belum mengunduh ({belum.length})</p>
          <ul>
            {daftar.map(x => (
              <li key={x.id}>
                <span className="skp-nama">{x.nama}</span>
                <span className="skp-meta">{x.nomor}{x.dikirimUlangAt ? ' · pengingat terkirim' : ''}</span>
              </li>
            ))}
          </ul>
          {belum.length > 5 && (
            <button type="button" className="skp-more" onClick={() => setTampilSemua(v => !v)}>
              {tampilSemua ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${belum.length})`}
            </button>
          )}
        </div>
      ) : (
        <p className="skp-sub skp-done"><CheckCircle2 size={14} aria-hidden="true" /> Semua peserta sudah mengunduh sertifikatnya.</p>
      )}
    </section>
  );
}
