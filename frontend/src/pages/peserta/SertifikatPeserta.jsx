import { useEffect, useMemo, useState } from 'react';
import { konfetiSekali } from '../../utils/konfeti';
import { Link, useOutletContext } from 'react-router-dom';
import { Award, Building2, Eye, Search, SearchX, Sparkles } from 'lucide-react';
import { EmptyState } from './components';
import { CertificateDownloadButton, CertificateEmpty, CertificateHeading, useCertificateDownload } from './CertificateUi';
import UnandLogo from '../../components/UnandLogo';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import './laci-sertifikat.css';

const PENERBIT = [['', 'Semua penerbit'], ['unand', 'UNAND'], ['mitra', 'Mitra']];
const URUTAN = { baru: 'Terbaru', lama: 'Terlama', az: 'Nama kegiatan (A–Z)' };

/** Tanggal acuan sertifikat (ISO) untuk pengurutan & pembagian tahun */
const tanggalAcuan = c => c.issuedIso || c.workshop.isoDate || '';
const tahunDari = c => (tanggalAcuan(c).slice(0, 4) || String(c.issued || '').match(/\d{4}/)?.[0] || 'Lainnya');
const dariMitra = c => c.issuerType === 'mitra';

/** Lembar sertifikat yang menyembul dari map berkas */
function LembarSertifikat({ certificate }) {
  const mitra = dariMitra(certificate);
  return (
    <div className={`lc-lembar${mitra ? ' lc-lembar--mitra' : ''}`} aria-hidden="true">
      <div className="lc-lembar-bingkai">
        <div className="lc-lembar-brand">
          {mitra ? <Building2 size={12} /> : <UnandLogo className="lc-lembar-logo" />}
          <span>{mitra ? certificate.issuer : 'Universitas Andalas'}</span>
        </div>
        <strong className="lc-lembar-judul">SERTIFIKAT</strong>
        <small>Diberikan kepada</small>
        <em className="lc-lembar-nama">{[certificate.recipient, certificate.degree].filter(Boolean).join(', ')}</em>
        <span className="lc-lembar-garis" />
        <small className="lc-lembar-kegiatan">{certificate.workshop.title}</small>
      </div>
      <span className="lc-lembar-segel"><Award size={14} /></span>
    </div>
  );
}

export default function SertifikatPeserta() {
  const { certificates } = useOutletContext();
  const [query, setQuery] = useUrlState('q');
  const [issuer, setIssuer] = useState('');
  const [urut, setUrut] = useState('baru');
  const [tahun, setTahun] = useState('');
  const download = useCertificateDownload();

  // Sertifikat yang baru terbit (belum pernah dilihat di perangkat ini) → konfeti + ucapan selamat
  const [baru, setBaru] = useState([]);
  const [idBaru, setIdBaru] = useState([]);
  const kunciSertifikat = certificates.map(c => c.id).join('|');
  useEffect(() => {
    if (!kunciSertifikat) return;
    const ids = konfetiSekali('sertifikat', kunciSertifikat.split('|'));
    if (ids.length) {
      setBaru(certificates.filter(c => ids.includes(String(c.id))));
      setIdBaru(ids);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciSertifikat]);

  // Cari + penerbit lebih dulu; tab tahun (penanda laci) menghitung dari hasil ini
  const cocok = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('id-ID');
    return certificates.filter(c => {
      const text = `${c.recipient} ${c.workshop.title} ${c.number} ${c.issuer} ${c.kind || ''}`.toLocaleLowerCase('id-ID');
      return text.includes(q) && (!issuer || (issuer === 'mitra' ? dariMitra(c) : !dariMitra(c)));
    });
  }, [certificates, query, issuer]);

  const daftarTahun = useMemo(() => {
    const hitung = new Map();
    for (const c of certificates) hitung.set(tahunDari(c), 0);
    for (const c of cocok) hitung.set(tahunDari(c), (hitung.get(tahunDari(c)) || 0) + 1);
    return [...hitung].sort((a, b) => b[0].localeCompare(a[0]));
  }, [certificates, cocok]);

  const isiLaci = useMemo(() => cocok
    .filter(c => !tahun || tahunDari(c) === tahun)
    .sort((a, b) => {
      if (urut === 'az') return a.workshop.title.localeCompare(b.workshop.title, 'id');
      const beda = tanggalAcuan(b).localeCompare(tanggalAcuan(a)) || (b.dbId || 0) - (a.dbId || 0);
      return urut === 'lama' ? -beda : beda;
    }), [cocok, tahun, urut]);

  if (!certificates.length) return <CertificateEmpty />;

  const reset = () => { setQuery(''); setIssuer(''); setTahun(''); };

  return <div className="peserta-stack lc">
    <CertificateHeading title="Sertifikat Anda" description="Cari dan unduh sertifikat dari kegiatan yang telah Anda ikuti." />

    {baru.length > 0 && (
      <div className="peserta-cert-selamat" role="status">
        <span aria-hidden="true">🎉</span>
        <p><strong>Selamat!</strong> {baru.length === 1 ? <>Sertifikat <b>{baru[0].workshop.title}</b> sudah terbit.</> : <>{baru.length} sertifikat baru sudah terbit untuk Anda.</>} Unduh dan simpan sebagai bukti keikutsertaan.</p>
        <button type="button" aria-label="Tutup ucapan" onClick={() => setBaru([])}>×</button>
      </div>
    )}

    <section className="lc-cari" aria-label="Cari sertifikat">
      <label className="peserta-searchbox lc-cari-kotak"><Search size={18} /><input type="search" aria-label="Cari sertifikat" placeholder="Cari kegiatan, nomor, atau penerbit..." value={query} onChange={event => setQuery(event.target.value)} /></label>
      <Select aria-label="Penerbit sertifikat" value={issuer} onChange={event => setIssuer(event.target.value)}>
        {PENERBIT.map(([v, label]) => <option key={v || 'semua'} value={v}>{label}</option>)}
      </Select>
      <Select aria-label="Urutkan sertifikat" value={urut} onChange={event => setUrut(event.target.value)}>
        {Object.entries(URUTAN).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </Select>
    </section>

    {download.error && <p className="peserta-inline-error" role="alert">{download.error}</p>}

    <section className="lc-laci" aria-label="Laci sertifikat">
      {/* Tab penanda laci per tahun */}
      <div className="lc-penanda" role="tablist" aria-label="Tahun sertifikat">
        {[['', cocok.length], ...daftarTahun].map(([t, n]) => (
          <button key={t || 'semua'} type="button" role="tab" aria-selected={tahun === t}
            className={`lc-penanda-tab${tahun === t ? ' is-aktif' : ''}`} onClick={() => setTahun(t)} disabled={t !== '' && n === 0}>
            {t || 'Semua'}<span>{n}</span>
          </button>
        ))}
      </div>

      <div className="lc-laci-isi" role="tabpanel" aria-live="polite">
        {isiLaci.length ? (
          <div className="lc-rak">
            {isiLaci.map(certificate => {
              const mitra = dariMitra(certificate);
              return (
                <article className={`lc-map${mitra ? ' lc-map--mitra' : ''}`} key={certificate.id} aria-label={certificate.workshop.title}>
                  <span className="lc-map-tab" title={certificate.issuer || 'UNAND'}>{certificate.issuer || 'UNAND'}</span>
                  <Link to={`/peserta/sertifikat/${certificate.id}`} className="lc-map-kertas" aria-label={`Lihat sertifikat ${certificate.workshop.title}`}>
                    <LembarSertifikat certificate={certificate} />
                  </Link>
                  <div className="lc-map-depan">
                    {idBaru.includes(String(certificate.id)) && <span className="lc-baru"><Sparkles size={11} />Baru</span>}
                    <h3 title={certificate.workshop.title}>{certificate.workshop.title}</h3>
                    <p className="lc-map-meta">{certificate.kind || 'Workshop'} · Terbit {certificate.issued}</p>
                    <p className="lc-map-nomor" title={certificate.number}>No. {certificate.number}</p>
                    <div className="lc-map-aksi">
                      <Link className="peserta-button peserta-button--secondary" to={`/peserta/sertifikat/${certificate.id}`}><Eye size={16} />Lihat</Link>
                      <CertificateDownloadButton certificate={certificate} {...download} label="Unduh" />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={SearchX} title="Berkas tidak ditemukan" action={<button className="peserta-button peserta-button--secondary" onClick={reset}>Reset Pencarian</button>}>Coba kata kunci, penerbit, atau tahun lain.</EmptyState>
        )}
      </div>
    </section>
  </div>;
}
