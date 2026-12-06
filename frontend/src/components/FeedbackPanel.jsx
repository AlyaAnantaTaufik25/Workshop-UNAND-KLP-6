import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle, Megaphone, MessageSquareText, Search, Send, Star, Users, Mic } from 'lucide-react';
import { feedbackApi } from '../api';
import useApi from '../hooks/useApi';
import { toast } from './Dialog';
import FbModal from './FbModal';
import { Stars } from './StarRating';
import './feedback.css';

const LABEL_SKOR = ['Belum ada ulasan', 'Sangat kurang', 'Kurang', 'Cukup', 'Baik', 'Sangat baik'];
const WARNA_AVATAR = ['#3d8b5a', '#1d5fa8', '#a15c07', '#7c3aed', '#be185d', '#0f766e'];
const inisial = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const warnaAvatar = n => WARNA_AVATAR[[...String(n || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % WARNA_AVATAR.length];
const angka = v => Number(v).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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
        {error && <p className="fb-alert" role="alert">{error}</p>}
      </form>
    </FbModal>
  );
}

const TAMPIL_PANEL = 3; // ulasan terbaru yang tampil langsung di panel
const PER_HALAMAN = 6;

/** Satu ulasan (ringkas: komentar panjang dipotong, bisa dibuka) */
function UlasanItem({ i }) {
  const [buka, setBuka] = useState(false);
  const panjang = (i.komentar || '').length > 180;
  return (
    <li>
      <span className="fb-avatar" style={{ background: warnaAvatar(i.nama) }} aria-hidden="true">{inisial(i.nama)}</span>
      <div>
        <div className="fb-ulasan-top">
          <div><strong>{i.nama}</strong><time>{fmt(i.diperbarui)}</time></div>
          <div className="fb-ulasan-skor">
            {i.ratingPemateri ? <span className="fb-tag" title="Nilai pemateri"><Mic size={11} aria-hidden="true" />{i.ratingPemateri}<Star size={11} aria-hidden="true" /></span> : null}
            <Stars value={i.rating} size={14} />
          </div>
        </div>
        {i.komentar
          ? <p className={panjang && !buka ? 'is-potong' : ''}>{i.komentar}</p>
          : <p className="fb-ulasan-kosong">Tanpa komentar.</p>}
        {panjang && <button type="button" className="fb-ulasan-more" onClick={() => setBuka(b => !b)}>{buka ? 'Tutup' : 'Baca selengkapnya'}</button>}
      </div>
    </li>
  );
}

/** Semua ulasan: filter bintang, cari, dan halaman — tidak memanjang tanpa batas */
function SemuaUlasanModal({ items, onClose }) {
  const [bintang, setBintang] = useState(0); // 0 = semua, -1 = berkomentar
  const [q, setQ] = useState('');
  const [hal, setHal] = useState(1);
  const kata = q.trim().toLowerCase();
  const hitung = useMemo(() => {
    const h = { 0: items.length, '-1': items.filter(i => i.komentar).length };
    for (let b = 1; b <= 5; b++) h[b] = items.filter(i => Number(i.rating) === b).length;
    return h;
  }, [items]);
  const tersaring = items.filter(i => (bintang === 0 || (bintang === -1 ? Boolean(i.komentar) : Number(i.rating) === bintang))
    && (!kata || `${i.nama} ${i.komentar || ''}`.toLowerCase().includes(kata)));
  const totalHal = Math.max(1, Math.ceil(tersaring.length / PER_HALAMAN));
  const halaman = Math.min(hal, totalHal);
  const tampil = tersaring.slice((halaman - 1) * PER_HALAMAN, halaman * PER_HALAMAN);
  const pilih = b => { setBintang(b); setHal(1); };

  return (
    <FbModal wide title={`Semua ulasan (${items.length})`} subtitle="Saring berdasarkan bintang atau cari kata dalam komentar." onClose={onClose}>
      <div className="fb-filter" role="tablist" aria-label="Saring ulasan">
        {[[0, 'Semua'], [5, '5★'], [4, '4★'], [3, '3★'], [2, '2★'], [1, '1★'], [-1, 'Berkomentar']].map(([b, label]) => (
          <button key={b} type="button" role="tab" aria-selected={bintang === b} onClick={() => pilih(b)} disabled={!hitung[b] && bintang !== b}>
            {label}<small>{hitung[b]}</small>
          </button>
        ))}
      </div>
      <label className="fb-cari">
        <Search size={15} aria-hidden="true" />
        <input type="search" value={q} onChange={e => { setQ(e.target.value); setHal(1); }} placeholder="Cari nama atau isi komentar…" aria-label="Cari ulasan" />
      </label>
      {tampil.length === 0 ? <p className="fb-empty">Tidak ada ulasan yang cocok.</p> : (
        <ul className="fb-ulasan fb-ulasan--modal">{tampil.map(i => <UlasanItem key={i.id} i={i} />)}</ul>
      )}
      {totalHal > 1 && (
        <nav className="fb-pager" aria-label="Halaman ulasan">
          <button type="button" onClick={() => setHal(halaman - 1)} disabled={halaman <= 1} aria-label="Sebelumnya"><ChevronLeft size={15} /></button>
          <span>Halaman {halaman} dari {totalHal} · {tersaring.length} ulasan</span>
          <button type="button" onClick={() => setHal(halaman + 1)} disabled={halaman >= totalHal} aria-label="Berikutnya"><ChevronRight size={15} /></button>
        </nav>
      )}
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
  const [semuaUlasan, setSemuaUlasan] = useState(false);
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
                      <small>Dikirim {a.pengirim} ke {a.jumlahPenerima} peserta</small>
                    </li>
                  ))}
                </ul>
              )}
      </section>}

      {showRev && <section className="fb-card fb-card--ulasan" aria-label="Ulasan peserta">
        <header className="fb-card-head">
          <div><h3>Ulasan peserta</h3><p>Penilaian dari peserta yang hadir. Ulasan bersifat opsional.</p></div>
          <span className="fb-ikon" aria-hidden="true"><MessageSquareText size={19} /></span>
        </header>
        {rev.loading ? <p className="fb-empty">Memuat…</p>
          : rev.error ? <p className="fb-alert">{rev.error.message}</p>
            : (
              <>
                <div className="fb-summary">
                  <div className="fb-score">
                    <div className="fb-score-angka"><strong>{r?.rataRata != null ? angka(r.rataRata) : '–'}</strong><span>/5</span></div>
                    <Stars value={r?.rataRata || 0} size={17} />
                    <span className="fb-score-label">{LABEL_SKOR[Math.round(r?.rataRata || 0)]}</span>
                    <small>dari {total} ulasan</small>
                  </div>
                  <div className="fb-dist">
                    {(r?.distribusi || []).map(d => (
                      <div key={d.bintang} className="fb-dist-row">
                        <span>{d.bintang}<Star size={11} aria-hidden="true" /></span>
                        <span className="fb-dist-bar"><i style={{ width: `${total ? (d.jumlah / total) * 100 : 0}%` }} /></span>
                        <span>{d.jumlah}{total ? ` (${Math.round((d.jumlah / total) * 100)}%)` : ''}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="fb-kpis">
                  <span className="fb-kpi"><Users size={13} aria-hidden="true" />Respons {r?.tingkatRespons ?? 0}% dari {r?.jumlahHadir ?? 0} peserta hadir</span>
                  {r?.rataRataPemateri != null && <span className="fb-kpi"><Mic size={13} aria-hidden="true" />Pemateri {angka(r.rataRataPemateri)}/5{r.pemateri ? ` · ${r.pemateri}` : ''}</span>}
                </div>
                {!rev.data?.items?.length ? <p className="fb-empty">Belum ada ulasan. Peserta yang hadir dapat menilai setelah kegiatan selesai.</p> : (
                  <>
                    <ul className="fb-ulasan">
                      {rev.data.items.slice(0, TAMPIL_PANEL).map(i => <UlasanItem key={i.id} i={i} />)}
                    </ul>
                    {rev.data.items.length > TAMPIL_PANEL && (
                      <button type="button" className="fb-lihat-semua" onClick={() => setSemuaUlasan(true)}>
                        Lihat semua {rev.data.items.length} ulasan <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )}
              </>
            )}
      </section>}

      {semuaUlasan && <SemuaUlasanModal items={rev.data?.items || []} onClose={() => setSemuaUlasan(false)} />}
      {open && <AnnounceModal workshopId={workshopId} onClose={() => setOpen(false)} onSent={ann.reload} />}
    </div>
  );
}
