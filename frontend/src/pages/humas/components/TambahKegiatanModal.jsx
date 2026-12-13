import { useEffect, useState } from 'react';
import TimeInput from '../../../components/TimeInput';
import { jamValid } from '../../../utils/formatJam';
import { X, CalendarDays } from 'lucide-react';
import useApi from '../../../hooks/useApi';
import { locationsApi, partnersApi, readFileAsDataUrl } from '../../../api';
import Select from '../../../components/Select';
import { dialog } from '../../../components/Dialog';
import useUnsavedChanges from '../../../hooks/useUnsavedChanges';
import PosterDropzone from '../../../components/PosterDropzone';
import FormBuilder from './FormBuilder';
import KalenderKegiatan from '../../../components/KalenderKegiatan';
import { bersihkanDefinisi, periksaDefinisi } from '../../../components/formPendaftaran';
import '../humas.css';

const jenisOptions = ['Workshop', 'Seminar', 'Kuliah Umum', 'Pelatihan', 'Konferensi'];
const jenisPelaksanaanOptions = ['Offline', 'Online'];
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
  sesiKhusus: {},
  gedung: '',
  ruangan: '',
  pembukaan: '',
  penutupan: '',
  kuotaJenis: 'Terbatas',
  kuota: 120,
  formPendaftaran: [],
  abaikanLokasi: false,
};

function rentangHari(mulai, selesai) {
  if (!mulai) return [];
  const out = [];
  for (let d = new Date(`${mulai}T12:00:00Z`); out.length < 60; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > (selesai || mulai)) break;
    out.push(iso);
  }
  return out;
}

function sesiKhususDari(w) {
  const out = {};
  for (const x of w.jadwalSesi || []) out[x.tanggal] = { mulai: x.mulai || w.waktuMulai || '', selesai: x.selesai || w.waktuSelesai || '', judul: x.judul || '' };
  return out;
}

const adaSesiBerbeda = w => (w.jadwalSesi || []).some(x => (x.mulai && x.mulai !== w.waktuMulai) || (x.selesai && x.selesai !== w.waktuSelesai) || x.judul);

const waktuWIB = (tanggal, jam) => new Date(`${tanggal}T${jam || '00:00'}:00+07:00`);

export default function TambahKegiatanModal({ onClose, onSave, editData = null, copyFrom = null, mitraMode = false, mitraBaru = false, instansiSaya = '', tanggalAwal = '' }) {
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
        waktuMulai:       (source.jadwalSesi?.length === 1 && source.jadwalSesi[0].mulai) || source.waktuMulai || '09:00',
        waktuSelesai:     (source.jadwalSesi?.length === 1 && source.jadwalSesi[0].selesai) || source.waktuSelesai || '15:30',
        sesiKhusus:       copyFrom ? {} : sesiKhususDari(source),
        gedung:           source.gedung || '',
        ruangan:          source.ruangan || '',
        pembukaan:        copyFrom ? '' : source.pembukaan || '',
        penutupan:        copyFrom ? '' : source.penutupan || '',
        kuotaJenis:       source.kuota != null ? 'Terbatas' : 'Tanpa Batas',
        kuota:            source.kuota || 120,
        formPendaftaran:  (source.formPendaftaran || []).map(q => ({ ...q, opsi: q.opsi ? [...q.opsi] : undefined, terima: q.terima ? [...q.terima] : undefined })),
        abaikanLokasi: Boolean(source.abaikanLokasi),
      }
    : tanggalAwal ? { ...defaultForm, tanggalMulai: tanggalAwal, tanggalSelesai: tanggalAwal } : defaultForm;

  const [form, setForm] = useState(mitraBaru ? { ...initialForm, penyelenggara: instansiSaya, penyelenggara2: '' } : initialForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dirty = !saving && (Boolean(form.poster) || Object.keys(initialForm).some(k => k !== 'poster' && String(form[k] ?? '') !== String(initialForm[k] ?? '')));
  const guard = useUnsavedChanges(dirty);
  const closeSafely = guard(onClose);

  const { data: partners } = useApi(() => (mitraBaru ? partnersApi.kolaborasi() : partnersApi.list()), [mitraBaru]);
  const { data: locations } = useApi(() => locationsApi.list(), []);
  const mitraOptions = partners?.length ? ['UNAND', ...partners.map(p => p.nama)] : fallbackMitraOptions;
  const mitra2Options = mitraOptions.filter(m => m !== 'UNAND' && m !== 'Lainnya' && m !== form.penyelenggara);
  const jenisMitra = nama => partners?.find(p => p.nama === nama)?.jenis;
  const tanpaAkun = nama => {
    const p = partners?.find(x => x.nama === nama);
    return Boolean(p) && Number(p.jumlahAkunAktif || 0) === 0;
  };
  const mitraTersimpan = (editData?.mitraList || []).map(m => m.nama);
  const bisaDipilih = m => !tanpaAkun(m) || mitraTersimpan.includes(m);
  const opsiMitra = m => <option key={m} value={m}>{`${m}${jenisMitra(m) ? ` (${jenisMitra(m)})` : ''}`}</option>;
  const bermitra = form.penyelenggara && form.penyelenggara !== 'UNAND';
  const [tipePenyelenggara, setTipePenyelenggara] = useState(
    !bermitra ? 'unand' : form.penyelenggara2 ? 'mitra2' : 'humas');
  const pilihTipe = (tipe) => {
    setTipePenyelenggara(tipe);
    setForm(prev => {
      if (tipe === 'unand') return { ...prev, penyelenggara: 'UNAND', penyelenggara2: '' };
      const p1 = prev.penyelenggara === 'UNAND' ? '' : prev.penyelenggara;
      return { ...prev, penyelenggara: p1, penyelenggara2: tipe === 'humas' ? '' : prev.penyelenggara2 };
    });
  };
  const mitraSaja = mitraOptions.filter(m => m !== 'UNAND' && m !== 'Lainnya');
  const opsiKolaborasi = (partners || []).filter(p => p.nama !== instansiSaya && (!p.jenis || p.jenis === 'Fakultas') && Number(p.jumlahAkunAktif ?? 1) > 0).map(p => p.nama);
  const ruanganMap = locations?.length
    ? locations.reduce((map, l) => ({ ...map, [l.gedung]: [...(map[l.gedung] || []), l.ruangan] }), {})
    : fallbackRuanganMap;
  const gedungOptions = Object.keys(ruanganMap);

  const set = (key, val) => setForm(prev => ({ ...prev, [key]: val }));

  const handleGedungChange = (val) => {
    set('gedung', val);
    set('ruangan', ruanganMap[val]?.[0] ?? '');
  };

  const [todayISO] = useState(() => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10));
  const minTanggal = editData?.tanggalMulai && editData.tanggalMulai < todayISO ? editData.tanggalMulai : todayISO;
  const terpisah = form.jadwalMode === 'terpisah';
  const [tanggalBaru, setTanggalBaru] = useState('');
  const tambahTanggal = () => {
    if (!tanggalBaru || tanggalBaru < minTanggal || form.tanggalList.includes(tanggalBaru)) return;
    set('tanggalList', [...form.tanggalList, tanggalBaru].sort());
    setTanggalBaru('');
  };
  const [lihatKalender, setLihatKalender] = useState(false);
  const pakaiTanggal = t => {
    if (terpisah) {
      if (!form.tanggalList.includes(t)) set('tanggalList', [...form.tanggalList, t].sort());
    } else {
      const durasi = form.tanggalMulai && form.tanggalSelesai ? Math.max(0, Math.round((new Date(form.tanggalSelesai) - new Date(form.tanggalMulai)) / 86400000)) : 0;
      const akhir = new Date(`${t}T12:00:00`); akhir.setDate(akhir.getDate() + durasi);
      setForm(prev => ({ ...prev, tanggalMulai: t, tanggalSelesai: akhir.toISOString().slice(0, 10) }));
    }
    setLihatKalender(false);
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
  const daftarHari = terpisah ? form.tanggalList : rentangHari(form.tanggalMulai, form.tanggalSelesai || form.tanggalMulai);
  const [aturSesi, setAturSesi] = useState(() => Boolean(source && !copyFrom && (source.jadwalSesi?.length || 0) >= 2 && adaSesiBerbeda(source)));
  const sesiAktif = aturSesi && daftarHari.length >= 2;
  const nyalakanSesi = on => {
    setAturSesi(on);
    if (on) setForm(prev => ({
      ...prev,
      sesiKhusus: Object.fromEntries(daftarHari.map(t => [t, {
        mulai: prev.sesiKhusus[t]?.mulai || prev.waktuMulai, selesai: prev.sesiKhusus[t]?.selesai || prev.waktuSelesai, judul: prev.sesiKhusus[t]?.judul || '',
      }])),
    }));
  };
  const ubahSesi = (tanggal, key, val) => setForm(prev => ({ ...prev, sesiKhusus: { ...prev.sesiKhusus, [tanggal]: { ...prev.sesiKhusus[tanggal], [key]: val } } }));
  const jadwalSesiPayload = () => daftarHari
    .map(t => ({ tanggal: t, mulai: form.sesiKhusus[t]?.mulai || '', selesai: form.sesiKhusus[t]?.selesai || '', judul: (form.sesiKhusus[t]?.judul || '').trim() }));
  const jamEfektif = sesiAktif
    ? { mulai: form.sesiKhusus[daftarHari[0]]?.mulai || '', selesai: form.sesiKhusus[daftarHari[daftarHari.length - 1]]?.selesai || '' }
    : { mulai: form.waktuMulai, selesai: form.waktuSelesai };
  const sesiBerlaku = () => daftarHari.map((t, i) => ({
    ke: i + 1, tanggal: t,
    mulai: sesiAktif ? form.sesiKhusus[t]?.mulai : form.waktuMulai,
    selesai: sesiAktif ? form.sesiKhusus[t]?.selesai : form.waktuSelesai,
  }));

  const [bentrok, setBentrok] = useState(null);
  const offline = form.jenisPelaksanaan !== 'Online';
  const kunciCek = offline && form.gedung && form.ruangan && daftarHari.length
    ? JSON.stringify([form.gedung, form.ruangan, daftarHari, jamEfektif.mulai, jamEfektif.selesai, sesiAktif ? form.sesiKhusus : null])
    : '';
  useEffect(() => {
    if (!kunciCek) { setBentrok(null); return undefined; }
    const [gedung, ruangan, hari] = JSON.parse(kunciCek);
    let batal = false;
    const t = setTimeout(() => {
      locationsApi.cekBentrok({
        gedung, ruangan, mode: 'offline', tanggalMulai: hari[0], tanggalSelesai: hari[hari.length - 1],
        tanggalList: hari.length >= 2 && terpisah ? hari : undefined,
        waktuMulai: jamEfektif.mulai, waktuSelesai: jamEfektif.selesai,
        jadwalSesi: sesiAktif ? jadwalSesiPayload() : undefined, kecualiId: editData?.id,
      }).then(r => { if (!batal) setBentrok(r?.bentrok ? r : null); }).catch(() => { if (!batal) setBentrok(null); });
    }, 400);
    return () => { batal = true; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kunciCek]);
  const tanggalPertama = terpisah ? (form.tanggalList[0] || '') : form.tanggalMulai;

  const handleSubmit = async (status) => {
    if (saving) return;
    if (!form.judul.trim()) { setError('Judul kegiatan wajib diisi.'); return; }
    if (!mitraMode && !mitraBaru && tipePenyelenggara !== 'unand' && !bermitra) {
      setError(tipePenyelenggara === 'humas' ? 'Pilih mitra yang berkolaborasi dengan Humas UNAND.' : 'Pilih mitra pertama.'); return;
    }
    if (!mitraMode && !mitraBaru && tipePenyelenggara === 'mitra2' && !form.penyelenggara2) { setError('Pilih mitra kedua untuk kegiatan Mitra × Mitra.'); return; }
    if (terpisah) {
      if (form.tanggalList.length < 2) { setError('Tambahkan minimal 2 tanggal untuk jadwal tidak berurutan (atau pilih "Berturut-turut").'); return; }
      if (form.tanggalList.some(d => d < minTanggal)) { setError('Ada tanggal yang sudah lewat. Pilih tanggal hari ini atau setelahnya.'); return; }
    } else {
      if (!form.tanggalMulai) { setError('Tanggal mulai wajib diisi.'); return; }
      if (form.tanggalMulai < minTanggal) { setError('Tanggal mulai tidak boleh tanggal yang sudah lewat.'); return; }
      if (form.tanggalSelesai && form.tanggalSelesai < form.tanggalMulai) { setError('Tanggal selesai tidak boleh sebelum tanggal mulai.'); return; }
    }
    if (!sesiAktif) {
      if (!jamValid(form.waktuMulai) || !jamValid(form.waktuSelesai)) { setError('Isi waktu mulai dan selesai dengan format jam 24 jam, contoh 09:00 dan 15:30.'); return; }
      if (form.waktuSelesai <= form.waktuMulai) { setError('Waktu selesai harus setelah waktu mulai.'); return; }
    }
    if (form.meetingUrl && !/^https?:\/\//i.test(form.meetingUrl.trim())) { setError('Link pertemuan harus diawali https:// (contoh: https://zoom.us/j/123…).'); return; }
    if (form.jenisPelaksanaan !== 'Online' && !form.gedung) { setError('Pilih gedung dan ruangan untuk kegiatan offline.'); return; }
    if (sesiAktif) {
      for (const [i, t] of daftarHari.entries()) {
        const x = form.sesiKhusus[t] || {};
        if (!jamValid(x.mulai) || !jamValid(x.selesai)) { setError(`Isi jam mulai dan selesai sesi ${i + 1} (${formatTgl(t)}), contoh 09:00 dan 15:30.`); return; }
        if (x.selesai <= x.mulai) { setError(`Jam sesi ${i + 1} (${formatTgl(t)}) tidak valid — jam selesai harus setelah jam mulai.`); return; }
      }
    }
    {
      const sekarang = new Date();
      const asli = editData?.jadwalSesi || [];
      for (const x of sesiBerlaku()) {
        if (waktuWIB(x.tanggal, x.mulai) > sekarang) continue;
        const lama = asli.find(a => a.tanggal === x.tanggal && a.mulai === x.mulai);
        if (lama && waktuWIB(lama.tanggal, lama.mulai) <= sekarang) {
          if (waktuWIB(x.tanggal, x.selesai) <= sekarang && x.selesai !== lama.selesai) { setError(`Jam selesai sesi ${x.ke} (${formatTgl(x.tanggal)}) sudah lewat. Pilih jam yang akan datang.`); return; }
          continue;
        }
        setError(`Jadwal sesi ${x.ke} (${formatTgl(x.tanggal)} pukul ${x.mulai}) sudah lewat. Pilih tanggal & jam yang akan datang.`);
        return;
      }
    }
    const galatForm = periksaDefinisi(form.formPendaftaran || []);
    if (galatForm) { setError(`Form pendaftaran: ${galatForm}`); return; }
    if (!form.pembukaan || !form.penutupan) { setError('Isi tanggal pembukaan dan penutupan pendaftaran.'); return; }
    if (form.penutupan < form.pembukaan) { setError('Penutupan pendaftaran tidak boleh sebelum pembukaan pendaftaran.'); return; }
    if (tanggalPertama && form.penutupan > tanggalPertama) { setError(`Penutupan pendaftaran paling lambat ${formatTgl(tanggalPertama)} — pendaftaran harus ditutup sebelum kegiatan dilaksanakan (pada hari H otomatis berakhir pukul ${jamEfektif.mulai} WIB).`); return; }
    const jadwal = terpisah
      ? { tanggalList: form.tanggalList, tanggalMulai: form.tanggalList[0], tanggalSelesai: form.tanggalList[form.tanggalList.length - 1] }
      : { tanggalList: [], tanggalMulai: form.tanggalMulai, tanggalSelesai: form.tanggalSelesai || form.tanggalMulai };
    const tanggalDisplay = form.tanggalMulai && form.tanggalSelesai
      ? (form.tanggalMulai === form.tanggalSelesai ? form.tanggalMulai : `${form.tanggalMulai} – ${form.tanggalSelesai}`)
      : (form.tanggalMulai || '-');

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
        waktuMulai: jamEfektif.mulai,
        waktuSelesai: jamEfektif.selesai,
        jadwalSesi: sesiAktif ? jadwalSesiPayload() : [],
        formPendaftaran: bersihkanDefinisi(form.formPendaftaran || []),
        abaikanLokasi: false,
      };
      delete payload.sesiKhusus;
      if (poster === undefined && copyFrom?.imageUrl) payload.imageUrl = copyFrom.imageUrl;
      if (poster === undefined) delete payload.poster;
      else payload.poster = poster;
      if (!bermitra) payload.penyelenggara2 = '';
      if (mitraMode || mitraBaru) delete payload.abaikanLokasi;
      if (mitraMode) { delete payload.penyelenggara; delete payload.penyelenggara2; delete payload.status; }
      if (mitraBaru) { delete payload.penyelenggara; delete payload.status; payload.penyelenggara2 = form.penyelenggara2 || ''; }
      await onSave?.(payload);
      onClose();
    } catch (err) {
      setError(err.message || 'Kegiatan belum tersimpan.');
    } finally {
      setSaving(false);
    }
  };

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

        <div className="modal-header">
          <div>
            <p className="modal-header-crumb">WORKSHOP UNAND</p>
            <h2 className="modal-header-title">{mitraBaru ? 'Buat Kegiatan Baru' : mitraMode ? 'Lengkapi Detail Kegiatan' : editData ? 'Edit Kegiatan' : copyFrom ? 'Duplikat Kegiatan' : 'Tambah Kegiatan'}</h2>
          </div>
          <button className="modal-close-btn" onClick={closeSafely} aria-label="Tutup">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">

          <div className="modal-section">
            <h3 className="modal-section-title">01 — Informasi Kegiatan</h3>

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

            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Manfaat / benefit <span className="req">*</span></label>
                <textarea
                  className="form-input form-textarea"
                  rows={3}
                  value={form.manfaat}
                  placeholder={'Satu manfaat per baris, mis.\nSertifikat elektronik\nMateri praktik langsung'}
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

            <div className="modal-grid-2">
              <div className="form-group">
                <label className="form-label">Penyelenggara / Mitra <span className="req">*</span></label>
                {mitraBaru ? (
                  <>
                    <p className="form-input" style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', color: '#334155' }}>{instansiSaya || 'Instansi Anda'}</p>
                    <label className="form-label" style={{ marginTop: 12 }}>Kolaborasi dengan <span className="req">*</span></label>
                    <Select className="form-input form-select" value={form.penyelenggara2} onChange={e => set('penyelenggara2', e.target.value)} aria-label="Kolaborasi dengan">
                      <option value="">UNAND (Humas UNAND)</option>
                      {opsiKolaborasi.length > 0 && <optgroup label="Mitra fakultas">{opsiKolaborasi.map(m => <option key={m} value={m}>{m}</option>)}</optgroup>}
                    </Select>
                    <span className="form-hint" style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#64748b' }}>
                      {form.penyelenggara2
                        ? `${form.penyelenggara2} akan meninjau & dapat mengedit, lalu menekan "Buat Kegiatan" agar diajukan ke Humas. Data kegiatan hanya dapat dilihat Anda & fakultas tersebut; absensi dibuka & ditutup oleh Anda sebagai pengusul. Sertifikat ditandatangani kedua pimpinan.`
                        : 'Kegiatan langsung diajukan ke Humas UNAND untuk diterima atau ditolak. Sertifikat ditandatangani mitra lalu Rektor. Kolaborasi selain UNAND hanya dengan mitra fakultas.'}
                    </span>
                  </>
                ) : mitraMode ? (
                  <p className="form-input" style={{ display: 'flex', alignItems: 'center', background: '#f8fafc', color: '#334155' }}>
                    {[form.penyelenggara, form.penyelenggara2].filter(Boolean).join(' & ')}
                  </p>
                ) : (
                  <>
                    <div className="kg-seg" role="radiogroup" aria-label="Jenis penyelenggaraan">
                      {[['unand', 'Humas UNAND'], ['humas', 'Humas × Mitra'], ['mitra2', 'Mitra × Mitra']].map(([k, label]) => (
                        <button key={k} type="button" role="radio" aria-checked={tipePenyelenggara === k}
                          className={tipePenyelenggara === k ? 'is-active' : ''}
                          onClick={() => pilihTipe(k)} disabled={saving || (editData && editData.status && editData.status !== 'draft' && tipePenyelenggara !== k)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {tipePenyelenggara !== 'unand' && (
                      <>
                        <label className="form-label" style={{ marginTop: 12 }}>
                          {tipePenyelenggara === 'humas' ? 'Mitra kolaborasi' : 'Mitra pertama'} <span className="req">*</span>
                        </label>
                        <Select
                          className="form-input form-select"
                          value={form.penyelenggara}
                          onChange={e => setForm(prev => ({ ...prev, penyelenggara: e.target.value, penyelenggara2: e.target.value === prev.penyelenggara2 ? '' : prev.penyelenggara2 }))}
                          aria-label={tipePenyelenggara === 'humas' ? 'Mitra kolaborasi' : 'Mitra pertama'}
                        >
                          <option value="">Pilih mitra</option>
                          {mitraSaja.filter(bisaDipilih).map(opsiMitra)}
                        </Select>
                      </>
                    )}
                    {tipePenyelenggara === 'mitra2' && (
                      <>
                        <label className="form-label" style={{ marginTop: 12 }}>Mitra kedua <span className="req">*</span></label>
                        <Select
                          className="form-input form-select"
                          value={form.penyelenggara2}
                          onChange={e => set('penyelenggara2', e.target.value)}
                          disabled={!bermitra}
                          aria-label="Mitra kedua"
                        >
                          <option value="">{bermitra ? 'Pilih mitra kedua' : 'Pilih mitra pertama terlebih dahulu'}</option>
                          {mitra2Options.filter(bisaDipilih).map(opsiMitra)}
                        </Select>
                      </>
                    )}
                    <span className="form-hint" style={{ display: 'block', marginTop: 6, fontSize: 12, color: '#64748b' }}>
                      {tipePenyelenggara === 'unand'
                        ? 'Diselenggarakan Humas UNAND sendiri. Sertifikat: Humas memilih template lalu mengajukan ke Sekretariat Rektor untuk ditandatangani Rektor.'
                        : tipePenyelenggara === 'humas'
                          ? 'Kolaborasi Humas UNAND dengan mitra. Disimpan sebagai draf: mitra melengkapi & menyetujui, lalu Humas menyetujui sebelum tampil ke peserta. Sertifikat ditandatangani pimpinan mitra, lalu diteruskan ke Sekretariat Rektor untuk ditandatangani Rektor.'
                          : 'Kolaborasi dua mitra. Disimpan sebagai draf: kedua mitra melengkapi & menyetujui, lalu Humas menyetujui sebelum tampil ke peserta. Sertifikat ditandatangani kedua pimpinan mitra (tanpa Rektor).'}
                    </span>
                  </>
                )}
              </div>
              <div className="form-group">
                <label className="form-label">Poster kegiatan <span className="form-label-opt">(opsional)</span></label>
                <PosterDropzone value={form.poster} currentUrl={editData?.imageUrl || copyFrom?.imageUrl} onChange={file => set('poster', file)} disabled={saving} />
              </div>
            </div>
          </div>

          <div className="modal-section">
            <h3 className="modal-section-title">02 — Pelaksanaan</h3>

            <div className="form-group">
              <label className="form-label">Pola jadwal <span className="req">*</span></label>
              <div className="kg-seg" role="radiogroup" aria-label="Pola jadwal">
                <button type="button" role="radio" aria-checked={!terpisah} className={!terpisah ? 'is-active' : ''} onClick={() => set('jadwalMode', 'rentang')}>Berturut-turut</button>
                <button type="button" role="radio" aria-checked={terpisah} className={terpisah ? 'is-active' : ''} onClick={() => set('jadwalMode', 'terpisah')}>Tanggal terpisah (lompat)</button>
              </div>
            </div>

            <div className="kg-cek-kalender">
              <CalendarDays size={18} aria-hidden="true" />
              <span>Cek dulu kegiatan lain & ruangan yang terpakai agar jadwal tidak bentrok.</span>
              <button type="button" onClick={() => setLihatKalender(true)}>Lihat Kalender Kegiatan</button>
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

            {!sesiAktif && (
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Waktu mulai <span className="req">*</span></label>
                  <TimeInput picker placeholder="09:00" value={form.waktuMulai} onChange={v => set('waktuMulai', v)} aria-label="Waktu mulai" />
                </div>
                <div className="form-group">
                  <label className="form-label">Waktu selesai <span className="req">*</span></label>
                  <TimeInput picker placeholder="15:30" value={form.waktuSelesai} onChange={v => set('waktuSelesai', v)} aria-label="Waktu selesai" />
                </div>
              </div>
            )}

            {daftarHari.length >= 2 && (
              <div className="kg-sesi">
                <label className="kg-sesi-toggle">
                  <input type="checkbox" checked={aturSesi} onChange={e => nyalakanSesi(e.target.checked)} />
                  Atur jam & judul berbeda untuk tiap sesi <span className="form-label-opt">({daftarHari.length} sesi · 1 sesi per hari)</span>
                </label>
                {sesiAktif && (
                  <table className="kg-sesi-tabel">
                    <thead><tr><th>Sesi</th><th>Tanggal</th><th>Mulai <span className="req">*</span></th><th>Selesai <span className="req">*</span></th><th>Judul / materi <span className="form-label-opt">(opsional)</span></th></tr></thead>
                    <tbody>
                      {daftarHari.map((t, i) => (
                        <tr key={t}>
                          <td>{i + 1}</td>
                          <td>{formatTgl(t)}</td>
                          <td><TimeInput picker placeholder="09:00" value={form.sesiKhusus[t]?.mulai || ''} onChange={v => ubahSesi(t, 'mulai', v)} aria-label={`Jam mulai sesi ${i + 1}`} /></td>
                          <td><TimeInput picker placeholder="15:30" value={form.sesiKhusus[t]?.selesai || ''} onChange={v => ubahSesi(t, 'selesai', v)} aria-label={`Jam selesai sesi ${i + 1}`} /></td>
                          <td><input className="form-input" maxLength={120} placeholder="mis. Pengantar" value={form.sesiKhusus[t]?.judul || ''} onChange={e => ubahSesi(t, 'judul', e.target.value)} aria-label={`Judul sesi ${i + 1}`} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {sesiAktif && <p className="kg-hint">Jam tiap sesi wajib diisi dan menjadi jadwal kegiatan (menggantikan waktu mulai & selesai umum).</p>}
              </div>
            )}

            {form.jenisPelaksanaan === 'Online' ? (
              <div className="form-group">
                <label className="form-label">Link pertemuan (Zoom / Google Meet) <span className="form-label-opt">(bisa dilengkapi nanti oleh Humas atau Mitra)</span></label>
                <input className="form-input" type="url" inputMode="url" placeholder="https://zoom.us/j/123 4567 8910" value={form.meetingUrl} onChange={e => set('meetingUrl', e.target.value)} />
              </div>
            ) : (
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

            {bentrok && (
              <div className="kg-bentrok" role="alert">
                <strong>Jadwal bentrok dengan kegiatan lain</strong>
                <p>{bentrok.pesan}</p>
                <ul>{bentrok.daftar.slice(0, 4).map((d, i) => <li key={i}>{formatTgl(d.tanggal)} · {d.jam} WIB — {d.kegiatan}</li>)}</ul>
              </div>
            )}

            <div className="modal-info-box">
              Jumlah hari pelaksanaan: {durasiHari} hari{terpisah && durasiHari ? ' (tidak berurutan)' : ''}. Peserta mendaftar satu kali untuk seluruh rangkaian kegiatan.
            </div>
            {form.jenisPelaksanaan !== 'Online' && (
              <p className="modal-info-subtext">
                Koordinat dan radius mengikuti master lokasi. Peminjaman gedung tetap melalui SIPRAS.
              </p>
            )}
          </div>

          <div className="modal-section">
            <h3 className="modal-section-title">03 — Pendaftaran</h3>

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

            <p className="kg-hint" style={{ marginBottom: 12 }}>Pendaftaran harus ditutup sebelum kegiatan dilaksanakan{tanggalPertama ? <> — paling lambat <b>{formatTgl(tanggalPertama)}</b>; pada hari pelaksanaan otomatis berakhir pukul {jamEfektif.mulai || '—'} WIB</> : ''}.</p>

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

          <div className="modal-section">
            <h3 className="modal-section-title">04 — Form Pendaftaran</h3>
            <p className="kg-hint" style={{ marginBottom: 10 }}>Pertanyaan tambahan yang diisi peserta saat mendaftar, misalnya kesiapan laptop, tingkat pengalaman, atau unggahan KTM/CV. Berkas peserta hanya dapat dibuka oleh panitia.</p>
            <FormBuilder value={form.formPendaftaran || []} onChange={v => set('formPendaftaran', v)} adaPendaftar={!copyFrom && Number(editData?.pendaftar) > 0} />
          </div>

        </div>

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
            <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit('draft')} disabled={saving}>
              {saving ? 'Menyimpan…' : editData ? 'Simpan Draf' : 'Simpan Draf & Kirim ke Mitra'}
            </button>
          ) : (
            <>
              {(!editData || editData.status === 'draft') && (
                <button className="modal-btn modal-btn-draft" onClick={() => handleSubmit('draft')} disabled={saving}>
                  {saving ? 'Menyimpan…' : 'Simpan Draft'}
                </button>
              )}
              <button className="modal-btn modal-btn-publish" onClick={() => handleSubmit('publik')} disabled={saving}>
                {saving ? 'Menyimpan…' : !editData ? 'Publikasikan' : editData.status === 'draft' ? 'Publish Kegiatan' : 'Simpan Perubahan'}
              </button>
            </>
          )}
        </div>

      </div>
      {lihatKalender && (
        <div className="kg-kal-overlay" onClick={e => e.stopPropagation()} onMouseDown={e => { if (e.target === e.currentTarget) setLihatKalender(false); }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLihatKalender(false); } }}>
          <div className="kg-kal-box" role="dialog" aria-modal="true" aria-label="Kalender kegiatan">
            <header>
              <div>
                <h3>Kalender Kegiatan</h3>
                <p>Pilih tanggal di kalender untuk melihat kegiatan & ruangan yang sudah terpakai, lalu klik <b>Pakai tanggal ini</b>.</p>
              </div>
              <button type="button" className="modal-close-btn" onClick={() => setLihatKalender(false)} aria-label="Tutup kalender"><X size={18} /></button>
            </header>
            <div className="kg-kal-isi">
              <KalenderKegiatan
                ringkas
                tanggalAwal={(terpisah ? form.tanggalList[0] : form.tanggalMulai) || ''}
                rencana={editData ? [] : daftarHari}
                gedungAwal={form.jenisPelaksanaan === 'Online' ? '' : form.gedung}
                onTambah={pakaiTanggal}
                labelTambah={terpisah ? 'Tambahkan tanggal ini' : 'Pakai tanggal ini'}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
