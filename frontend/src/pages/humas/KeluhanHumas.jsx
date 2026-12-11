import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock3, Inbox, LoaderCircle, Mail, MessageSquareWarning, Phone, Search, Send, UserRound, X } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { keluhanApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { toast } from '../../components/Dialog';
import Select from '../../components/Select';
import '../../components/keluhan.css';
import './keluhan-humas.css';

const KATEGORI = [
  { value: 'data-peserta', label: 'Data peserta keliru' },
  { value: 'sertifikat', label: 'Sertifikat' },
  { value: 'presensi', label: 'Presensi / kehadiran' },
  { value: 'kegiatan', label: 'Kegiatan / pendaftaran' },
  { value: 'akun', label: 'Akun & login' },
  { value: 'lainnya', label: 'Lainnya' },
];
const STATUS = [
  { value: 'baru', label: 'Baru', ikon: Clock3 },
  { value: 'diproses', label: 'Diproses', ikon: LoaderCircle },
  { value: 'selesai', label: 'Selesai', ikon: CheckCircle2 },
];
const formatWaktu = v => (v ? new Date(v).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/** Halaman Humas: keluhan / laporan dari pengguna (peserta, mitra, dsb.) */
export default function KeluhanHumas() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState('');
  const [kategori, setKategori] = useState('');
  const [cari, setCari] = useState('');
  const { data, loading, error, reload } = useApi(() => keluhanApi.list(), []);
  const items = useMemo(() => data?.items || [], [data]);
  const ringkasan = data?.ringkasan || { baru: 0, diproses: 0, selesai: 0 };
  const dipilihId = Number(params.get('id')) || null;
  const dipilih = items.find(k => k.id === dipilihId) || null;

  const filtered = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return items.filter(k => (!status || k.status === status) && (!kategori || k.kategori === kategori)
      && (!q || [k.judul, k.isi, k.pelapor?.nama, k.pelapor?.email, k.pelapor?.nim].some(v => String(v || '').toLowerCase().includes(q))));
  }, [items, status, kategori, cari]);

  const buka = id => setParams(p => { const n = new URLSearchParams(p); n.set('id', id); return n; });
  const tutup = () => setParams(p => { const n = new URLSearchParams(p); n.delete('id'); return n; });

  return (
    <div className="humas-list-page kh-page">
      <ErrorNotice error={error} onRetry={reload} />
      {loading && !data && <PageLoader />}

      <div className="humas-list-header">
        <div>
          <h2 className="humas-section-title">Keluhan Pengguna</h2>
          <p className="humas-section-sub">Laporan dari peserta & mitra, mis. data yang keliru. Tanggapan Anda dikirim ke pelapor sebagai notifikasi.</p>
        </div>
      </div>

      <div className="kh-ringkas" role="group" aria-label="Filter status">
        <button type="button" className={`kh-ringkas-item${status === '' ? ' is-aktif' : ''}`} onClick={() => setStatus('')}>
          <span>Semua</span><strong>{ringkasan.baru + ringkasan.diproses + ringkasan.selesai}</strong>
        </button>
        {STATUS.map(s => (
          <button key={s.value} type="button" className={`kh-ringkas-item kh-ringkas-item--${s.value}${status === s.value ? ' is-aktif' : ''}`}
            onClick={() => setStatus(status === s.value ? '' : s.value)} aria-pressed={status === s.value}>
            <span><s.ikon size={14} />{s.label}</span><strong>{ringkasan[s.value]}</strong>
          </button>
        ))}
      </div>

      <div className="filter-bar kh-filter">
        <div className="search-wrap" style={{ flex: 1 }}>
          <Search size={15} className="search-icon" />
          <input className="search-input" placeholder="Cari judul, isi, nama, NIM, atau email…" value={cari} onChange={e => setCari(e.target.value)} />
        </div>
        <Select className="filter-select" value={kategori} onChange={e => setKategori(e.target.value)} aria-label="Filter kategori">
          <option value="">Semua kategori</option>
          {KATEGORI.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
        </Select>
      </div>

      {filtered.length === 0 ? (
        <div className="ui-empty kh-kosong"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">{items.length ? 'Tidak ada keluhan yang cocok dengan filter.' : 'Belum ada keluhan masuk.'}</div></div>
      ) : (
        <ul className="kh-list">
          {filtered.map(k => (
            <li key={k.id}>
              <button type="button" className={`kh-card${k.status === 'baru' ? ' is-baru' : ''}`} onClick={() => buka(k.id)}>
                <div className="kh-card-head">
                  <strong>{k.judul}</strong>
                  <span className={`kl-status kl-status--${k.status}`}>{k.statusLabel}</span>
                </div>
                <p className="kh-card-isi">{k.isi}</p>
                <div className="kh-card-meta">
                  <span><UserRound size={13} />{k.pelapor?.nama}{k.pelapor?.nim ? ` · ${k.pelapor.nim}` : ''} · {k.pelapor?.roleLabel}</span>
                  <span>{k.kategoriLabel}</span>
                  <span>{formatWaktu(k.dibuat)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {dipilih && <DetailKeluhan key={dipilih.id} keluhan={dipilih} onClose={tutup} onSaved={reload} />}
    </div>
  );
}

function DetailKeluhan({ keluhan: k, onClose, onSaved }) {
  const closeBtn = useRef(null);
  const [status, setStatus] = useState(k.status);
  const [tanggapan, setTanggapan] = useState(k.tanggapan || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const berubah = status !== k.status || tanggapan.trim() !== (k.tanggapan || '');

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const simpan = async () => {
    if (status === 'selesai' && !tanggapan.trim()) { setError('Tulis tanggapan untuk pelapor sebelum menandai selesai.'); return; }
    setBusy(true);
    setError('');
    try {
      await keluhanApi.tanggapi(k.id, { status, tanggapan: tanggapan.trim() });
      toast('Keluhan diperbarui. Pelapor mendapat notifikasi.');
      await onSaved();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="kl-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="kl-modal kh-detail" role="dialog" aria-modal="true" aria-labelledby="kh-judul">
        <header className="kl-head">
          <span className="kl-head-ikon" aria-hidden="true"><MessageSquareWarning size={20} /></span>
          <div>
            <h2 id="kh-judul">{k.judul}</h2>
            <p>{k.kategoriLabel} · dikirim {formatWaktu(k.dibuat)}</p>
          </div>
          <button ref={closeBtn} type="button" className="kl-x" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </header>

        <div className="kh-detail-isi">
          <section className="kh-pelapor" aria-label="Pelapor">
            <strong><UserRound size={15} />{k.pelapor?.nama}</strong>
            <span>{k.pelapor?.roleLabel}{k.pelapor?.nim ? ` · NIM ${k.pelapor.nim}` : ''}</span>
            {k.pelapor?.email && <a href={`mailto:${k.pelapor.email}`}><Mail size={13} />{k.pelapor.email}</a>}
            {k.pelapor?.telepon && <a href={`tel:${k.pelapor.telepon}`}><Phone size={13} />{k.pelapor.telepon}</a>}
          </section>

          <section>
            <h3 className="kh-label">Isi keluhan</h3>
            <p className="kh-teks">{k.isi}</p>
          </section>

          <section>
            <h3 className="kh-label">Status</h3>
            <div className="kh-status-pilih" role="radiogroup" aria-label="Status keluhan">
              {STATUS.map(s => (
                <button key={s.value} type="button" role="radio" aria-checked={status === s.value}
                  className={`kh-status-opsi kh-status-opsi--${s.value}${status === s.value ? ' is-aktif' : ''}`}
                  onClick={() => setStatus(s.value)} disabled={busy}>
                  <s.ikon size={14} />{s.label}
                </button>
              ))}
            </div>
          </section>

          <label className="kl-field">
            <span className="kh-label">Tanggapan untuk pelapor {status === 'selesai' && <span className="kl-req">*</span>}</span>
            <textarea className="kl-input" rows={4} maxLength={2000} value={tanggapan} onChange={e => setTanggapan(e.target.value)}
              placeholder="Contoh: Nama Anda sudah kami perbaiki menjadi Nadia Amelia Putri." disabled={busy} />
          </label>
          {k.ditanggapiAt && <p className="kh-terakhir">Terakhir ditanggapi {k.ditanggapiOleh ? `oleh ${k.ditanggapiOleh} ` : ''}· {formatWaktu(k.ditanggapiAt)}</p>}
          {error && <p className="kl-error" role="alert">{error}</p>}
        </div>

        <footer className="kl-foot kh-foot">
          <button type="button" className="kl-btn kl-btn--ghost" onClick={onClose} disabled={busy}>Tutup</button>
          <button type="button" className="kl-btn kl-btn--primary" onClick={simpan} disabled={!berubah || busy}>
            {busy ? <LoaderCircle size={16} className="kl-spin" /> : <Send size={15} />}Simpan & Kirim
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
