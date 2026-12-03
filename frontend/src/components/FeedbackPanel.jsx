import { useState } from 'react';
import { LoaderCircle, Megaphone, MessageSquareText, Send } from 'lucide-react';
import { feedbackApi } from '../api';
import useApi from '../hooks/useApi';
import { toast } from './Dialog';
import FbModal from './FbModal';
import { Stars } from './StarRating';
import './feedback.css';

const fmt = v => {
  if (!v) return '-';
  const d = new Date(String(v).replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? '-' : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
};

/** Form kirim pengumuman (dikirim sebagai notifikasi ke peserta) */
function AnnounceModal({ workshopId, onClose, onSent }) {
  const [form, setForm] = useState({ judul: '', pesan: '', target: 'terdaftar' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setError(''); };
  const submit = async e => {
    e.preventDefault();
    if (form.judul.trim().length < 3) return setError('Judul pengumuman minimal 3 karakter.');
    if (form.pesan.trim().length < 5) return setError('Isi pengumuman minimal 5 karakter.');
    setBusy(true);
    try {
      const res = await feedbackApi.announce(workshopId, form);
      toast(`Pengumuman terkirim ke ${res.jumlahPenerima} peserta.`);
      onSent();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <FbModal
      title="Kirim pengumuman"
      subtitle="Dikirim sebagai notifikasi ke lonceng & aplikasi mobile peserta secara langsung."
      onClose={onClose}
      busy={busy}
      footer={<>
        <button type="button" className="fb-btn fb-btn--ghost" onClick={onClose} disabled={busy}>Batal</button>
        <button type="submit" form="fb-announce" className="fb-btn" disabled={busy}>
          {busy ? <LoaderCircle size={15} className="fb-spin" /> : <Send size={15} />}Kirim
        </button>
      </>}
    >
      <form id="fb-announce" className="fb-form" onSubmit={submit}>
        <label className="fb-field">Judul
          <input value={form.judul} maxLength={150} onChange={e => set('judul', e.target.value)} placeholder="mis. Ruangan pindah ke Aula Lantai 2" />
        </label>
        <label className="fb-field">Isi pengumuman
          <textarea value={form.pesan} maxLength={500} onChange={e => set('pesan', e.target.value)} placeholder="Tulis informasi untuk peserta…" />
          <small>{form.pesan.length}/500 karakter</small>
        </label>
        <fieldset className="fb-field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend style={{ marginBottom: 6 }}>Penerima</legend>
          <div className="fb-radio-row">
            <label className="fb-radio"><input type="radio" name="target" checked={form.target === 'terdaftar'} onChange={() => set('target', 'terdaftar')} />Peserta terdaftar</label>
            <label className="fb-radio"><input type="radio" name="target" checked={form.target === 'semua'} onChange={() => set('target', 'semua')} />Termasuk waiting list</label>
          </div>
        </fieldset>
        {error && <p className="fb-alert" role="alert">{error}</p>}
      </form>
    </FbModal>
  );
}

/**
 * Pengumuman & ulasan pada detail kegiatan (Humas & Mitra). show: 'semua' | 'pengumuman' | 'ulasan'.
 * kirim pengumuman + riwayatnya, serta ringkasan ulasan peserta.
 */
export default function FeedbackPanel({ workshopId, canAnnounce = true, show = 'semua' }) {
  const showAnn = show !== 'ulasan';
  const showRev = show !== 'pengumuman';
  const ann = useApi(() => (showAnn ? feedbackApi.announcements(workshopId) : Promise.resolve(null)), [workshopId, showAnn]);
  const rev = useApi(() => (showRev ? feedbackApi.workshopReviews(workshopId) : Promise.resolve(null)), [workshopId, showRev]);
  const [open, setOpen] = useState(false);
  const r = rev.data?.ringkasan;
  const total = r?.jumlahUlasan || 0;

  return (
    <div className="fb-panel">
      {showAnn && <section className="fb-card" aria-label="Pengumuman">
        <header className="fb-card-head">
          <div><h3>Pengumuman ke peserta</h3><p>Info mendadak seperti ruangan pindah atau jadwal mundur.</p></div>
          {canAnnounce && <button type="button" className="fb-btn" onClick={() => setOpen(true)}><Megaphone size={15} />Kirim pengumuman</button>}
        </header>
        {ann.loading ? <p className="fb-empty">Memuat…</p>
          : ann.error ? <p className="fb-alert">{ann.error.message}</p>
            : !ann.data?.length ? <p className="fb-empty">Belum ada pengumuman untuk kegiatan ini.</p>
              : (
                <ul className="fb-list">
                  {ann.data.map(a => (
                    <li key={a.id} className="fb-item">
                      <div className="fb-item-top"><strong>{a.judul}</strong><time>{fmt(a.dikirim)}</time></div>
                      <p>{a.pesan}</p>
                      <small>Dikirim {a.pengirim} ke {a.jumlahPenerima} peserta{a.target === 'semua' ? ' (termasuk waiting list)' : ''}</small>
                    </li>
                  ))}
                </ul>
              )}
      </section>}

      {showRev && <section className="fb-card" aria-label="Ulasan peserta">
        <header className="fb-card-head">
          <div><h3>Ulasan peserta</h3><p>Penilaian dari peserta yang hadir. Ulasan bersifat opsional.</p></div>
          <MessageSquareText size={20} color="#14532d" aria-hidden="true" />
        </header>
        {rev.loading ? <p className="fb-empty">Memuat…</p>
          : rev.error ? <p className="fb-alert">{rev.error.message}</p>
            : (
              <>
                <div className="fb-summary">
                  <div className="fb-score">
                    <strong>{r?.rataRata != null ? r.rataRata.toLocaleString('id-ID') : '–'}</strong>
                    <Stars value={r?.rataRata || 0} size={15} />
                    <small>{total} ulasan</small>
                  </div>
                  <div className="fb-dist">
                    {(r?.distribusi || []).map(d => (
                      <div key={d.bintang} className="fb-dist-row">
                        <span>{d.bintang}★</span>
                        <span className="fb-dist-bar"><i style={{ width: `${total ? (d.jumlah / total) * 100 : 0}%` }} /></span>
                        <span>{d.jumlah}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="fb-kpis">
                  <span className="fb-kpi">Respons {r?.tingkatRespons ?? 0}% dari {r?.jumlahHadir ?? 0} peserta hadir</span>
                  {r?.rataRataPemateri != null && <span className="fb-kpi">Pemateri {r.rataRataPemateri.toLocaleString('id-ID')}★{r.pemateri ? ` · ${r.pemateri}` : ''}</span>}
                </div>
                {!rev.data?.items?.length ? <p className="fb-empty">Belum ada ulasan. Peserta yang hadir dapat menilai setelah kegiatan selesai.</p> : (
                  <ul className="fb-list">
                    {rev.data.items.map(i => (
                      <li key={i.id} className="fb-item">
                        <div className="fb-item-top"><strong>{i.nama}</strong><Stars value={i.rating} size={13} /></div>
                        {i.komentar && <p>{i.komentar}</p>}
                        <small>{fmt(i.diperbarui)}{i.ratingPemateri ? ` · pemateri ${i.ratingPemateri}★` : ''}</small>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
      </section>}

      {open && <AnnounceModal workshopId={workshopId} onClose={() => setOpen(false)} onSent={ann.reload} />}
    </div>
  );
}
