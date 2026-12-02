import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Clock,
  ShieldCheck,
  Send,
} from 'lucide-react';
import SubmissionPdfPreview from '../../../components/SubmissionPdfPreview';
import '../../../components/feedback.css';
import { statusConfig } from './shared';
import '../mitra-static.css';

/** Tampilan dipisah dari TandaTanganMitra.jsx */
export default function DetailView({ handlePratinjauPDF, setSignPinError, setSignPin, setSignPage, setTool, setViewMode, selectedItem, setStampImg, onTerbitkan, busyTerbit = false }) {
  const terbitMitra = Boolean(selectedItem.terbitOlehMitra);
  const cfg = statusConfig[selectedItem.statusTandaTangan] ?? statusConfig['menunggu-ttd'];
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

      {/* ── 2 KOLOM UTAMA: PRATINJAU ILUSTRASI SERTIFIKAT & INFORMASI DOKUMEN ── */}
      <div className="ix-00faf49">
        {/* SISI KIRI: PRATINJAU ILUSTRASI SERTIFIKAT */}
        <div className="mitra-profil-container ix-cb120a0" >
          <div className="ix-d386188">
            <h3 className="ix-6e08798">
              Pratinjau Sertifikat
            </h3>
            <span className="ix-e9e7311">
              Sesuai template kegiatan
            </span>
          </div>

          <SubmissionPdfPreview submissionId={selectedItem.id} refreshKey={selectedItem.statusTandaTangan} />

          <p className="ix-cd6319f">
            Pratinjau sertifikat · Contoh peserta: <strong>{selectedItem.penerimaContoh || '-'}</strong>
          </p>
        </div>

        {/* SISI KANAN: INFORMASI KEGIATAN BATCH & TINDAKAN */}
        <div className="ix-d165583">
          {/* Tabel Informasi Kegiatan Batch */}
          <div className="mitra-profil-container ix-cb120a0" >
            <h3 className="ix-6430d3c">
              Informasi Kegiatan
            </h3>

            <div className="ix-d1ab608">
              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Nama Kegiatan</span>
                <strong className="ix-5ba4bd0">
                  {selectedItem.namaKegiatan}
                </strong>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Jenis Kegiatan</span>
                <span className="ix-0adc26a">{selectedItem.jenis}</span>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Mitra</span>
                <span className="ix-0adc26a">{selectedItem.mitra}</span>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Sumber</span>
                <span className="ix-6edfe9b">
                  {selectedItem.sumber}
                </span>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Nomor SK</span>
                <span className="ix-10d2aca">
                  {selectedItem.nomorSK}
                </span>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Jumlah Sertifikat</span>
                <span className="ix-46290f4">{selectedItem.jumlahSertifikat} Sertifikat</span>
              </div>

              <div className="ix-c3bc1ca">
                <span className="ix-758c699">Tanggal Pengajuan</span>
                <span className="ix-0adc26a">{selectedItem.tanggalPengajuan}</span>
              </div>

              {selectedItem.partner2Id && (
                <div className="ix-c3bc1ca">
                  <span className="ix-758c699">Tanda tangan pimpinan</span>
                  <span className="ix-0adc26a">
                    {selectedItem.namaMitra1}: {selectedItem.waktuTtdMitra ? 'sudah' : 'belum'} · {selectedItem.namaMitra2}: {selectedItem.waktuTtdMitra2 ? 'sudah' : 'belum'}
                  </span>
                </div>
              )}

              <div className="ix-eef7c68">
                <span className="ix-758c699">Status</span>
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

    </div>
  );
}
