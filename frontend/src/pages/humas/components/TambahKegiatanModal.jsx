import { useState } from 'react';
import TimeInput from '../../../components/TimeInput';
import { jamValid } from '../../../utils/formatJam';
import { X, Clock } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { locationsApi, partnersApi, readFileAsDataUrl } from '../../../api';
import Select from '../../../components/Select';
import { dialog } from '../../../components/Dialog';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import PosterDropzone from '../../../components/PosterDropzone';
// Gaya form ikut dimuat saat modal dibuka dari portal Mitra
import '../humas.css';

const jenisOptions = ['Workshop', 'Seminar', 'Kuliah Umum', 'Pelatihan', 'Konferensi'];
const jenisPelaksanaanOptions = ['Offline', 'Online'];
// Opsi cadangan bila data mitra/gedung dari server belum termuat
const fallbackMitraOptions = ['PT Semen Padang', 'Bank Nagari', 'Fakultas Ekonomi dan Bisnis UNAND', 'Fakultas Teknologi Informasi UNAND', 'UNAND', 'Lainnya'];
const fallbackRuanganMap = {
  'Convention Hall':   ['Ruang Utama', 'Ruang A', 'Ruang B', 'Ruang C'],
  'Gedung Rektorat':   ['Ruang Sidang Lantai 4', 'Ruang Sidang Lantai 3', 'Aula Rektorat'],
  'Gedung Fakultas':   ['Aula Fakultas', 'Ruang Seminar', 'Ruang Kelas Besar'],
  'Aula Utama':        ['Aula Utama', 'Lobby'],
};

const defaultForm = {
  judul: '',
  jenis: 'Workshop',
  jenisPelaksanaan: 'Offline',
  deskripsi: '',
  tema: '',
  pemateri: '',
  manfaat: '',
  targetPeserta: '',
  penyelenggara: 'UNAND',
  penyelenggara2: '',
  poster: null,
  tanggalMulai: '',
  tanggalSelesai: '',
  jadwalMode: 'rentang',
  tanggalList: [],
  meetingUrl: '',
  waktuMulai: '09:00',
  waktuSelesai: '15:30',
  gedung: '',
  ruangan: '',
  pembukaan: '',
  penutupan: '',
  kuotaJenis: 'Terbatas',
  kuota: 120,
};

/**
 * Form kegiatan. mitraMode: dipakai mitra penyelenggara untuk melengkapi draf — penyelenggara
 * tidak dapat diubah dan tidak ada tombol publikasi (publikasi lewat persetujuan mitra & Humas).
 * mitraBaru: mitra membuat kegiatan sendiri (`instansiSaya` = nama instansinya) dan memilih
 * kolaborasi dengan UNAND (langsung diajukan ke Humas) atau mitra lain (ditinjau mitra tersebut dulu).
 */
export default function TambahKegiatanModal({ onClose, onSave, editData = null, copyFrom = null, mitraMode = false, mitraBaru = false, instansiSaya = '' }) {
  // Duplikat: isi form dari kegiatan sumber, kosongkan tanggal & jadikan kegiatan baru
  const source = editData || copyFrom;
  const initialForm = source
    ? {
        judul:            copyFrom ? `${source.nama || source.judul || ''} (Salinan)` : source.nama || source.judul || '',
        jenis:            source.jenis || 'Workshop',
        jenisPelaksanaan: source.jenisPelaksanaan || (source.lokasi?.toLowerCase() === 'online' ? 'Online' : 'Offline'),
        deskripsi:        source.deskripsi || '',
        tema:             source.tema || '',
        pemateri:         source.pemateri || (Array.isArray(source.narasumber) ? source.narasumber.join(', ') : ''),
        manfaat:          source.manfaat || '',
        targetPeserta:    source.targetPeserta || '',
        penyelenggara:    source.mitraList?.[0]?.nama || 'UNAND',
        penyelenggara2:   source.mitraList?.[1]?.nama || '',
        poster:           null,
        tanggalMulai:     copyFrom ? '' : source.tanggalMulai || '',
        tanggalSelesai:   copyFrom ? '' : source.tanggalSelesai || source.tanggalMulai || '',
        jadwalMode:       source.jadwalMode || (source.tanggalList?.length ? 'terpisah' : 'rentang'),
        tanggalList:      copyFrom ? [] : source.tanggalList || [],
        meetingUrl:       source.meetingUrl || '',
        waktuMulai:       source.waktuMulai || '09:00',
        waktuSelesai:     source.waktuSelesai || '15:30',
        gedung:           source.gedung || '',
        ruangan:          source.ruangan || '',
        pembukaan:        copyFrom ? '' : source.pembukaan || '',
        penutupan:        copyFrom ? '' : source.penutupan || '',
        kuotaJenis:       source.kuota != null ? 'Terbatas' : 'Tanpa Batas',
        kuota:            source.kuota || 120,
      }
    : defaultForm;

  const [form, setForm] = useState(mitraBaru ? { ...initialForm, penyelenggara: instansiSaya, penyelenggara2: '' } : initialForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Ada isian yang berubah? → konfirmasi sebelum menutup modal / pindah halaman
  const dirty = !saving && (Boolean(form.poster) || Object.keys(initialForm).some(k => k !== 'poster' && String(form[k] ?? '') !== String(initialForm[k] ?? '')));
  const guard = useUnsavedChanges(dirty);
  const closeSafely = guard(onClose);

  // Opsi penyelenggara & gedung/ruangan dari database
  const { data: partners } = useApi(() => (mitraBaru ? partnersApi.kolaborasi() : partnersApi.list()), [mitraBaru]);
  const { data: locations } = useApi(() => locationsApi.list(), []);
  const mitraOptions = partners?.length ? ['UNAND', ...partners.map(p => p.nama)] : fallbackMitraOptions;
  // Mitra kedua (opsional): mitra terdaftar selain mitra pertama
  const mitra2Options = mitraOptions.filter(m => m !== 'UNAND' && m !== 'Lainnya' && m !== form.penyelenggara);
  const jenisMitra = nama => partners?.find(p => p.nama === nama)?.jenis;
  // Mitra tanpa akun aktif tidak dapat dipilih: tidak ada yang bisa melengkapi, menyetujui, atau menandatangani
  const tanpaAkun = nama => {
    const p = partners?.find(x => x.nama === nama);
    return Boolean(p) && Number(p.jumlahAkunAktif || 0) === 0;
  };
  // Mitra yang sudah terpasang pada kegiatan yang sedang diedit tetap boleh dipertahankan
  const mitraTersimpan = (editData?.mitraList || []).map(m => m.nama);
  const opsiMitra = m => {
    const terkunci = tanpaAkun(m) && !mitraTersimpan.includes(m);
    const label = `${m}${jenisMitra(m) ? ` (${jenisMitra(m)})` : ''}${terkunci ? ' — belum ada akun' : ''}`;
    return <option key={m} value={m} disabled={terkunci}>{label}</option>;
  };
  const adaTanpaAkun = mitraOptions.some(m => tanpaAkun(m));
  const bermitra = form.penyelenggara && form.penyelenggara !== 'UNAND';
  // Mitra pembuat: pilihan kolaborasi = mitra lain yang punya akun aktif (selain instansinya)
  const opsiKolaborasi = (partners || []).filter(p => p.nama !== instansiSaya && Number(p.jumlahAkunAktif ?? 1) > 0).map(p => p.nama);
  const ruanganMap = locations?.length
    ? locations.reduce((map, l) => ({ ...map, [l.gedung]: [...(map[l.gedung] || []), l.ruangan] }), {})
    : fallbackRuanganMap;
  const gedungOptions = Object.keys(ruanganMap);

  const set = (key, val) => setForm(prev => ({ ...prev, [key]: val }));

  const handleGedungChange = (val) => {
    set('gedung', val);
    set('ruangan', ruanganMap[val]?.[0] ?? '');
  };

  // Tanggal yang sudah lewat tidak bisa dipilih (kegiatan lama yang sedang diedit tetap boleh mempertahankan tanggalnya)
  const [todayISO] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const minTanggal = editData?.tanggalMulai && editData.tanggalMulai < todayISO ? editData.tanggalMulai : todayISO;
  const terpisah = form.jadwalMode === 'terpisah';
  const [tanggalBaru, setTanggalBaru] = useState('');
  const tambahTanggal = () => {
    if (!tanggalBaru || tanggalBaru < minTanggal || form.tanggalList.includes(tanggalBaru)) return;
    set('tanggalList', [...form.tanggalList, tanggalBaru].sort());
    setTanggalBaru('');
  };
  const hapusTanggal = d => set('tanggalList', form.tanggalList.filter(x => x !== d));
  const formatTgl = iso => new Date(`${iso}T12:00:00`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const hitungDurasiHari = () => {
    if (terpisah) return form.tanggalList.length;
    if (!form.tanggalMulai || !form.tanggalSelesai) return 0;
    const start = new Date(form.tanggalMulai);
    const end = new Date(form.tanggalSelesai);
    const diffTime = end - start;
    if (isNaN(diffTime) || diffTime < 0) return 0;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays;
  };

  const durasiHari = hitungDurasiHari();
  // Pendaftaran ditutup paling lambat saat kegiatan dimulai (tanggal sesi pertama)
  const tanggalPertama = terpisah ? (form.tanggalList[0] || '') : form.tanggalMulai;

  const handleSubmit = async (status) => {
    if (saving) return;
    if (!form.judul.trim()) { setError('Judul kegiatan wajib diisi.'); return; }
    if (terpisah) {
      if (form.tanggalList.length < 2) { setError('Tambahkan minimal 2 tanggal untuk jadwal tidak berurutan (atau pilih "Berturut-turut").'); return; }
      if (form.tanggalList.some(d => d < minTanggal)) { setError('Ada tanggal yang sudah lewat. Pilih tanggal hari ini atau setelahnya.'); return; }
    } else {
      if (!form.tanggalMulai) { setError('Tanggal mulai wajib diisi.'); return; }
      if (form.tanggalMulai < minTanggal) { setError('Tanggal mulai tidak boleh tanggal yang sudah lewat.'); return; }
      if (form.tanggalSelesai && form.tanggalSelesai < form.tanggalMulai) { setError('Tanggal selesai tidak boleh sebelum tanggal mulai.'); return; }
    }
    // Jam diformat otomatis "HH:MM"; pastikan lengkap & selesai setelah mulai
    if (!jamValid(form.waktuMulai) || !jamValid(form.waktuSelesai)) { setError('Isi waktu mulai dan selesai dengan format jam 24 jam, contoh 09:00 dan 15:30.'); return; }
    if (!terpisah && (form.tanggalSelesai || form.tanggalMulai) === form.tanggalMulai && form.waktuSelesai <= form.waktuMulai) { setError('Waktu selesai harus setelah waktu mulai.'); return; }
    if (form.meetingUrl && !/^https?:\/\//i.test(form.meetingUrl.trim())) { setError('Link pertemuan harus diawali https:// (contoh: https://zoom.us/j/123…).'); return; }
    if (form.jenisPelaksanaan !== 'Online' && !form.gedung) { setError('Pilih gedung dan ruangan untuk kegiatan offline.'); return; }
    if (!form.pembukaan || !form.penutupan) { setError('Isi tanggal pembukaan dan penutupan pendaftaran.'); return; }
    if (form.penutupan < form.pembukaan) { setError('Penutupan pendaftaran tidak boleh sebelum pembukaan pendaftaran.'); return; }
    if (tanggalPertama && form.penutupan > tanggalPertama) { setError(`Penutupan pendaftaran paling lambat ${formatTgl(tanggalPertama)} — pendaftaran harus ditutup sebelum kegiatan dilaksanakan (pada hari H otomatis berakhir pukul ${form.waktuMulai} WIB).`); return; }
    const jadwal = terpisah
      ? { tanggalList: form.tanggalList, tanggalMulai: form.tanggalList[0], tanggalSelesai: form.tanggalList[form.tanggalList.length - 1] }
      : { tanggalList: [], tanggalMulai: form.tanggalMulai, tanggalSelesai: form.tanggalSelesai || form.tanggalMulai };
    const tanggalDisplay = form.tanggalMulai && form.tanggalSelesai
      ? (form.tanggalMulai === form.tanggalSelesai ? form.tanggalMulai : `${form.tanggalMulai} – ${form.tanggalSelesai}`)
      : (form.tanggalMulai || '-');

    // Mengedit kegiatan yang sedang berjalan/selesai tidak menurunkan statusnya ke 'publik'
    const keepStatus = editData && status === 'publik' && ['berlangsung', 'selesai'].includes(editData.status);
    setSaving(true);
    setError('');
    try {
      const poster = form.poster instanceof File ? await readFileAsDataUrl(form.poster) : undefined;
      const payload = {
        ...form,
        ...jadwal,
        meetingUrl: form.jenisPelaksanaan === 'Online' ? form.meetingUrl.trim() : '',
        tanggal: tanggalDisplay,
        lokasi: form.gedung ? `${form.gedung} · ${form.ruangan || 'Ruang Utama'}` : 'Online',
        status: keepStatus ? editData.status : status,
        id: editData?.id,
      };
      // Duplikat tanpa poster baru: pakai poster kegiatan sumber
      if (poster === undefined && copyFrom?.imageUrl) payload.imageUrl = copyFrom.imageUrl;
      if (poster === undefined) delete payload.poster;
      else payload.poster = poster;
      if (!bermitra) payload.penyelenggara2 = '';
      // Mitra hanya melengkapi detail: penyelenggara & status diatur lewat alur persetujuan
      if (mitraMode) { delete payload.penyelenggara; delete payload.penyelenggara2; delete payload.status; }
      // Mitra membuat kegiatan: instansi pembuat ditentukan server; kolaborasi '' = UNAND (Humas)
      if (mitraBaru) { delete payload.penyelenggara; delete payload.status; payload.penyelenggara2 = form.penyelenggara2 || ''; }
      await onSave?.(payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Kegiatan belum tersimpan.');
    } finally {
      setSaving(false);
    }
  };

  // Humas membatalkan kegiatan yang sudah dipublikasikan (peserta & mitra diberi tahu)
  const bisaBatal = !mitraMode && !mitraBaru && editData && ['publik', 'berlangsung'].includes(editData.status);
  const batalkanKegiatan = async () => {
    const ok = await dialog.confirm({
      title: 'Batalkan kegiatan?',
      message: `"${editData.nama}" akan dibatalkan: pendaftaran & absensi ditutup, dan seluruh peserta terdaftar serta mitra penyelenggara diberi tahu. Tindakan ini tidak dapat diurungkan.`,
      confirmText: 'Batalkan Kegiatan', cancelText: 'Kembali', tone: 'danger',
    });
    if (!ok) return;
    setSaving(true); setError('');
    try { await onSave?.({ id: editData.id, status: 'dibatalkan' }); onClose(); }
    catch (err) { setError(err.message || 'Kegiatan belum dibatalkan.'); }
    finally { setSaving(false); }
  };

  return (
    <div className={`modal-overlay${mitraMode || mitraBaru ? ' role-humas' : ''}`} onClick={closeSafely}>
      <div className="modal-box humas-tambah-modal" onClick={e => e.stopPropagation()}>

        {/* ── Header ── */}
        <div className="modal-header">
          <div>
            <p className="modal-header-crumb">WORKSHOP UNAND</p>
            <h2 className="modal-header-title">{mitraBaru ? 'Buat Kegiatan Baru' : mitraMode ? 'Lengkapi Detail Kegiatan' : editData ? 'Edit Kegiatan' : copyFrom ? 'Duplikat Kegiatan' : 'Tambah Kegiatan'}</h2>
          </div>
          <button className="modal-close-btn" onClick={closeSafely} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        {/* ── Scrollable Body ── */}
        <div className="modal-body">

          {/* ── 01 — Informasi Kegiatan ── */}
          <div className="modal-section">
            <h3 className="modal-section-title">01 — Informasi Kegiatan</h3>

            {/* Row 1: Judul kegiatan & Jenis kegiatan */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Judul kegiatan <span className="req">*</span></label>
                <input
                  className="form-input"
                  placeholder=""
                  value={form.judul}
                  onChange={e => set('judul', e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Jenis kegiatan <span className="req">*</span></label>
                <Select
                  className="form-input form-select"
                  value={form.jenis}
                  onChange={e => set('jenis', e.target.value)}
                >
                  {jenisOptions.map(j => <option key={j} value={j}>{j}</option>)}
                </Select>
              </div>
            </div>

            {/* Row 2: Jenis Pelaksanaan & Deskripsi kegiatan */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Jenis Pelaksanaan <span className="req">*</span></label>
                <Select
                  className="form-input form-select"
                  value={form.jenisPelaksanaan}
                  onChange={e => set('jenisPelaksanaan', e.target.value)}
                >
                  {jenisPelaksanaanOptions.map(p => <option key={p} value={p}>{p}</option>)}
                </Select>
              </div>
              <div className="form-group">
                <label className="form-label">Deskripsi kegiatan <span className="req">*</span></label>
                <textarea
                  className="form-input form-textarea"
                  rows={3}
                  value={form.deskripsi}
                  onChange={e => set('deskripsi', e.target.value)}
                />
              </div>
            </div>

            {/* Row 3: Tema & Pemateri / narasumber */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Tema <span className="req">*</span></label>
                <input
                  className="form-input"
                  value={form.tema}
                  onChange={e => set('tema', e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Pemateri / narasumber <span className="req">*</span></label>
                <input
                  className="form-input"
                  value={form.pemateri}
                  onChange={e => set('pemateri', e.target.value)}
                />
              </div>
            </div>

            {/* Row 4: Manfaat / benefit & Target peserta */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Manfaat / benefit <span className="req">*</span></label>
                <textarea
                  className="form-input form-textarea"
                  rows={3}
                  value={form.manfaat}
                  onChange={e => set('manfaat', e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Target peserta <span className="req">*</span></label>
                <input
                  className="form-input"
                  value={form.targetPeserta}
                  onChange={e => set('targetPeserta', e.target.value)}
                />
              </div>
            </div>

            {/* Row 5: Penyelenggara / Mitra & Poster kegiatan */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Penyelenggara / Mitra <span className="req">*</span></label>
                {mitraBaru ? (
                  <>
                    <p className="form-input" style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', color: '#334155' }}>{instansiSaya || 'Instansi Anda'}</p>
                    <label className="form-label" style={{ marginTop: 12 }}>Kolaborasi dengan <span className="req">*</span></label>
                    <Select className="form-input form-select" value={form.penyelenggara2} onChange={e => set('penyelenggara2', e.target.value)} aria-label="Kolaborasi dengan">
                      <option value="">UNAND (Humas UNAND)</option>
                      {opsiKolaborasi.map(m => <option key={m} value={m}>{m}{jenisMitra(m) ? ` (${jenisMitra(m)})` : ''}</option>)}
                    </Select>
                    <span className="form-hint" style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#64748b' }}>
                      {form.penyelenggara2
                        ? `${form.penyelenggara2} akan meninjau & dapat mengedit, lalu menekan "Buat Kegiatan" agar diajukan ke Humas. Sertifikat ditandatangani kedua pimpinan mitra.`
                        : 'Kegiatan langsung diajukan ke Humas UNAND untuk diterima atau ditolak. Sertifikat ditandatangani mitra lalu Rektor.'}
                    </span>
                  </>
                ) : mitraMode ? (
                  <p className="form-input" style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', color: '#334155' }}>
                    {[form.penyelenggara, form.penyelenggara2].filter(Boolean).join(' & ')}
                  </p>
                ) : (
                  <>
                    <Select
                      className="form-input form-select"
                      value={form.penyelenggara}
                      onChange={e => setForm(prev => ({ ...prev, penyelenggara: e.target.value, penyelenggara2: e.target.value === 'UNAND' || e.target.value === prev.penyelenggara2 ? '' : prev.penyelenggara2 }))}
                    >
                      {mitraOptions.map(opsiMitra)}
                    </Select>
                    {/* Mitra kedua selalu terlihat; aktif setelah mitra pertama dipilih */}
                    <label className="form-label" style={{ marginTop: 12 }}>
                      Mitra kedua <span className="form-label-opt">(opsional)</span>
                    </label>
                    <Select
                      className="form-input form-select"
                      value={form.penyelenggara2}
                      onChange={e => set('penyelenggara2', e.target.value)}
                      disabled={!bermitra}
                      aria-label="Mitra kedua (opsional)"
                    >
                      <option value="">{bermitra ? 'Tanpa mitra kedua' : 'Pilih mitra pertama terlebih dahulu'}</option>
                      {mitra2Options.map(opsiMitra)}
                    </Select>
                    {adaTanpaAkun && (
                      <span className="form-hint" style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#b45309' }}>
                        Mitra bertanda “belum ada akun” tidak dapat dipilih. Buat akun mitranya di menu Kelola Pengguna terlebih dahulu.
                      </span>
                    )}
                    {bermitra && (
                      <span className="form-hint" style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#64748b' }}>
                        Kegiatan bermitra disimpan sebagai draf. Mitra melengkapi & menyetujui, lalu Humas menyetujui sebelum tampil ke peserta.
                        Presensi & sertifikat dikelola mitra.
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Poster kegiatan <span className="form-label-opt">(opsional)</span></label>
                <PosterDropzone value={form.poster} currentUrl={editData?.imageUrl || copyFrom?.imageUrl} onChange={file => set('poster', file)} disabled={saving} />
              </div>
            </div>
          </div>

          {/* ── 02 — Pelaksanaan ── */}
          <div className="modal-section">
            <h3 className="modal-section-title">02 — Pelaksanaan</h3>

            {/* Pola jadwal */}
            <div className="form-group">
              <label className="form-label">Pola jadwal <span className="req">*</span></label>
              <div className="kg-seg" role="radiogroup" aria-label="Pola jadwal">
                <button type="button" role="radio" aria-checked={!terpisah} className={!terpisah ? 'is-active' : ''} onClick={() => set('jadwalMode', 'rentang')}>Berturut-turut</button>
                <button type="button" role="radio" aria-checked={terpisah} className={terpisah ? 'is-active' : ''} onClick={() => set('jadwalMode', 'terpisah')}>Tanggal terpisah (lompat)</button>
              </div>
            </div>

            {!terpisah ? (
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Tanggal Mulai <span className="req">*</span></label>
                  <div className="input-with-icon-wrap">
                    <input className="form-input" type="date" min={minTanggal} value={form.tanggalMulai}
                      onChange={e => { set('tanggalMulai', e.target.value); if (form.tanggalSelesai && form.tanggalSelesai < e.target.value) set('tanggalSelesai', e.target.value); }} />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Tanggal Selesai <span className="req">*</span></label>
                  <div className="input-with-icon-wrap">
                    <input className="form-input" type="date" min={form.tanggalMulai || minTanggal} value={form.tanggalSelesai} onChange={e => set('tanggalSelesai', e.target.value)} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">Tanggal pelaksanaan <span className="req">*</span></label>
                <div className="kg-date-add">
                  <input className="form-input" type="date" min={minTanggal} value={tanggalBaru} onChange={e => setTanggalBaru(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); tambahTanggal(); } }} aria-label="Pilih tanggal untuk ditambahkan" />
                  <button type="button" className="ui-btn" onClick={tambahTanggal} disabled={!tanggalBaru}>Tambah tanggal</button>
                </div>
                {form.tanggalList.length > 0 ? (
                  <ul className="kg-date-chips" aria-label="Tanggal terpilih">
                    {form.tanggalList.map((d, i) => (
                      <li key={d}><span>Hari {i + 1} · {formatTgl(d)}</span><button type="button" onClick={() => hapusTanggal(d)} aria-label={`Hapus ${formatTgl(d)}`}>×</button></li>
                    ))}
                  </ul>
                ) : <p className="kg-hint">Belum ada tanggal. Contoh: 3, 5, dan 10 Juni — pilih satu per satu lalu klik "Tambah tanggal".</p>}
              </div>
            )}

            {/* Row 2: Waktu mulai & Waktu selesai */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Waktu mulai <span className="req">*</span></label>
                <div className="input-with-icon-wrap">
                  <TimeInput
                    placeholder="09:00"
                    value={form.waktuMulai}
                    onChange={v => set('waktuMulai', v)}
                    aria-label="Waktu mulai"
                  />
                  <Clock size={15} className="input-field-icon" />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Waktu selesai <span className="req">*</span></label>
                <div className="input-with-icon-wrap">
                  <TimeInput
                    placeholder="15:30"
                    value={form.waktuSelesai}
                    onChange={v => set('waktuSelesai', v)}
                    aria-label="Waktu selesai"
                  />
                  <Clock size={15} className="input-field-icon" />
                </div>
              </div>
            </div>

            {form.jenisPelaksanaan === 'Online' ? (
              <div className="form-group">
                <label className="form-label">Link pertemuan (Zoom / Google Meet) <span className="form-label-opt">(bisa dilengkapi nanti oleh Humas atau Mitra)</span></label>
                <input className="form-input" type="url" inputMode="url" placeholder="https://zoom.us/j/123 4567 8910" value={form.meetingUrl} onChange={e => set('meetingUrl', e.target.value)} />
              </div>
            ) : (
              // Gedung & Ruangan (kegiatan tatap muka)
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Gedung <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.gedung}
                    onChange={e => handleGedungChange(e.target.value)}
                  >
                    <option value="">Pilih gedung</option>
                    {gedungOptions.map(g => <option key={g} value={g}>{g}</option>)}
                  </Select>
                </div>
                <div className="form-group">
                  <label className="form-label">Ruangan <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.ruangan}
                    onChange={e => set('ruangan', e.target.value)}
                  >
                    <option value="">Pilih ruangan</option>
                    {(ruanganMap[form.gedung] ?? []).map(r => <option key={r} value={r}>{r}</option>)}
                  </Select>
                </div>
              </div>

            )}

            {/* Info Box */}
            <div className="modal-info-box">
              Jumlah hari pelaksanaan: {durasiHari} hari{terpisah && durasiHari ? ' (tidak berurutan)' : ''}. Peserta mendaftar satu kali untuk seluruh rangkaian kegiatan.
            </div>
            {form.jenisPelaksanaan !== 'Online' && (
              <p className="modal-info-subtext">
                Koordinat dan radius mengikuti master lokasi. Peminjaman gedung tetap melalui SIPRAS.
              </p>
            )}
          </div>

          {/* ── 03 — Pendaftaran ── */}
          <div className="modal-section">
            <h3 className="modal-section-title">03 — Pendaftaran</h3>

            {/* Row 1: Pembukaan pendaftaran & Penutupan pendaftaran */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Pembukaan pendaftaran <span className="req">*</span></label>
                <div className="input-with-icon-wrap">
                  <input
                    className="form-input"
                    type="date"
                    value={form.pembukaan}
                    max={tanggalPertama || undefined}
                    onChange={e => { set('pembukaan', e.target.value); if (form.penutupan && form.penutupan < e.target.value) set('penutupan', e.target.value); }}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Penutupan pendaftaran <span className="req">*</span></label>
                <div className="input-with-icon-wrap">
                  <input
                    className="form-input"
                    type="date"
                    value={form.penutupan}
                    min={form.pembukaan || undefined}
                    max={tanggalPertama || undefined}
                    onChange={e => set('penutupan', e.target.value)}
                  />
                </div>
              </div>
            </div>

            <p className="kg-hint" style={{ marginBottom: 12 }}>Pendaftaran harus ditutup sebelum kegiatan dilaksanakan{tanggalPertama ? <> — paling lambat <b>{formatTgl(tanggalPertama)}</b>; pada hari pelaksanaan otomatis berakhir pukul {form.waktuMulai} WIB</> : ''}.</p>

            {/* Row 2: Ketentuan kuota & Jumlah kuota */}
            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Ketentuan kuota <span className="req">*</span></label>
                <Select
                  className="form-input form-select"
                  value={form.kuotaJenis}
                  onChange={e => set('kuotaJenis', e.target.value)}
                >
                  <option value="Terbatas">Terbatas</option>
                  <option value="Tanpa Batas">Tanpa Batas</option>
                </Select>
              </div>
              {form.kuotaJenis === 'Terbatas' && (
                <div className="form-group">
                  <label className="form-label">Jumlah kuota <span className="req">*</span></label>
                  <input
                    className="form-input"
                    type="number"
                    min={1}
                    value={form.kuota}
                    onChange={e => set('kuota', e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>

        </div>

        {/* ── Footer Buttons ── */}
        {error && <p role="alert" style={{ margin: '0 24px 12px', padding: '8px 12px', borderRadius: 8, background: '#fef2f2', color: '#b91c1c', fontSize: 13 }}>{error}</p>}
        <div className="modal-footer">
          {bisaBatal && (
            <button type="button" className="modal-btn modal-btn-danger" style={{ marginRight: 'auto' }} onClick={batalkanKegiatan} disabled={saving}>
              Batalkan Kegiatan
            </button>
          )}
          <button className="modal-btn modal-btn-batal" onClick={closeSafely} disabled={saving}>
            Batal
          </button>
          {mitraBaru ? (
            <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit(undefined)} disabled={saving}>
              {saving ? 'Menyimpan…' : form.penyelenggara2 ? 'Buat & Kirim ke Mitra Kolaborasi' : 'Buat & Ajukan ke Humas'}
            </button>
          ) : mitraMode ? (
            <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit(undefined)} disabled={saving}>
              {saving ? 'Menyimpan…' : 'Simpan Perubahan'}
            </button>
          ) : bermitra && (!editData || editData.status === 'draft') ? (
            // Kegiatan bermitra tidak dipublikasikan langsung oleh Humas
            <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit('draft')} disabled={saving}>
              {saving ? 'Menyimpan…' : editData ? 'Simpan Draf' : 'Simpan Draf & Kirim ke Mitra'}
            </button>
          ) : (
            <>
              <button className="modal-btn modal-btn-draft" onClick={() => handleSubmit('draft')} disabled={saving}>
                {saving ? 'Menyimpan…' : 'Simpan Draft'}
              </button>
              <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit('publik')} disabled={saving}>
                {saving ? 'Menyimpan…' : !editData ? 'Publikasikan' : editData.status === 'draft' ? 'Publish Kegiatan' : 'Simpan Perubahan'}
              </button>
            </>
          )}
        </div>

      </div>
    </div>
  );
}
