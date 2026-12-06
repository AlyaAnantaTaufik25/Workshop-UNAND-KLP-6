import { useEffect, useState } from 'react';
import { konfetiSekali } from '../../utils/konfeti';
import { Link, useOutletContext } from 'react-router-dom';
import { Award, Eye, Search, SearchX } from 'lucide-react';
import { EmptyState, Status } from './components';
import { CertificateDownloadButton, CertificateEmpty, CertificateHeading, useCertificateDownload } from './CertificateUi';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';

export default function SertifikatPeserta() {
  const { certificates } = useOutletContext();
  const [query, setQuery] = useUrlState('q');
  const [issuer, setIssuer] = useState('');
  const download = useCertificateDownload();
  const filtered = certificates.filter(certificate => {
    const text = `${certificate.recipient} ${certificate.workshop.title} ${certificate.number} ${certificate.issuer}`.toLocaleLowerCase('id-ID');
    return text.includes(query.trim().toLocaleLowerCase('id-ID')) && (!issuer || certificate.issuerType === issuer);
  }).sort((a, b) => (b.issuedIso || b.workshop.isoDate || '').localeCompare(a.issuedIso || a.workshop.isoDate || '') || (b.dbId || 0) - (a.dbId || 0));
  // Sertifikat yang baru terbit (belum pernah dilihat di perangkat ini) → konfeti + ucapan selamat
  const [baru, setBaru] = useState([]);
  const kunciSertifikat = certificates.map(c => c.id).join('|');
  useEffect(() => {
    if (!kunciSertifikat) return;
    const ids = konfetiSekali('sertifikat', kunciSertifikat.split('|'));
    if (ids.length) setBaru(certificates.filter(c => ids.includes(String(c.id))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciSertifikat]);
  if (!certificates.length) return <CertificateEmpty />;
  return <div className="peserta-stack">
    <CertificateHeading title="Sertifikat Anda" description="Lihat dan unduh sertifikat dari kegiatan yang telah Anda ikuti." />
    {baru.length > 0 && (
      <div className="peserta-cert-selamat" role="status">
        <span aria-hidden="true">🎉</span>
        <p><strong>Selamat!</strong> {baru.length === 1 ? <>Sertifikat <b>{baru[0].workshop.title}</b> sudah terbit.</> : <>{baru.length} sertifikat baru sudah terbit untuk Anda.</>} Unduh dan simpan sebagai bukti keikutsertaan.</p>
        <button type="button" aria-label="Tutup ucapan" onClick={() => setBaru([])}>×</button>
      </div>
    )}
    <section className="peserta-filterbar peserta-certificate-filters" aria-label="Filter sertifikat">
      <label className="peserta-searchbox"><Search size={18} /><input type="search" aria-label="Cari sertifikat" placeholder="Cari kegiatan, nomor, atau penerbit..." value={query} onChange={event => setQuery(event.target.value)} /></label>
      <Select aria-label="Penerbit sertifikat" value={issuer} onChange={event => setIssuer(event.target.value)}><option value="">Semua penerbit</option><option value="unand">UNAND</option><option value="mitra">Mitra</option></Select>
    </section>
    <div className="peserta-section-line"><h2>Daftar sertifikat <span className="peserta-count" aria-live="polite">{filtered.length}</span></h2></div>
    {download.error && <p className="peserta-inline-error" role="alert">{download.error}</p>}
    {filtered.length ? filtered.map(certificate => (
      <article className="peserta-certificate-row" key={certificate.id} aria-label={certificate.workshop.title}>
        <div className="peserta-certificate-icon"><Award size={24} /></div>
        <div className="peserta-certificate-details"><div className="peserta-certificate-title"><h3>{certificate.workshop.title}</h3><Status>Diterbitkan</Status></div><p>No. <b>{certificate.number}</b> &middot; Terbit {certificate.issued} &middot; {certificate.issuer} &middot; {certificate.kind || 'Workshop'}</p></div>
        <div className="peserta-certificate-actions">
          <Link className="peserta-button peserta-button--secondary" to={`/peserta/sertifikat/${certificate.id}`}><Eye size={17} />Lihat Detail</Link>
          <CertificateDownloadButton certificate={certificate} {...download} />
        </div>
      </article>
    )) : <EmptyState icon={SearchX} title="Sertifikat tidak ditemukan" action={<button className="peserta-button peserta-button--secondary" onClick={() => { setQuery(''); setIssuer(''); }}>Reset Filter</button>}>Coba kata kunci atau penerbit lain.</EmptyState>}
  </div>;
}
