import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, ChevronDown, CircleHelp, ListChecks, Mail } from 'lucide-react';
import SertaLogo from '../../components/SertaLogo';
import { useAuth, ROLE_HOME } from '../../context/AuthContext';
import { KONTAK_HUMAS, PANDUAN, PERAN } from './konten';
import './panduan.css';

const TAHUN = new Date().getFullYear();

/** Halaman publik "Tata Cara Pemakaian" SERTA, per peran (bisa dibuka tanpa login) */
export default function Panduan() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const peranAkun = user?.role && PANDUAN[user.role] ? user.role : null;
  const aktif = PANDUAN[params.get('peran')] ? params.get('peran') : (peranAkun || 'peserta');
  const isi = PANDUAN[aktif];
  const [buka, setBuka] = useState(0);

  useEffect(() => { document.title = 'Tata Cara Pemakaian · SERTA UNAND'; }, []);
  useEffect(() => {
    if (window.location.hash === '#faq') document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' });
  }, [aktif]);

  const pilih = key => { setParams({ peran: key }, { replace: true }); setBuka(0); };

  return (
    <div className="pd">
      <header className="pd-top">
        <div className="pd-brand">
          <SertaLogo size={42} />
          <div><strong>SERTA</strong><span>Sistem E-Registrasi &amp; Tanda tangan Andalas</span></div>
        </div>
        <Link className="pd-back" to={peranAkun ? ROLE_HOME[peranAkun] : '/'}>
          <ArrowLeft size={15} />{peranAkun ? 'Kembali ke portal' : 'Masuk'}
        </Link>
      </header>

      <section className="pd-hero">
        <p className="pd-eyebrow"><ListChecks size={14} /> Tata cara pemakaian</p>
        <h1>Panduan memakai SERTA</h1>
        <p>Pilih peran Anda untuk melihat langkah-langkahnya — mulai dari pendaftaran kegiatan, presensi, sampai sertifikat elektronik.</p>
        <div className="pd-peran" role="tablist" aria-label="Pilih peran">
          {PERAN.map(p => (
            <button key={p.key} type="button" role="tab" aria-selected={aktif === p.key} onClick={() => pilih(p.key)}>
              <strong>{p.label}{peranAkun === p.key && <em>Anda</em>}</strong>
              <small>{p.ringkas}</small>
            </button>
          ))}
        </div>
      </section>

      <main className="pd-main">
        <ol className="pd-alur" aria-label="Ringkasan alur">
          {isi.alur.map((a, i) => <li key={a}><span>{i + 1}</span>{a}</li>)}
        </ol>

        <div className="pd-bagian">
          {isi.bagian.map((b, i) => (
            <section key={b.judul} className={`pd-kartu${buka === i ? ' is-buka' : ''}`}>
              <button type="button" className="pd-kartu-head" aria-expanded={buka === i} onClick={() => setBuka(buka === i ? -1 : i)}>
                <span className="pd-no">{i + 1}</span>
                <h2>{b.judul}</h2>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              {buka === i && (
                <ol className="pd-langkah">
                  {b.langkah.map(l => <li key={l}>{l}</li>)}
                </ol>
              )}
            </section>
          ))}
        </div>

        <section id="faq" className="pd-faq">
          <h2><CircleHelp size={18} /> Pertanyaan yang sering diajukan</h2>
          {isi.faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>

        <section className="pd-bantuan">
          <div>
            <strong>Masih butuh bantuan?</strong>
            <span>Hubungi Humas UNAND, atau cek keaslian sertifikat yang Anda terima.</span>
          </div>
          <div className="pd-bantuan-aksi">
            <a href={`mailto:${KONTAK_HUMAS}?subject=${encodeURIComponent('Bantuan SERTA UNAND')}`}><Mail size={15} />{KONTAK_HUMAS}</a>
            <Link to="/verifikasi"><BadgeCheck size={15} />Cek keaslian sertifikat</Link>
          </div>
        </section>
      </main>
      <footer className="pd-foot">© {TAHUN} Universitas Andalas · SERTA</footer>
    </div>
  );
}
