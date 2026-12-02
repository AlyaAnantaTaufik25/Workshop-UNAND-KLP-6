import { Link, useOutletContext, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays, Copy, ExternalLink, Hash, Printer, ShieldCheck, Tag, UserRound, Building2, Award } from 'lucide-react';
import { CertificateDocument, CertificateDownloadButton, CertificateNotFound, useCertificateDownload } from './CertificateUi';
import { Status } from './components';

const formatTanggal = workshop => (workshop.isoDate
  ? new Date(`${workshop.isoDate}T12:00:00+07:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
  : workshop.date);

export default function DetailSertifikatPeserta() {
  const { id } = useParams();
  const { certificateOriginals, notify } = useOutletContext();
  const download = useCertificateDownload();
  const certificate = certificateOriginals.find(item => item.id === id);
  if (!certificate) return <CertificateNotFound />;
  const verifyLink = `${window.location.origin}/verifikasi/${encodeURIComponent(certificate.id)}`;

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
      <Link to="/peserta/sertifikat" className="cd-back"><ArrowLeft size={16} /> Kembali ke daftar sertifikat</Link>

      <header className="cd-head">
        <div>
          <div className="cd-head-badges">
            <Status>Diterbitkan</Status>
          </div>
          <h2>{certificate.workshop.title}</h2>
          <p>Diterbitkan {certificate.issued} oleh {certificate.issuer || 'Universitas Andalas'}</p>
        </div>
        <div className="cd-head-actions">
          <button type="button" className="peserta-button peserta-button--secondary" onClick={() => window.print()}><Printer size={17} />Cetak</button>
          <CertificateDownloadButton certificate={certificate} {...download} label="Unduh PDF" />
        </div>
      </header>
      {download.error && <p className="peserta-inline-error" role="alert">{download.error}</p>}


      <div className="cd-layout">
        {/* Kiri: pratinjau sertifikat */}
        <section className="cd-preview" aria-label="Pratinjau sertifikat">
          <div className="cd-preview-frame">
            <CertificateDocument certificate={certificate} />
          </div>
          <p className="cd-preview-note">Pratinjau. Dokumen resmi (dengan tanda tangan elektronik & kode QR) tersedia lewat tombol <b>Unduh PDF</b>.</p>
        </section>

        {/* Kanan: data, verifikasi, perbaikan */}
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
