import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  FileText,
  Clock,
  ShieldCheck,
  Send,
  Users,
  ChevronRight,
  PencilLine,
} from 'lucide-react';
import { certificatesApi } from '../../../api';
import SubmissionPdfPreview from '../../../components/SubmissionPdfPreview';
import PenerimaModal from '../../../components/PenerimaModal';
import NamaSertifikatModal from '../../../components/NamaSertifikatModal';
import '../../../components/feedback.css';
import { statusConfig } from './shared';
import '../mitra-static.css';

function buildSteps(item) {
  const status = item.statusTandaTangan;
  const mitra1Done = Boolean(item.waktuTtdMitra) || !['menunggu-ttd', 'menunggu-mitra-lain'].includes(status);
  const mitra2Done = Boolean(item.waktuTtdMitra2) || !['menunggu-ttd', 'menunggu-mitra-lain'].includes(status);
  const semuaMitraDone = item.partner2Id ? (mitra1Done && mitra2Done) : mitra1Done;
  const steps = [];

  if (item.partner2Id) {
    steps.push({
      label: `Tanda tangan ${item.namaMitra1 || 'Mitra 1'}`,
      done: mitra1Done,
      note: item.waktuTtdMitra
        ? `Ditandatangani${item.penandatanganMitra ? ` oleh ${item.penandatanganMitra}` : ''} · ${item.waktuTtdMitra}`
        : 'Menunggu tanda tangan pimpinan mitra',
    });
    steps.push({
      label: `Tanda tangan ${item.namaMitra2 || 'Mitra 2'}`,
      done: mitra2Done,
      note: item.waktuTtdMitra2
        ? `Ditandatangani${item.penandatanganMitra2 ? ` oleh ${item.penandatanganMitra2}` : ''} · ${item.waktuTtdMitra2}`
        : 'Menunggu tanda tangan pimpinan mitra',
    });
  } else {
    steps.push({
      label: `Tanda tangan Pimpinan Mitra (${item.mitra})`,
      done: mitra1Done,
      note: item.waktuTtdMitra
        ? `Ditandatangani${item.penandatanganMitra ? ` oleh ${item.penandatanganMitra}` : ''} · ${item.waktuTtdMitra}`
        : 'Menunggu tanda tangan Anda',
    });
  }

  if (item.terbitOlehMitra) {
    steps.push({
      label: 'Diterbitkan ke peserta oleh Mitra',
      done: status === 'diterbitkan',
      note: status === 'diterbitkan'
        ? (item.waktuDikirim ? `Dikirim ${item.waktuDikirim}` : 'Sertifikat sudah dikirim ke peserta')
        : semuaMitraDone ? 'Siap diterbitkan ke peserta' : 'Menunggu seluruh pimpinan mitra tanda tangan',
    });
  } else {
    const sekretariatDone = semuaMitraDone && ['menunggu-rektor', 'siap-dikirim', 'diterbitkan'].includes(status);
    const rektorDone = semuaMitraDone && ['siap-dikirim', 'diterbitkan'].includes(status);
    steps.push({
      label: 'Pemeriksaan & penomoran Sekretariat Rektor',
      done: sekretariatDone,
      note: sekretariatDone
        ? (item.waktuDiteruskan ? `Diteruskan ${item.waktuDiteruskan}` : item.waktuVerifikasi ? `Diverifikasi ${item.waktuVerifikasi}` : 'Selesai diperiksa')
        : semuaMitraDone ? 'Sedang diperiksa Sekretariat Rektor' : 'Menunggu tanda tangan mitra',
    });
    steps.push({
      label: 'Tanda tangan Rektor UNAND',
      done: rektorDone,
      note: rektorDone
        ? (item.waktuTtdRektor ? `Ditandatangani · ${item.waktuTtdRektor}` : 'Sudah ditandatangani Rektor')
        : sekretariatDone ? 'Menunggu tanda tangan Rektor' : 'Menunggu proses Sekretariat',
    });
    steps.push({
      label: 'Dikirim ke peserta oleh Sekretariat',
      done: status === 'diterbitkan',
      note: status === 'diterbitkan'
        ? (item.waktuDikirim ? `Dikirim ${item.waktuDikirim}` : 'Sertifikat telah diterima peserta')
        : rektorDone ? 'Siap dikirim ke peserta' : 'Setelah Rektor menandatangani',
    });
  }

  const firstOpen = steps.findIndex(s => !s.done);
  return steps.map((s, i) => ({ ...s, current: i === firstOpen }));
}

/** Tampilan dipisah dari TandaTanganMitra.jsx */
export default function DetailView({ handlePratinjauPDF, setSignPinError, setSignPin, setSignPage, setTool, setViewMode, selectedItem, setStampImg, onTerbitkan, busyTerbit = false }) {
  const fetchKey = `${selectedItem.id}|${selectedItem.statusTandaTangan}`;
  const [detailState, setDetailState] = useState({ key: '', penerima: [], bolehUbahNama: false });
  const [showPenerima, setShowPenerima] = useState(false);
  const [showNama, setShowNama] = useState(false);
  const [versiNama, setVersiNama] = useState(0); // segarkan pratinjau PDF setelah nama diubah

  useEffect(() => {
    let off = false;
    certificatesApi.submission(selectedItem.id)
      .then(res => { if (!off) setDetailState({ key: fetchKey, penerima: res?.penerima || [], bolehUbahNama: Boolean(res?.bolehUbahNama) }); })
      .catch(() => { if (!off) setDetailState({ key: fetchKey, penerima: [], bolehUbahNama: false }); });
    return () => { off = true; };
  }, [fetchKey, selectedItem.id]);

  const loadingPenerima = detailState.key !== fetchKey;
  const penerima = loadingPenerima ? [] : detailState.penerima;

  const terbitMitra = Boolean(selectedItem.terbitOlehMitra);
  const cfg = statusConfig[selectedItem.statusTandaTangan] ?? statusConfig['menunggu-ttd'];
  const steps = buildSteps(selectedItem);
  const formatPenomoran = selectedItem.nomorFormat
    ? selectedItem.nomorFormat
    : selectedItem.nomorMode === 'sama'
      ? 'Satu nomor untuk semua'
      : 'Urut otomatis';

  return (
    <div className="mitra-stack">
      {/* Back Button */}
      <div>
        <button
          type="button"
          className="mitra-back-btn"
          onClick={() => setViewMode('list')}
        >
          <ArrowLeft size={16} /> Kembali ke Daftar Sertifikat
        </button>
      </div>

      {/* Header Detail */}
      <div className="mitra-list-header">
        <div className="mitra-intro">
          <div className="ix-86a9eb1">
            <h2 className="ix-75648e1">Detail Sertifikat</h2>
            <span className={cfg.className}>{cfg.label}</span>
          </div>
          <p>Tinjau isi dokumen sertifikat kegiatan sebelum membubuhkan tanda tangan.</p>
        </div>
      </div>

      {/* ── 2 KOLOM UTAMA: PRATINJAU + ALUR TTD (KIRI) & INFORMASI KEGIATAN + TINDAKAN (KANAN) ── */}
      <div className="mitra-ttd-detail-grid">
        {/* SISI KIRI: PRATINJAU SERTIFIKAT & ALUR TANDA TANGAN */}
        <div className="mitra-ttd-left-col">
          <div className="mitra-profil-container ix-cb120a0">
            <div className="ix-d386188">
              <h3 className="ix-6e08798">
                Pratinjau Sertifikat
              </h3>
              <span className="ix-e9e7311">
                Sesuai template kegiatan
              </span>
            </div>

            <SubmissionPdfPreview submissionId={selectedItem.id} refreshKey={`${selectedItem.statusTandaTangan}|${versiNama}`} />

            <p className="ix-cd6319f">
              Pratinjau otomatis memakai akun peserta hadir (contoh: <strong>{penerima[0]?.nama || selectedItem.penerimaContoh || '-'}</strong>). Saat diterbitkan, nama setiap peserta terisi otomatis{detailState.bolehUbahNama ? ' — atau sesuai nama yang Anda isi lewat "Atur nama di sertifikat"' : ''}.
            </p>
          </div>

          <div className="mitra-profil-container ix-cb120a0">
            <div className="mitra-penerima-head">
              <div>
                <h3 className="ix-6e08798" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Users size={16} color="var(--mitra-green)" />
                  Penerima Sertifikat ({loadingPenerima ? selectedItem.jumlahSertifikat : penerima.length} Peserta)
                </h3>
                <p className="mitra-penerima-sub">
                  {detailState.bolehUbahNama
                    ? 'Nama di sertifikat memakai nama akun peserta, kecuali yang Anda isi sendiri (mis. dengan gelar).'
                    : <>Nama penerima di sertifikat diambil otomatis dari akun pengguna yang terdaftar &amp; hadir valid.</>}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {detailState.bolehUbahNama && penerima.length > 0 && (
                <button type="button" className="mitra-btn mitra-btn--sm" onClick={() => setShowNama(true)}>
                  <PencilLine size={14} /> Atur nama di sertifikat
                </button>
              )}
              {penerima.length > 0 && (
                <button
                  type="button"
                  className="mitra-btn mitra-btn--secondary mitra-btn--sm"
                  onClick={() => setShowPenerima(true)}
                >
                  Lihat Semua <ChevronRight size={14} />
                </button>
              )}
              </div>
            </div>

            {loadingPenerima ? (
              <p className="mitra-penerima-empty">Memuat daftar penerima…</p>
            ) : penerima.length === 0 ? (
              <p className="mitra-penerima-empty">Belum ada peserta dengan presensi hadir valid.</p>
            ) : (
              <ul className="mitra-penerima-list">
                {penerima.slice(0, 3).map((p, i) => (
                  <li key={p.userId || i} className="mitra-penerima-item">
                    <div>
                      <strong>{p.nama}</strong>
                      <span>{p.email}</span>
                    </div>
                    <span className="mitra-penerima-tag">
                      {p.nomor ? p.nomor : p.namaKustom ? 'Nama diisi mitra' : 'Otomatis dari akun'}
                    </span>
                  </li>
                ))}
                {penerima.length > 3 && (
                  <li className="mitra-penerima-more">
                    <button type="button" onClick={() => setShowPenerima(true)}>
                      +{penerima.length - 3} peserta lainnya
                    </button>
                  </li>
                )}
              </ul>
            )}
          </div>

          <div className="process-card">
            <p className="process-card-title">
              Alur tanda tangan · Sumber {selectedItem.sumber}
            </p>
            {steps.map((step, i) => (
              <div className="process-step" key={i}>
                <div className={`process-step-num ${step.done ? 'step-done' : step.current ? 'step-current' : 'step-waiting'}`}>
                  {step.done ? <Check size={12} /> : i + 1}
                </div>
                <div className="process-step-info">
                  <p className="process-step-label">{step.label}</p>
                  <p className={`process-step-status${step.done ? ' done' : ''}`}>
                    {step.note}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* SISI KANAN: INFORMASI KEGIATAN BATCH & TINDAKAN */}
        <div className="mitra-ttd-right-col">
          {/* Tabel Informasi Kegiatan Batch */}
          <div className="mitra-profil-container ix-cb120a0">
            <h3 className="ix-6430d3c">
              Informasi Kegiatan
            </h3>

            <div className="mitra-ttd-info-list">
              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Nama Kegiatan</span>
                <strong className="mitra-ttd-info-val mitra-ttd-info-val--strong">
                  {selectedItem.namaKegiatan}
                </strong>
              </div>

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Jenis &amp; Tanggal</span>
                <span className="mitra-ttd-info-val">
                  {selectedItem.jenis}{selectedItem.tanggalKegiatan ? ` · ${selectedItem.tanggalKegiatan}` : ''}
                </span>
              </div>

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Mitra Penyelenggara</span>
                <span className="mitra-ttd-info-val">{selectedItem.mitra}</span>
              </div>

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Sumber</span>
                <span className={`source-tag ${selectedItem.sumber === 'UNAND' ? 'source-unand' : 'source-mitra'}`}>
                  {selectedItem.sumber}
                </span>
              </div>

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Template Sertifikat</span>
                <span className="mitra-ttd-info-val">{selectedItem.template || '-'}</span>
              </div>

              {selectedItem.nomorSK && selectedItem.nomorSK !== '-' ? (
                <div className="mitra-ttd-info-row">
                  <span className="mitra-ttd-info-label">Nomor SK</span>
                  <span className="mitra-ttd-info-val mitra-ttd-info-val--mono">{selectedItem.nomorSK}</span>
                </div>
              ) : (
                <div className="mitra-ttd-info-row">
                  <span className="mitra-ttd-info-label">Penomoran Sertifikat</span>
                  <span className="mitra-ttd-info-val mitra-ttd-info-val--mono">{formatPenomoran}</span>
                </div>
              )}

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Jumlah Sertifikat</span>
                <span className="mitra-ttd-info-val mitra-ttd-info-val--strong">
                  {selectedItem.jumlahSertifikat} Sertifikat
                </span>
              </div>

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Tanggal Pengajuan</span>
                <span className="mitra-ttd-info-val">{selectedItem.tanggalPengajuan}</span>
              </div>

              {selectedItem.waktuTtdMitra && (
                <div className="mitra-ttd-info-row">
                  <span className="mitra-ttd-info-label">Waktu TTD Mitra</span>
                  <span className="mitra-ttd-info-val">
                    {selectedItem.waktuTtdMitra}
                    {selectedItem.penandatanganMitra ? ` (${selectedItem.penandatanganMitra})` : ''}
                  </span>
                </div>
              )}

              {selectedItem.partner2Id && (
                <div className="mitra-ttd-info-row">
                  <span className="mitra-ttd-info-label">Tanda tangan pimpinan</span>
                  <span className="mitra-ttd-info-val">
                    {selectedItem.namaMitra1}: {selectedItem.waktuTtdMitra ? 'sudah' : 'belum'} · {selectedItem.namaMitra2}: {selectedItem.waktuTtdMitra2 ? 'sudah' : 'belum'}
                  </span>
                </div>
              )}

              <div className="mitra-ttd-info-row">
                <span className="mitra-ttd-info-label">Status</span>
                <span className={cfg.className}>{cfg.label}</span>
              </div>
            </div>
          </div>

          {/* Kartu Tindakan */}
          <div className="mitra-profil-container ix-cb120a0" >
            <h3 className="ix-95e712f">
              Tindakan
            </h3>
            <p className="ix-18645b2">
              Periksa isi sertifikat pada pratinjau sebelum melakukan tanda tangan resmi.
            </p>

            <div className="ix-b4c4077">
              {/* Tombol Pratinjau PDF (Harus ada agar Mitra dapat memeriksa dokumen) */}
              <button type="button" className="mitra-btn mitra-btn--secondary ix-bfe7ab0" onClick={handlePratinjauPDF}
                
              >
                <FileText size={16} /> Pratinjau PDF
              </button>

              {/* Tombol Konfirmasi TTE jika status menunggu-ttd */}
              {selectedItem.statusTandaTangan === 'menunggu-ttd' ? (
                <button type="button" className="mitra-btn ix-bfe7ab0" onClick={() => { setSignPin(''); setSignPinError(''); setStampImg(null); setSignPage(1); setTool('pen'); setViewMode('sign'); }}
                  
                >
                  <ShieldCheck size={16} /> Konfirmasi dan Tanda Tangani
                </button>
              ) : terbitMitra && selectedItem.statusTandaTangan === 'siap-dikirim' ? (
                // Seluruh pimpinan mitra sudah tanda tangan → mitra menerbitkan sendiri
                <button type="button" className="mitra-btn ix-bfe7ab0" onClick={onTerbitkan} disabled={busyTerbit}>
                  <Send size={16} /> {busyTerbit ? 'Menerbitkan…' : 'Terbitkan ke Peserta'}
                </button>
              ) : selectedItem.statusTandaTangan === 'menunggu-mitra-lain' ? (
                <div className="ix-997f23b">
                  <Clock size={18} />
                  <span>Tanda tangan pimpinan Anda sudah dibubuhkan. Menunggu pimpinan mitra lain menandatangani.</span>
                </div>
              ) : selectedItem.statusTandaTangan !== 'diterbitkan' ? (
                <div
                  className="ix-997f23b"
                >
                  <Clock size={18} />
                  <span>Tanda tangan Anda sudah dibubuhkan. Berkas sedang diproses Sekretariat Rektor & Rektor UNAND ({statusConfig[selectedItem.statusTandaTangan]?.label || 'diproses'}).</span>
                </div>
              ) : (
                <div
                  className="ix-125e101"
                >
                  <CheckCircle2 size={18} />
                  <span>Sertifikat sudah ditandatangani lengkap dan dikirim ke peserta.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showNama && (
        <NamaSertifikatModal
          submissionId={selectedItem.id}
          penerima={penerima}
          onClose={() => setShowNama(false)}
          onSaved={res => { setDetailState({ key: fetchKey, penerima: res?.penerima || [], bolehUbahNama: Boolean(res?.bolehUbahNama) }); setVersiNama(v => v + 1); }}
        />
      )}
      {showPenerima && <PenerimaModal penerima={penerima} onClose={() => setShowPenerima(false)} />}
    </div>
  );
}
