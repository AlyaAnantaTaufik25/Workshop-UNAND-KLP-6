import { useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Check,
  ShieldCheck,
  FileText,
  CheckCircle2,
  Users,
} from 'lucide-react';
import BackButton from '../../components/BackButton';
import { usePortalData } from '../../context/PortalData';
import { certificatesApi } from '../../api';
import { toast } from '../../components/Dialog';
import { statusClass, statusLabel } from './detailPengajuan/shared';
import SignView from './detailPengajuan/SignView';
import { potongTtd, POSISI_TTD_DEFAULT } from '../../utils/potongTtd';
import SubmissionPdfPreview from '../../components/SubmissionPdfPreview';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import PenerimaModal from '../../components/PenerimaModal';
import '../../components/feedback.css';
import './rektor-static.css';

export default function DetailPengajuanRektor() {
  const { sertifikatData, currentRektor, reload } = usePortalData();
  const { id } = useParams();
  const navigate = useNavigate();

  const sert = sertifikatData.find(s => String(s.id) === id);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [posisiTtd, setPosisiTtd] = useState(POSISI_TTD_DEFAULT);
  const [penerimaOpen, setPenerimaOpen] = useState(false);
  const [penerima, setPenerima] = useState(null);
  const contohPeserta = sert?.penerimaContoh && sert.penerimaContoh !== '-' ? sert.penerimaContoh : 'Nama Peserta';

  // View mode: 'detail' | 'sign'
  const [viewMode, setViewMode] = useState('detail');

  // Status TTD Rektor
  const [signed, setSigned] = useState(['siap-dikirim', 'diterbitkan'].includes(sert?.statusTandaTangan));
  const bisaTtd = sert?.statusTandaTangan === 'menunggu-rektor';
  const [waktuTtdRektor, setWaktuTtdRektor] = useState(sert?.waktuTtdRektor || null);

  // State untuk penandatanganan (Canvas, Tools, PIN)
  const [tool, setTool] = useState('pen'); // 'pen' | 'eraser'
  const [lineWidth, setLineWidth] = useState(3);
  const [color, setColor] = useState('#000000');
  const [stampImg, setStampImg] = useState(null);
  const [signPin, setSignPin] = useState('');
  const [signPinError, setSignPinError] = useState('');
  const [signPage, setSignPage] = useState(1);
  const canvasRef = useRef(null);

  // Toast seragam (komponen Dialog global)
  const showToast = (msg) => toast(msg, { tone: /gagal|salah|tidak|ditolak/i.test(msg) ? 'error' : 'success' });

  if (!sert) {
    return (
      <div className="ix-77d5e40">
        <p>Data tidak ditemukan.</p>
        <BackButton onClick={() => navigate('/rektor/pengajuan')} label="Kembali ke daftar" />
      </div>
    );
  }

  // Alur: (TTE Mitra) -> Sekretariat Rektor -> TTE Rektor -> Sekretariat mengirim ke peserta
  const mitraDone = !sert.perluMitra || sert.statusTandaTangan !== 'menunggu-mitra';
  const sekretariatDone = mitraDone && sert.statusTandaTangan !== 'menunggu-sekretariat';
  const steps = [
    { label: 'Template oleh Humas', done: true, statusText: 'Selesai' },
    ...(sert.perluMitra ? [{
      label: 'Pimpinan Mitra',
      done: mitraDone,
      statusText: mitraDone ? `Selesai ditandatangani${sert.waktuTtdMitra ? ` · ${sert.waktuTtdMitra}` : ''}` : 'Menunggu tanda tangan',
    }] : []),
    {
      label: 'Diteruskan Sekretariat Rektor',
      done: sekretariatDone,
      statusText: sekretariatDone ? `Selesai${sert.waktuDiteruskan ? ` · ${sert.waktuDiteruskan}` : ''}` : 'Sedang diperiksa Sekretariat',
    },
    {
      label: 'Rektor UNAND',
      done: signed,
      statusText: signed ? 'Selesai ditandatangani' : sekretariatDone ? 'Menunggu tanda tangan Anda' : 'Belum diteruskan ke Rektor',
    },
    {
      label: 'Dikirim ke peserta oleh Sekretariat',
      done: sert.statusTandaTangan === 'diterbitkan',
      note: 'Setelah Rektor menandatangani',
    },
  ];

  // Simpan / Proses Tanda Tangan Elektronik
  const handleProsesTTE = async () => {
    if (!signPin || signPin.length !== 6) {
      setSignPinError('PIN harus 6 digit angka');
      return;
    }
    if (canvasRef.current?.isEmpty()) {
      setSignPinError('Harap gambar tanda tangan terlebih dahulu pada canvas');
      return;
    }
    // PIN diverifikasi server; sertifikat peserta terbit otomatis setelah TTE terakhir
    try {
      const raw = canvasRef.current?.getDataURL();
      await certificatesApi.sign(sert.id, signPin, (await potongTtd(raw).catch(() => null)) || raw, stampImg, posisiTtd);
    } catch (err) {
      setSignPinError(err.message);
      return;
    }
    reload();

    const waktuSekarang =
      new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' WIB';

    setWaktuTtdRektor(waktuSekarang);
    setSigned(true);
    setViewMode('detail');
    showToast('Tanda tangan berhasil dibubuhkan. Berkas dikembalikan ke Sekretariat Rektor untuk dikirim ke peserta.');
  };

  // Pratinjau PDF resmi: dibuat server dari template & tata letak yang sama dengan sertifikat terbit
  const handlePratinjauPDF = () => setPdfOpen(true);
  const bukaPenerima = () => {
    setPenerimaOpen(true);
    if (!penerima) certificatesApi.submission(sert.id).then(r => setPenerima(r?.penerima || [])).catch(() => setPenerima([]));
  };

  // =========================================================================
  // VIEW MODE: SIGN (Canvas Tanda Tangan + Tools + PIN 6-Digit)
  // =========================================================================
  if (viewMode === 'sign') {
    return (
      <SignView
        posisiTtd={posisiTtd}
        setPosisiTtd={setPosisiTtd}
        color={color}
        setSignPin={setSignPin}
        currentRektor={currentRektor}
        setLineWidth={setLineWidth}
        signPinError={signPinError}
        setTool={setTool}
        canvasRef={canvasRef}
        tool={tool}
        signed={signed}
        handleProsesTTE={handleProsesTTE}
        sert={sert}
        signPin={signPin}
        lineWidth={lineWidth}
        setColor={setColor}
        stampImg={stampImg}
        signPage={signPage}
        setSignPage={setSignPage}
        setViewMode={setViewMode}
        setStampImg={setStampImg}
      />
    );
  }

  // =========================================================================
  // VIEW MODE: DETAIL (Default View)
  // =========================================================================
  return (
    <div>
      {/* Back button */}
      <BackButton to="/rektor/pengajuan" label="Kembali ke Daftar Pengajuan" />

      {/* Header Info */}
      <div className="detail-header ix-7f35be1">
        <p className="detail-source-tag">Sumber {sert.sumber}</p>
        <div className="detail-title">
          {sert.namaKegiatan}
          <span className={signed ? 'badge badge-green' : statusClass[sert.statusTandaTangan]}>
            {signed ? 'Sudah Ditandatangani' : statusLabel[sert.statusTandaTangan]}
          </span>
        </div>
        <p className="detail-subtitle">
          {sert.jenis} · {sert.penyelenggara} · {sert.tanggalPengajuan}
        </p>
      </div>

      {/* Dua kolom: pratinjau + alur (kiri) · tindakan & info dokumen (kanan, menempel saat digulir) */}
      <div className="detail-layout rk-layout">
        <div className="rk-main">
          <div className="detail-preview-panel rk-preview">
            <div className="detail-preview-header">
              <span className="detail-preview-label">Pratinjau Sertifikat</span>
            </div>
            <SubmissionPdfPreview submissionId={sert.id} refreshKey={waktuTtdRektor} fit />
            <p className="rk-preview-note">Contoh peserta: <b>{contohPeserta}</b>. Nama setiap peserta terisi otomatis saat diterbitkan.</p>
          </div>

          <div className="process-card rk-process">
            <p className="process-card-title">Urutan proses · Sumber {sert.sumber}</p>
            <ol className="rk-steps">
              {steps.map((step, i) => (
                <li key={i} className={step.done ? 'is-done' : ''}>
                  <span className={`process-step-num ${step.done ? 'step-done' : 'step-waiting'}`}>
                    {step.done ? <Check size={12} /> : i + 1}
                  </span>
                  <span className="rk-step-text">
                    <strong>{step.label}</strong>
                    <small>{step.statusText ?? (step.done ? 'Selesai' : step.note ?? 'Menunggu')}</small>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <aside className="rk-side">
          {/* Tindakan paling atas */}
          <div className="info-card rk-action">
            <p className="info-card-title">Tindakan Pengesahan</p>
            <p className="rk-muted">Periksa isi dokumen sebelum membubuhkan tanda tangan elektronik dan PIN resmi.</p>
            {!signed && bisaTtd ? (
              <button
                type="button"
                className="btn-upload rk-btn-primary"
                onClick={() => {
                  setSignPin('');
                  setSignPinError('');
                  setStampImg(null);
                  setSignPage(1);
                  setTool('pen');
                  setViewMode('sign');
                }}
              >
                <ShieldCheck size={16} /> Konfirmasi dan Tanda Tangani
              </button>
            ) : (
              <div className="rk-done">
                <CheckCircle2 size={18} />
                <span>{signed
                  ? (sert.statusTandaTangan === 'diterbitkan' ? 'Sudah Anda tandatangani dan telah dikirim ke peserta.' : 'Sudah Anda tandatangani. Menunggu Sekretariat Rektor mengirim ke peserta.')
                  : 'Pengajuan belum diteruskan Sekretariat Rektor untuk ditandatangani.'}</span>
              </div>
            )}
            <button type="button" className="btn-perbesar rk-btn-secondary" onClick={handlePratinjauPDF}>
              <FileText size={15} /> Pratinjau PDF Resmi
            </button>
          </div>

          <div className="info-card rk-info">
            <p className="info-card-title">Informasi dokumen</p>
            <dl className="rk-dl">
              <div><dt>Template</dt><dd>{sert.template}</dd></div>
              <div><dt>Penyelenggara</dt><dd>{sert.penyelenggara}</dd></div>
              <div><dt>Sumber</dt><dd>{sert.sumber}</dd></div>
              <div><dt>Dokumen</dt><dd className="rk-strong">{sert.jumlahSertifikat} sertifikat peserta hadir</dd></div>
            </dl>
            <button type="button" className="btn-perbesar rk-btn-secondary" onClick={bukaPenerima}>
              <Users size={15} /> Lihat Daftar Penerima
            </button>
          </div>
        </aside>
      </div>
      {penerimaOpen && (penerima
        ? <PenerimaModal penerima={penerima} onClose={() => setPenerimaOpen(false)} />
        : <PenerimaModal penerima={[]} judul="Memuat penerima…" onClose={() => setPenerimaOpen(false)} />)}
      {pdfOpen && (
        <PdfPreviewModal
          subtitle={`Contoh peserta: ${contohPeserta} — tampilannya sama dengan sertifikat yang nanti diterbitkan.`}
          load={() => certificatesApi.submissionPreview(sert.id)}
          onClose={() => setPdfOpen(false)}
        />
      )}
    </div>
  );
}
