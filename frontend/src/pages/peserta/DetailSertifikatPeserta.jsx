import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { alamatWeb } from '../../utils/alamatWeb';
import { ArrowLeft, CalendarDays, Copy, ExternalLink, Hash, LoaderCircle, Printer, ShieldCheck, Tag, UserRound, Building2, Award } from 'lucide-react';
import { CertificateDownloadButton, CertificateNotFound, useCertificateDownload } from './CertificateUi';
import CertificatePdfView from './CertificatePdfView';
import { Status } from './components';
import { certificatePdfApi } from '../../api';

/**
 * PDF resmi sertifikat (dibuat server dari template) — dipakai untuk pratinjau DAN cetak,
 * sehingga yang dilihat & dicetak peserta sama persis dengan berkas yang diunduh.
 */
function useCertificatePdf(code) {
  const [pdf, setPdf] = useState({ blob: null, url: null, error: '' });
  useEffect(() => {
    if (!code) return undefined;
    let batal = false;
    let url = null;
    certificatePdfApi.blob(code)
      .then(blob => {
        if (batal) return;
        url = URL.createObjectURL(blob);
        setPdf({ blob, url, error: '' });
      })
      .catch(() => { if (!batal) setPdf({ blob: null, url: null, error: 'Sertifikat belum dapat dimuat. Periksa koneksi, lalu muat ulang halaman.' }); });
    return () => { batal = true; if (url) URL.revokeObjectURL(url); };
  }, [code]);
  return pdf;
}

const formatTanggal = workshop => (workshop.isoDate
  ? new Date(`${workshop.isoDate}T12:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
  : workshop.date);

export default function DetailSertifikatPeserta() {
  const { id } = useParams();
  const { certificateOriginals, notify } = useOutletContext();
  const download = useCertificateDownload();
  const certificate = certificateOriginals.find(item => item.id === id);
  const pdf = useCertificatePdf(certificate?.id);
  const printFrame = useRef(null);
  const [printing, setPrinting] = useState(false);
  // Bersihkan iframe cetak saat halaman ditinggalkan
  useEffect(() => () => printFrame.current?.remove(), []);
  // Alamat publik untuk tautan verifikasi (sama dengan QR di PDF), bukan localhost
  const [base, setBase] = useState(window.location.origin);
  useEffect(() => { let on = true; alamatWeb().then(b => { if (on) setBase(b); }); return () => { on = false; }; }, []);
  if (!certificate) return <CertificateNotFound />;

  // Cetak PDF resmi (bukan halaman web) lewat iframe tersembunyi; bila browser menolak, buka PDF di tab baru
  const cetak = () => {
    if (!pdf.url) return;
    setPrinting(true);
    printFrame.current?.remove();
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    frame.onload = () => {
      setTimeout(() => {
        try {
          frame.contentWindow.focus();
          frame.contentWindow.print();
        } catch {
          window.open(pdf.url, '_blank', 'noopener');
        }
        setPrinting(false);
      }, 300);
    };
    frame.src = pdf.url;
    document.body.appendChild(frame);
    printFrame.current = frame;
  };
  const verifyLink = `${base}/verifikasi/${encodeURIComponent(certificate.id)}`;

  const salinTautan = async () => {
    try {
      await navigator.clipboard.writeText(verifyLink);
      notify?.('Tautan verifikasi disalin.');
    } catch {
      notify?.('Tautan tidak dapat disalin otomatis.');
    }
  };

  const info = [
    { icon: UserRound, label: 'Nama peserta', value: [certificate.recipient, certificate.degree].filter(Boolean).join(', ') },
    { icon: Award, label: 'Nama kegiatan', value: certificate.workshop.title },
    { icon: Tag, label: 'Jenis kegiatan', value: certificate.kind || 'Workshop' },
    { icon: Hash, label: 'Nomor sertifikat', value: certificate.number, mono: true },
    { icon: CalendarDays, label: 'Tanggal kegiatan', value: formatTanggal(certificate.workshop) },
    { icon: Building2, label: 'Penerbit', value: certificate.issuer || 'Universitas Andalas' },
  ];

  return (
    <div className="peserta-stack peserta-certificate-page cd-page">
      <Link to="/peserta/sertifikat" className="cd-back peserta-back-link"><ArrowLeft size={16} /> Kembali ke daftar sertifikat</Link>

      <header className="cd-head">
        <div>
          <div className="cd-head-badges">
            <Status>Diterbitkan</Status>
          </div>
          <h2>{certificate.workshop.title}</h2>
          <p>Diterbitkan {certificate.issued} oleh {certificate.issuer || 'Universitas Andalas'}</p>
        </div>
        <div className="cd-head-actions">
          <button type="button" className="peserta-button peserta-button--secondary" onClick={cetak} disabled={!pdf.url || printing}>
            {printing || (!pdf.url && !pdf.error) ? <LoaderCircle size={17} className="peserta-spin" /> : <Printer size={17} />}Cetak
          </button>
          <CertificateDownloadButton certificate={certificate} {...download} label="Unduh PDF" />
        </div>
      </header>
      {download.error && <p className="peserta-inline-error" role="alert">{download.error}</p>}


      <div className="cd-layout">
        {/* Kiri: pratinjau sertifikat */}
        <section className="cd-preview" aria-label="Pratinjau sertifikat">
          <div className="cd-preview-frame">
            {pdf.error
              ? <p className="cd-pdf-status" role="alert">{pdf.error}</p>
              : <CertificatePdfView blob={pdf.blob} title={`Sertifikat ${certificate.workshop.title}`} />}
          </div>
          <p className="cd-preview-note">Tampilan ini sama dengan PDF resmi (template, tanda tangan elektronik & kode QR) yang diunduh atau dicetak.</p>
        </section>

        {/* Kanan: data & verifikasi */}
        <aside className="cd-side">
          <section className="cd-card">
            <h3>Data sertifikat</h3>
            <dl className="cd-info">
              {info.map(({ icon: Icon, label, value, mono }) => (
                <div key={label}>
                  <span className="cd-info-icon"><Icon size={15} /></span>
                  <div>
                    <dt>{label}</dt>
                    <dd className={mono ? 'is-mono' : ''}>{value}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </section>

          <section className="cd-card cd-verify">
            <div className="cd-verify-head">
              <span><ShieldCheck size={18} /></span>
              <div>
                <h3>Keaslian terverifikasi</h3>
                <p>Siapa pun dapat memeriksa keaslian sertifikat ini lewat tautan atau kode QR pada PDF.</p>
              </div>
            </div>
            <div className="cd-verify-actions">
              <button type="button" className="peserta-button peserta-button--secondary" onClick={salinTautan}><Copy size={15} />Salin tautan</button>
              <a className="peserta-button peserta-button--secondary" href={verifyLink} target="_blank" rel="noreferrer"><ExternalLink size={15} />Buka</a>
            </div>
          </section>

        </aside>
      </div>
    </div>
  );
}
