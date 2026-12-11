import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Clock3, Inbox, LoaderCircle, MessageSquareWarning, Send, X } from 'lucide-react';
import { keluhanApi } from '../api';
import { toast } from './Dialog';
import Select from './Select';
import './keluhan.css';

const KATEGORI = [
  { value: 'data-peserta', label: 'Data peserta keliru' },
  { value: 'sertifikat', label: 'Sertifikat' },
  { value: 'presensi', label: 'Presensi / kehadiran' },
  { value: 'kegiatan', label: 'Kegiatan / pendaftaran' },
  { value: 'akun', label: 'Akun & login' },
  { value: 'lainnya', label: 'Lainnya' },
];
const STATUS_IKON = { baru: Clock3, diproses: LoaderCircle, selesai: CheckCircle2 };
const formatWaktu = v => (v ? new Date(v).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

/** Tombol "Laporkan ke Humas" + popup form keluhan & riwayat laporan */
export default function LaporKeluhan({ kategoriAwal = 'data-peserta', children, className = 'kl-trigger', fokusId = null, onFokusSelesai }) {
  const [open, setOpen] = useState(false);
  const tampil = open || Boolean(fokusId);
  const tutup = () => { setOpen(false); onFokusSelesai?.(); };
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children || <><MessageSquareWarning size={15} />Laporkan ke Humas</>}
      </button>
      {tampil && <KeluhanModal key={fokusId || 'baru'} kategoriAwal={kategoriAwal} fokusId={fokusId} onClose={tutup} />}
    </>
  );
}

function KeluhanModal({ kategoriAwal, fokusId, onClose }) {
  const closeBtn = useRef(null);
  const [tab, setTab] = useState(fokusId ? 'saya' : 'baru');
  const [form, setForm] = useState({ kategori: kategoriAwal, judul: '', isi: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [riwayat, setRiwayat] = useState(null);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  useEffect(() => {
    let aktif = true;
    keluhanApi.saya().then(d => { if (aktif) setRiwayat(d || []); }).catch(() => { if (aktif) setRiwayat([]); });
    return () => { aktif = false; };
  }, []);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const siap = form.judul.trim().length >= 5 && form.isi.trim().length >= 10;

  const kirim = async e => {
    e.preventDefault();
    if (!siap || busy) return;
    setBusy(true);
    setError('');
    try {
      const baru = await keluhanApi.kirim({ kategori: form.kategori, judul: form.judul.trim(), isi: form.isi.trim() });
      toast('Laporan terkirim. Humas UNAND akan menindaklanjuti dan Anda mendapat notifikasi.');
      setRiwayat(r => [baru, ...(r || [])]);
      setForm({ kategori: kategoriAwal, judul: '', isi: '' });
      setTab('saya');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const jumlah = riwayat?.length || 0;

  return createPortal(
    <div className="kl-backdrop" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="kl-modal" role="dialog" aria-modal="true" aria-labelledby="kl-judul">
        <header className="kl-head">
          <span className="kl-head-ikon" aria-hidden="true"><MessageSquareWarning size={20} /></span>
          <div>
            <h2 id="kl-judul">Lapor ke Humas UNAND</h2>
            <p>Sampaikan data yang keliru atau kendala lain. Humas akan menindaklanjuti dan membalas melalui notifikasi.</p>
          </div>
          <button ref={closeBtn} type="button" className="kl-x" onClick={onClose} disabled={busy} aria-label="Tutup"><X size={16} /></button>
        </header>

        <div className="kl-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'baru'} className={tab === 'baru' ? 'is-aktif' : ''} onClick={() => setTab('baru')}>Buat laporan</button>
          <button type="button" role="tab" aria-selected={tab === 'saya'} className={tab === 'saya' ? 'is-aktif' : ''} onClick={() => setTab('saya')}>
            Laporan saya{jumlah > 0 && <span className="kl-tab-n">{jumlah}</span>}
          </button>
        </div>

        {tab === 'baru' ? (
          <form className="kl-form" onSubmit={kirim}>
            <label className="kl-field">
              <span>Kategori <span className="kl-req">*</span></span>
              <Select className="kl-input" value={form.kategori} onChange={e => set('kategori', e.target.value)} aria-label="Kategori keluhan">
                {KATEGORI.map(k => <option key={k.value} value={k.value}>{k.label}</option>)}
              </Select>
            </label>
            <label className="kl-field">
              <span>Judul <span className="kl-req">*</span></span>
              <input className="kl-input" value={form.judul} maxLength={150} onChange={e => set('judul', e.target.value)}
                placeholder="Contoh: Nama saya salah ketik" disabled={busy} />
            </label>
            <label className="kl-field">
              <span>Jelaskan keluhan Anda <span className="kl-req">*</span></span>
              <textarea className="kl-input" rows={5} value={form.isi} maxLength={2000} onChange={e => set('isi', e.target.value)}
                placeholder="Tuliskan data yang benar atau kronologi kendalanya, mis. 'Nama seharusnya Nadia Amelia Putri.'" disabled={busy} />
              <small className="kl-hitung">{form.isi.length}/2000{form.isi.trim().length > 0 && form.isi.trim().length < 10 ? ' · minimal 10 karakter' : ''}</small>
            </label>
            {error && <p className="kl-error" role="alert">{error}</p>}
            <footer className="kl-foot">
              <button type="button" className="kl-btn kl-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
              <button type="submit" className="kl-btn kl-btn--primary" disabled={!siap || busy}>
                {busy ? <LoaderCircle size={16} className="kl-spin" /> : <Send size={15} />}Kirim Laporan
              </button>
            </footer>
          </form>
        ) : (
          <div className="kl-riwayat">
            {riwayat === null ? (
              <p className="kl-kosong"><LoaderCircle size={18} className="kl-spin" />Memuat…</p>
            ) : riwayat.length === 0 ? (
              <p className="kl-kosong"><Inbox size={22} />Belum ada laporan.</p>
            ) : riwayat.map(k => {
              const Ikon = STATUS_IKON[k.status] || Clock3;
              return (
                <article key={k.id} className={`kl-item${k.id === fokusId ? ' is-fokus' : ''}`} ref={k.id === fokusId ? el => el?.scrollIntoView({ block: 'nearest' }) : undefined}>
                  <div className="kl-item-head">
                    <strong>{k.judul}</strong>
                    <span className={`kl-status kl-status--${k.status}`}><Ikon size={12} />{k.statusLabel}</span>
                  </div>
                  <p className="kl-item-meta">{k.kategoriLabel} · {formatWaktu(k.dibuat)}</p>
                  <p className="kl-item-isi">{k.isi}</p>
                  {k.tanggapan && (
                    <div className="kl-tanggapan">
                      <span>Tanggapan Humas{k.ditanggapiAt ? ` · ${formatWaktu(k.ditanggapiAt)}` : ''}</span>
                      <p>{k.tanggapan}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
