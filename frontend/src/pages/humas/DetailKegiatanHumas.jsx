import { useState } from 'react';
import { STATUS_KEGIATAN } from './statusKegiatan';
import BuktiPresensi from '../../components/BuktiPresensi';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { Pencil, CalendarDays, Clock, MapPin, Check, Download, QrCode, X, FileText, Search, Inbox, UserCheck, Video, Lock, Flag } from 'lucide-react';
import { usePagination } from '../../components/Pagination';
import TambahKegiatanModal from './components/TambahKegiatanModal';
import useApi from '../../hooks/useApi';
import { attendanceApi, certificatesApi, workshopsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import QrPresensi from '../../components/QrPresensi';
import MeetingLinkCard from '../../components/MeetingLinkCard';
import BackButton from '../../components/BackButton';
import FeedbackPanel from '../../components/FeedbackPanel';
import SertifikatKegiatanPanel from '../../components/SertifikatKegiatanPanel';
import PersetujuanMitra from '../../components/PersetujuanMitra';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import { exportExcel } from '../../utils/excel';
import { toast, dialog } from '../../components/Dialog';
import SyaratKehadiran from '../../components/SyaratKehadiran';
import { LabelPendaftaran, TombolJawaban } from '../../components/JawabanPeserta';
import DokumentasiPanel from '../../components/DokumentasiPanel';
import { bolehPresensiManual, mintaAlasanManual, hariIniWIB, urutanPresensi } from '../../utils/presensiManual';
import PeringatanLokasi from '../../components/PeringatanLokasi';

const TABS = ['Informasi', 'Peserta', 'Presensi', 'Pengumuman & Ulasan', 'Dokumentasi & LPJ'];

const statusConfig = STATUS_KEGIATAN;

const hadirConfig = {
  'hadir-valid':         { label: 'Hadir',               className: 'humas-badge humas-badge-publik' },
  'menunggu-verifikasi': { label: 'Menunggu verifikasi', className: 'humas-badge humas-badge-berlangsung' },
  ditolak:               { label: 'Ditolak',             className: 'humas-badge humas-badge-ditolak' },
  'tidak-hadir':         { label: 'Tidak hadir',         className: 'humas-badge humas-badge-selesai' },
  'belum-hadir':         { label: 'Belum hadir',         className: 'humas-badge humas-badge-selesai' },
};
const DAY_STATUS = { hadir: 'hadir-valid', pending: 'menunggu-verifikasi', ditolak: 'ditolak', 'tidak-hadir': 'tidak-hadir' };

function StatusHadirBadge({ status }) {
  const cfg = hadirConfig[status] ?? hadirConfig['belum-hadir'];
  return <span className={cfg.className}>● {cfg.label}</span>;
}

/** Daftar tanggal (YYYY-MM-DD) dari tanggal mulai s.d. selesai */
function eventDays(start, end) {
  const days = [];
  if (!start) return days;
  for (let d = new Date(`${start}T00:00:00Z`); d <= new Date(`${end || start}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    days.push(d.toISOString().slice(0, 10));
  }
  return days;
}
const formatDay = iso => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

export default function DetailKegiatanHumas() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'presensi' ? 'Presensi' : 'Informasi';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [showEdit, setShowEdit] = useState(false);
  const [selectedDay, setSelectedDay] = useState(null);
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [busyLaporan, setBusyLaporan] = useState(false);
  const [actionError, setActionError] = useState('');
  const [lihatSertifikat, setLihatSertifikat] = useState(false);

  const [cari, setCari] = useState('');
  const { data: kegiatan, loading, error, reload } = useApi(() => workshopsApi.get(id), [id]);
  const q = cari.trim().toLowerCase();
  const cocok = p => !q || p.nama.toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q) || (p.nim || '').includes(q);
  const pesertaFiltered = (kegiatan?.peserta || []).filter(cocok);
  const { pageItems: pesertaPage, pager: pesertaPager } = usePagination(pesertaFiltered, 15);
  const hariAktif = selectedDay || kegiatan?.tanggalMulai;
  // Hari yang ditampilkan di tab Presensi (jadwal tidak berurutan memakai daftar tanggalnya)
  const daftarHari = kegiatan ? (kegiatan.tanggalList?.length ? kegiatan.tanggalList : eventDays(kegiatan.tanggalMulai, kegiatan.tanggalSelesai)) : [];
  const hariTerpilih = selectedDay && daftarHari.includes(selectedDay) ? selectedDay : daftarHari[0];
  const statusPadaHari = p => {
    const att = (p.presensiHarian || []).find(a => a.tanggal === hariTerpilih);
    return att ? DAY_STATUS[att.status] : 'belum-hadir';
  };
  // Peserta yang belum absen tampil paling atas
  const presensiFiltered = (kegiatan?.peserta || [])
    .filter(p => ['terdaftar', 'selesai'].includes(p.registrationStatus) && cocok(p))
    .sort((a, b) => urutanPresensi(statusPadaHari(a)) - urutanPresensi(statusPadaHari(b)));
  const { pageItems: presensiPage, pager: presensiPager } = usePagination(presensiFiltered, 15, 'page2');

  const run = async (fn) => {
    setBusy(true);
    setActionError('');
    try { await fn(); await reload(); return true; }
    catch (err) { setActionError(err.message); return false; }
    finally { setBusy(false); }
  };

  if (loading && !kegiatan) return <PageLoader />;
  if (!kegiatan) {
    return (
      <div style={{ textAlign: 'center', padding: '60px', color: 'var(--gray-500, #6b7280)' }}>
        <ErrorNotice error={error} />
        <p>Kegiatan tidak ditemukan.</p>
        <button className="humas-lihat-btn" style={{ marginTop: 16 }} onClick={() => navigate('/humas/kelola-kegiatan')}>
          Kembali
        </button>
      </div>
    );
  }

  const cfg = statusConfig[kegiatan.status] ?? statusConfig.draft;
  const waktuDisplay = kegiatan.waktu || '-';
  const days = daftarHari;
  const day = hariTerpilih;
  const absensiOpen = kegiatan.statusPresensi === 'dibuka';
  const absensiOnline = kegiatan.mode === 'online';
  // Kolaborasi dua mitra: absensi dibuka & ditutup oleh mitra pengusul (bukan Humas)
  const bolehKelolaAbsensi = !kegiatan.partner2Id;
  // Online: absensi (form unggah bukti) dibuka otomatis saat kegiatan selesai, lalu ditutup/dibuka manual
  const absensiTerkunci = !bolehKelolaAbsensi || (absensiOnline
    ? kegiatan.status !== 'selesai'
    : !absensiOpen && (kegiatan.jadwalBerakhir || kegiatan.absensiBisaDibuka === false));
  const pesertaAktif = (kegiatan.peserta || []).filter(p => ['terdaftar', 'selesai'].includes(p.registrationStatus));
  const adaForm = (kegiatan.formPendaftaran || []).length > 0;

  // Status presensi per peserta untuk hari terpilih
  const toRow = (iso) => (p) => {
    const att = (p.presensiHarian || []).find(a => a.tanggal === iso);
    return {
      id: p.id,
      nama: p.nama,
      attendanceId: att?.id ?? null,
      status: att ? DAY_STATUS[att.status] : 'belum-hadir',
      waktu: att && att.status !== 'tidak-hadir' ? att.waktu : null,
      buktiUrl: att?.fileUrl || null,
      fileName: att?.fileName || '',
      bukti: att ? (att.metode === 'upload' ? `Unggahan: ${att.fileName || 'bukti'}` : att.metode === 'manual' ? 'Dicatat panitia' : kegiatan.mode === 'online' ? 'Kode presensi' : 'Kode QR & GPS') : 'Belum ada',
      alasan: att?.alasanTolak || '',
      metodeManual: att?.metode === 'manual',
      lokasiCuriga: att?.lokasiCuriga || null,
      percobaanLokasiPalsu: p.percobaanLokasiPalsu || 0,
      lokasiPalsuTerakhir: p.lokasiPalsuTerakhir || null,
    };
  };
  const kehadiranHari = (iso, list = pesertaAktif) => list.map(toRow(iso));
  const statsHari = (iso) => {
    const rows = kehadiranHari(iso);
    const count = s => rows.filter(r => r.status === s).length;
    // Tidak ada fitur tolak absen: data lama berstatus ditolak dihitung belum absen
    return { rows, belum: count('belum-hadir') + count('tidak-hadir') + count('ditolak'), pending: count('menunggu-verifikasi'), hadir: count('hadir-valid') };
  };
  const current = statsHari(day);
  const barisHalaman = kehadiranHari(day, presensiPage);
  void hariAktif;

  const toggleAbsensi = async () => {
    const buka = !absensiOpen;
    if (await run(() => workshopsApi.setStatus(kegiatan.id, { statusPresensi: buka ? 'dibuka' : 'ditutup' }))) {
      if (!buka) setQr(null);
      toast(buka
        ? (kegiatan.partnerId ? 'Absensi dibuka. Mitra & peserta terdaftar sudah diberi notifikasi.' : 'Absensi dibuka. Peserta terdaftar sudah diberi notifikasi.')
        : 'Absensi ditutup.');
    }
  };
  const buatKode = () => run(async () => { setQr(await attendanceApi.generateQr(kegiatan.id, kegiatan.mode === 'online' ? 120 : 30)); toast('Kode presensi dinamis aktif — QR berganti setiap 30 detik.'); });
  // Kode aktif dari server (dibuat otomatis saat absensi dibuka) tetap tampil setelah halaman dimuat ulang
  const kodeAktif = qr || (absensiOpen && kegiatan.kodePresensiAktif ? { ...kegiatan.kodePresensiAktif, minutes: null } : null);
  const verifikasi = (attendanceId, status, reason) => run(() => attendanceApi.verify(attendanceId, status, reason));
  // Presensi manual oleh panitia untuk peserta yang tidak bisa presensi sendiri
  const manualAktif = bolehPresensiManual(kegiatan, day);
  // Sertifikat sudah terbit → peserta yang hadir sudah menerima sertifikat; kehadirannya tidak bisa ditolak / dibatalkan lagi
  const kehadiranTerkunci = p => kegiatan.statusSertifikat === 'diterbitkan' && p.status === 'hadir-valid';
  // Bukti kehadiran yang menunggu verifikasi diterima Humas (tidak ada fitur tolak absen)
  const bisaVerifikasi = p => Boolean(p.attendanceId) && p.status === 'menunggu-verifikasi';
  const catatManual = async (p, status) => {
    const alasan = await mintaAlasanManual(dialog, p.nama, day ? formatDay(day) : '', status);
    if (alasan === null) return;
    // Gagal → toast (pesan di atas halaman tidak terlihat saat tabel digulir)
    setBusy(true);
    try {
      await attendanceApi.manual({ registrationId: p.id, tanggal: day, status, alasan });
      await reload();
      toast(status === 'hadir' ? `Kehadiran ${p.nama} dicatat.` : `${p.nama} ditandai tidak hadir.`);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const mintaTandaTangan = () => run(async () => {
    await certificatesApi.submit({ workshopId: kegiatan.id });
    toast(kegiatan.partnerId ? 'Permintaan tanda tangan sertifikat dikirim.' : 'Sertifikat diajukan ke Sekretariat Rektor.');
  });
  // Kegiatan UNAND saja: pengajuan draf / ditolak Sekretariat masih bisa diajukan dari sini
  const unandBelumDiajukan = !kegiatan.partnerId && ['draf', 'ditolak-sekretariat'].includes(kegiatan.statusSertifikat);
  // Kegiatan bermitra: dikelola mitra; Humas memantau & memutuskan persetujuan publikasi
  const kelolaMitra = Boolean(kegiatan.dikelolaMitra);
  // Humas (administrator) dapat mengedit seluruh kegiatan, termasuk kegiatan bermitra
  // Kegiatan selesai dikunci (arsip resmi): tidak dapat diedit maupun dihapus
  const bisaEdit = kegiatan.status !== 'selesai';
  // Laporan pertanggungjawaban tersedia setelah kegiatan dipublikasikan
  const bisaLaporan = !['draft', 'diajukan', 'ditolak'].includes(kegiatan.status);
  const unduhLaporan = async () => {
    setBusyLaporan(true);
    try { await workshopsApi.laporanPdf(kegiatan.id, kegiatan.nama); toast('LPJ kegiatan (PDF) berhasil diunduh.'); }
    catch (err) { toast(err.message, { tone: 'error' }); }
    finally { setBusyLaporan(false); }
  };
  // Humas menyatakan kegiatan selesai (kegiatan UNAND / mitra bersama UNAND; kolaborasi 2 mitra oleh mitra)
  const bisaSelesaikan = ['publik', 'berlangsung'].includes(kegiatan.status) && !kegiatan.partner2Id;
  const nyatakanSelesai = async () => {
    const ok = await dialog.confirm({
      title: 'Kegiatan telah selesai?',
      message: kegiatan.mode === 'online'
        ? 'Status kegiatan menjadi "Selesai" dan absensi online (form unggah bukti per sesi) dibuka untuk peserta sampai Anda menutupnya. Kegiatan selesai tidak dapat diedit lagi.'
        : 'Status kegiatan menjadi "Selesai" dan absensi ditutup. Kegiatan selesai tidak dapat diedit lagi.',
      confirmText: 'Ya, Kegiatan Selesai',
    });
    if (!ok) return;
    if (!(await run(() => workshopsApi.setStatus(kegiatan.id, { status: 'selesai' })))) return;
    const keTemplate = await dialog.confirm({
      title: 'Kegiatan dinyatakan selesai',
      message: 'Anda sekarang bisa mengajukan sertifikat untuk peserta di menu Kelola Template Sertifikat.',
      confirmText: 'Buka Kelola Template', cancelText: 'Nanti',
    });
    if (keTemplate) navigate('/humas/template-sertifikat');
  };
  const publikasikan = async () => {
    const ok = await dialog.confirm({
      title: 'Terima & publikasikan kegiatan?',
      message: `"${kegiatan.nama}" akan tampil untuk peserta dan pendaftaran mengikuti jadwal yang diatur mitra.`,
      confirmText: 'Terima & Publikasikan',
    });
    if (!ok) return;
    if (await run(() => workshopsApi.keputusan(kegiatan.id, 'setujui'))) toast('Kegiatan diterima dan sudah tampil di halaman peserta.');
  };
  const tolakPengajuan = async () => {
    const catatan = await dialog.prompt({
      title: 'Tolak pengajuan kegiatan?',
      message: 'Kegiatan tidak akan dipublikasikan dan tidak tampil ke peserta. Mitra menerima notifikasi beserta alasan penolakan.',
      label: 'Alasan penolakan', placeholder: 'Contoh: Jadwal bentrok dengan agenda universitas.',
      required: true, confirmText: 'Tolak Kegiatan', tone: 'danger',
    });
    if (catatan === null || catatan === undefined) return;
    if (String(catatan).trim().length < 5) { toast('Alasan penolakan minimal 5 karakter.', { tone: 'error' }); return; }
    if (await run(() => workshopsApi.keputusan(kegiatan.id, 'tolak', String(catatan).trim()))) toast('Kegiatan ditolak dan tidak dipublikasikan ke peserta.');
  };
  // Bentuk sertifikat: pratinjau pengajuan (bila ada) atau template yang diunggah untuk kegiatan ini
  const muatSertifikat = () => (kegiatan.submissionId
    ? certificatesApi.submissionPreview(kegiatan.submissionId)
    : certificatesApi.templatePreview(kegiatan.templateSertifikatId));

  const unduhPeserta = async () => {
    const list = kegiatan.peserta ?? [];
    try {
      await exportExcel({
        fileName: `Daftar_Peserta_${kegiatan.nama}`,
        title: 'Daftar Peserta Kegiatan',
        subtitle: 'Hubungan Masyarakat · SERTA UNAND',
        info: [
          ['Kegiatan', kegiatan.nama],
          ['Jadwal', [kegiatan.tanggal, kegiatan.waktu].filter(Boolean).join(' · ') || '-'],
          ['Lokasi', kegiatan.lokasi || (kegiatan.mode === 'online' ? 'Online' : '-')],
          ['Jumlah peserta', `${list.length} orang`],
        ],
        sheets: [{
          name: 'Peserta', numbered: true,
          columns: [
            { header: 'Nama Peserta', key: 'nama' },
            { header: 'NIM', key: 'nim', value: p => p.nim || '-' },
            { header: 'Program Studi', key: 'prodi', value: p => p.prodi || '-' },
            { header: 'Email', key: 'email', value: p => p.email || '-' },
            { header: 'Status Pendaftaran', key: 'statusPendaftaran' },
            { header: 'Status Kehadiran', key: 'statusHadir', value: p => hadirConfig[p.statusHadir]?.label || p.statusHadir },
            // Satu kolom per pertanyaan form pendaftaran kustom (berkas: nama berkas, diunduh lewat aplikasi)
            ...(kegiatan.formPendaftaran || []).map(q => ({
              header: q.label, key: `q_${q.id}`,
              value: p => { const j = (p.jawaban || []).find(x => x.questionId === q.id); return j ? (j.berkas ? `[Berkas] ${j.berkas.nama}` : j.jawaban || '-') : '-'; },
            })),
            ...((kegiatan.formPendaftaran || []).length ? [{ header: 'Form Lengkap', key: 'formLengkap', value: p => (p.formBelumLengkap ? 'Belum' : 'Ya') }] : []),
          ],
          rows: list,
        }],
      });
    } catch (err) {
      toast(`Gagal membuat file Excel: ${err.message}`, { tone: 'error' });
    }
  };

  return (
    <>
    <div className="humas-detail-page">

      <div className="humas-detail-toprow">
        <BackButton to="/humas/kelola-kegiatan" label="Kembali ke daftar kegiatan" />
      </div>

      <ErrorNotice error={actionError ? { message: actionError } : null} />

      <div className="humas-detail-card">

        {/* Event Header */}
        <div className="humas-detail-header">
          <div className="humas-detail-header-left">
            <div className="humas-detail-header-badges">
              <span className="humas-jenis-badge">{kegiatan.jenis.toUpperCase()}</span>
              <span className="humas-pelaksanaan-badge">{kegiatan.jenisPelaksanaan}</span>
              {kegiatan.abaikanLokasi && kegiatan.mode !== 'online' && <span className="humas-mode-uji-badge" title="Presensi tidak memeriksa radius lokasi">MODE UJI · LOKASI DIABAIKAN</span>}
            </div>
            <h2 className="humas-detail-title">{kegiatan.nama}</h2>
            <div className="humas-detail-meta">
              <span><CalendarDays size={13} /> {kegiatan.tanggal}</span>
              <span><Clock size={13} /> {waktuDisplay}</span>
              {kegiatan.mode === 'online'
                ? <span><Video size={13} /> Melalui tautan pertemuan</span>
                : <span><MapPin size={13} /> {kegiatan.lokasi}</span>}
            </div>
          </div>
          <div className="humas-detail-actions">
            {bisaLaporan && (
              <button type="button" className="humas-edit-btn humas-laporan-btn" onClick={unduhLaporan} disabled={busyLaporan}
                title="Laporan pertanggungjawaban: informasi kegiatan, peserta, kehadiran per hari, evaluasi, sertifikat">
                <FileText size={14} /> {busyLaporan ? 'Menyiapkan…' : 'Unduh LPJ (PDF)'}
              </button>
            )}
            {bisaSelesaikan && (
              <button type="button" className="humas-edit-btn" onClick={nyatakanSelesai} disabled={busy}>
                <Flag size={14} /> Kegiatan Telah Selesai
              </button>
            )}
            {bisaEdit && (
              <button className="humas-edit-btn" onClick={() => setShowEdit(true)}>
                <Pencil size={14} />
                {kegiatan.status === 'draft' ? 'Edit Draf' : 'Edit Kegiatan'}
              </button>
            )}
          </div>
        </div>

        <div style={{ padding: '0 24px' }}>
          <PersetujuanMitra kegiatan={kegiatan} role="humas" busy={busy} onPublikasikan={publikasikan} onTolak={tolakPengajuan} />
        </div>

        {/* Tabs */}
        <div className="humas-tabs">
          {TABS.map(tab => (
            <button key={tab} className={'humas-tab-btn' + (activeTab === tab ? ' active' : '')} onClick={() => setActiveTab(tab)}>
              {tab}
            </button>
          ))}
        </div>

        {/* ── Tab: Pengumuman & Ulasan ── */}
        {activeTab === 'Dokumentasi & LPJ' && (
          <div className="humas-tab-content"><DokumentasiPanel workshopId={kegiatan.id} nama={kegiatan.nama} bolehUnggah={!['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(kegiatan.status)} /></div>
        )}
        {activeTab === 'Pengumuman & Ulasan' && (
          <div className="humas-tab-content"><FeedbackPanel workshopId={kegiatan.id} /></div>
        )}

        {/* ── Tab: Informasi ── */}
        {activeTab === 'Informasi' && (
          <div className="humas-detail-body">
            <div className="humas-detail-main">
              {kegiatan.imageUrl && (
                <img src={kegiatan.imageUrl} alt={kegiatan.nama} className="humas-detail-img" />
              )}
              <div className="humas-detail-section">
                <h3 className="humas-detail-section-title">Tentang kegiatan</h3>
                <p className="humas-detail-text">{kegiatan.deskripsi || '-'}</p>
              </div>
              <div className="humas-detail-section">
                <h3 className="humas-detail-section-title">Manfaat / benefit</h3>
                <p className="humas-detail-text">{kegiatan.manfaat || '-'}</p>
              </div>
              <div className="humas-detail-section">
                <h3 className="humas-detail-section-title">Target peserta</h3>
                <p className="humas-detail-text humas-link">{kegiatan.targetPeserta || '-'}</p>
              </div>
              <div className="humas-detail-section">
                <h3 className="humas-detail-section-title">Narasumber</h3>
                <p className="humas-detail-text humas-link">{kegiatan.pemateri || '-'}</p>
              </div>

              <div className="humas-detail-section jadwal-seminar-section">
                <h3 className="humas-detail-section-title">
                  Jadwal {kegiatan.jenis} · {days.length} hari
                </h3>
                <p className="jadwal-seminar-note">
                  Pendaftaran satu kali berlaku untuk seluruh hari kegiatan.
                </p>
                {days.map((d, i) => (
                  <div key={d} className="jadwal-seminar-item">
                    <span className="jadwal-seminar-day">Hari {i + 1}</span>
                    <span className="jadwal-seminar-time">{formatDay(d)} · {waktuDisplay}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="humas-detail-sidebar">
              <MeetingLinkCard workshop={kegiatan} onSaved={reload} />
              <div className="humas-info-card">
                <h3 className="humas-info-card-title">Informasi kegiatan</h3>
                <div className="humas-info-rows">
                  <div className="humas-info-row">
                    <span className="humas-info-label">Penyelenggara / Mitra</span>
                    <span className="humas-info-value humas-link">{kegiatan.penyelenggara}</span>
                  </div>
                  <div className="humas-info-row">
                    <span className="humas-info-label">Tema</span>
                    <span className="humas-info-value">{kegiatan.tema || '-'}</span>
                  </div>
                  <div className="humas-info-row">
                    <span className="humas-info-label">Jenis Pelaksanaan</span>
                    <span className="humas-info-value">{kegiatan.jenisPelaksanaan}</span>
                  </div>
                  {kegiatan.mode !== 'online' && (
                    <div className="humas-info-row">
                      <span className="humas-info-label">Lokasi</span>
                      <span className="humas-info-value">{kegiatan.lokasi}</span>
                    </div>
                  )}
                  <div className="humas-info-row">
                    <span className="humas-info-label">Periode pendaftaran</span>
                    <span className="humas-info-value">{kegiatan.periodePendaftaran}</span>
                  </div>
                  <div className="humas-info-row">
                    <span className="humas-info-label">Kuota</span>
                    <span className="humas-info-value">
                      {kegiatan.pendaftar} / {kegiatan.kuota ?? '∞'}{' '}
                      <span style={{ color: 'var(--gray-500, #6b7280)', fontSize: '12px' }}>terisi</span>
                    </span>
                  </div>
                  <div className="humas-info-row">
                    <span className="humas-info-label">Status sertifikat</span>
                    <span className="humas-info-value">{kegiatan.statusSertifikatLabel}</span>
                  </div>
                  <div className="humas-info-row">
                    <span className="humas-info-label">Status</span>
                    <span className={cfg.className}>● {cfg.label}</span>
                  </div>
                </div>

                <button type="button" className="btn-kelola-absensi" onClick={() => setActiveTab('Presensi')}>
                  <Check size={16} /> Kelola Absensi {kegiatan.jenis}
                </button>

                {/* Pengajuan sertifikat ke Mitra/Rektor */}
                {/* Permintaan tanda tangan dibuat otomatis saat kegiatan selesai; tombol ini cadangan */}
                {/* Kegiatan bermitra: Humas cukup melihat bentuk sertifikat.
                    Penerbit: 2 mitra → mitra; mitra + UNAND → Sekretariat Rektor (setelah TTD Rektor) */}
                {kelolaMitra && (kegiatan.submissionId || kegiatan.templateSertifikatId) && (
                  <button type="button" className="ui-btn humas-cert-request" onClick={() => setLihatSertifikat(true)}>
                    <FileText size={15} /> Lihat bentuk sertifikat
                  </button>
                )}
                {!kelolaMitra && kegiatan.status === 'selesai' && (!kegiatan.statusSertifikat || unandBelumDiajukan) && (
                  <button type="button" className="ui-btn humas-cert-request" onClick={mintaTandaTangan} disabled={busy}>
                    <FileText size={15} /> {kegiatan.partnerId ? 'Kirim permintaan tanda tangan' : kegiatan.statusSertifikat === 'ditolak-sekretariat' ? 'Ajukan ulang ke Sekretariat Rektor' : 'Ajukan ke Sekretariat Rektor'}
                  </button>
                )}
                <p className="humas-cert-note">
                  {kelolaMitra
                    ? (kegiatan.submissionId || kegiatan.templateSertifikatId
                      ? (kegiatan.partner2Id
                        ? 'Kegiatan antar 2 mitra: template dari mitra, ditandatangani pimpinan kedua mitra, lalu diterbitkan mitra ke peserta.'
                        : 'Kegiatan mitra bersama UNAND: template dari mitra, ditandatangani pimpinan mitra → diperiksa & dinomori Sekretariat Rektor → ditandatangani Rektor → diterbitkan Sekretariat Rektor ke peserta.')
                      : 'Mitra belum mengunggah template sertifikat untuk kegiatan ini.')
                    : kegiatan.statusSertifikat === 'ditolak-sekretariat'
                      ? 'Sekretariat Rektor menolak template sertifikat. Lihat catatannya di menu Template Sertifikat, perbaiki, lalu ajukan ulang.'
                      : 'Alur sertifikat UNAND: Humas mengajukan template (menu Template Sertifikat) → Sekretariat Rektor memeriksa → Rektor menandatangani → Sekretariat mengirim ke peserta.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ── Tab: Peserta ── */}
        {activeTab === 'Peserta' && (
          <div className="humas-tab-content">
            <SertifikatKegiatanPanel workshopId={kegiatan.id} namaKegiatan={kegiatan.nama} />
            <div className="ui-table-toolbar">
              <div className="ui-table-search">
                <Search size={15} />
                <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari nama atau email peserta…" />
              </div>
              <button type="button" className="btn-outline-green" onClick={unduhPeserta} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 14px', fontSize: '12.5px' }}>
                <Download size={14} />
                Unduh Data Peserta (CSV)
              </button>
            </div>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Nama Peserta</th>
                    <th>NIM</th>
                    <th>Program Studi</th>
                    <th>Status Pendaftaran</th>
                    <th>Status Kehadiran</th>
                    <th>Syarat Sertifikat</th>
                    {adaForm && <th>Formulir</th>}
                  </tr>
                </thead>
                <tbody>
                  {pesertaFiltered.length === 0 ? (
                    <tr>
                      <td colSpan={adaForm ? 7 : 6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada data peserta.</div></div></td>
                    </tr>
                  ) : (
                    pesertaPage.map(p => (
                      <tr key={p.id}>
                        <td><span className="table-name-bold">{p.nama}</span><div><LabelPendaftaran peserta={p} adaForm={adaForm} /></div></td>
                        <td style={{ fontVariantNumeric: 'tabular-nums' }}>{p.nim || '—'}</td>
                        <td className="ui-cell-muted">{p.prodi || '—'}</td>
                        <td>
                          <span className={p.registrationStatus === 'dibatalkan' ? 'humas-badge humas-badge-selesai' : 'humas-badge humas-badge-publik'}>
                            ● {p.statusPendaftaran}
                          </span>
                        </td>
                        <td><StatusHadirBadge status={p.registrationStatus === 'dibatalkan' ? 'belum-hadir' : p.statusHadir} /></td>
                        <td>{['terdaftar', 'selesai'].includes(p.registrationStatus) ? <SyaratKehadiran kehadiran={p.kehadiran} /> : <span className="ui-cell-muted">—</span>}</td>
                        {adaForm && <td><TombolJawaban peserta={p} /></td>}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              {pesertaPager}
            </div>
          </div>
        )}

        {/* ── Tab: Presensi ── */}
        {activeTab === 'Presensi' && (
          <div className="kelola-absensi-container ka-layout">
            <div className="ka-main">
              <div className="kelola-absensi-header">
                <h2 className="kelola-absensi-title">Kelola Absensi {kegiatan.jenis}</h2>
                <p className="kelola-absensi-sub">{kegiatan.nama} · {kegiatan.jenisPelaksanaan} · {days.length} hari</p>
              </div>

              {/* Linimasa hari kegiatan */}
              <div className="ka-timeline" role="tablist" aria-label="Hari kegiatan">
                {days.map((d, i) => {
                  const st = statsHari(d);
                  const total = st.rows.length || 0;
                  const persen = total ? Math.round((st.hadir / total) * 100) : 0;
                  const aktif = d === day;
                  return (
                    <button key={d} type="button" role="tab" aria-selected={aktif}
                      className={`ka-day${aktif ? ' is-active' : ''}${d === hariIniWIB() ? ' is-today' : ''}`}
                      onClick={() => setSelectedDay(d)}>
                      <span className="ka-day-top">
                        <strong>Hari {i + 1}</strong>
                        {d === hariIniWIB() && <em>Hari ini</em>}
                      </span>
                      <span className="ka-day-date">{formatDay(d)}</span>
                      <span className="ka-day-bar"><i style={{ width: `${persen}%` }} /></span>
                      <span className="ka-day-stat"><b>{st.hadir}</b>/{total} hadir{st.pending ? ` · ${st.pending} menunggu` : ''}</span>
                    </button>
                  );
                })}
              </div>

              <div className="kelola-absensi-kehadiran-section">
                <div className="kelola-absensi-kehadiran-header">
                  <h3 className="kelola-absensi-kehadiran-title">
                    Hari {days.indexOf(day) + 1} — {day ? formatDay(day) : '-'}
                  </h3>
                  {absensiOpen ? <span className="badge-absensi-dibuka">● Absensi Dibuka</span> : <span className="badge-absensi-ditutup">● Absensi Ditutup</span>}
                </div>
  
                <div className="kelola-absensi-stats-grid">
                  <div className="kelola-absensi-stat-card tone-merah"><span className="kelola-absensi-stat-num">{current.belum}</span><span className="kelola-absensi-stat-label">Belum Absen</span></div>
                  <div className="kelola-absensi-stat-card tone-kuning"><span className="kelola-absensi-stat-num">{current.pending}</span><span className="kelola-absensi-stat-label">Menunggu Verifikasi</span></div>
                  <div className="kelola-absensi-stat-card tone-hijau"><span className="kelola-absensi-stat-num">{current.hadir}</span><span className="kelola-absensi-stat-label">Hadir</span></div>
                </div>
  
                <div className="ui-table-toolbar" style={{ marginTop: 16 }}>
                  <div className="ui-table-search">
                  <Search size={15} />
                  <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari nama atau email peserta…" />
                </div>
                </div>
                <div className="table-container" style={{ margin: 0, boxShadow: 'none' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>NAMA PESERTA</th>
                        <th>WAKTU PRESENSI</th>
                        <th>BUKTI KEHADIRAN</th>
                        <th>STATUS VERIFIKASI</th>
                        <th>AKSI</th>
                      </tr>
                    </thead>
                    <tbody>
                      {barisHalaman.length === 0 && (
                        <tr><td colSpan={5} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada peserta terdaftar.</div></div></td></tr>
                      )}
                      {barisHalaman.map(p => (
                        <tr key={p.id}>
                          <td><span className="table-name-bold">{p.nama}</span></td>
                          <td>{p.waktu || '-'}</td>
                          <td>
                            {p.bukti}
                            {p.buktiUrl && (
                              <div><BuktiPresensi url={p.buktiUrl} fileName={p.fileName} nama={p.nama} waktu={p.waktu} label="Lihat foto" busy={busy}
                                onTerima={bisaVerifikasi(p) && p.status !== 'hadir-valid' ? () => verifikasi(p.attendanceId, 'hadir') : undefined} /></div>
                            )}
                            {p.alasan && <div style={{ fontSize: 12, color: '#b91c1c' }}>{p.alasan}</div>}
                            <PeringatanLokasi curiga={p.lokasiCuriga} percobaan={p.percobaanLokasiPalsu} terakhir={p.lokasiPalsuTerakhir} />
                          </td>
                          <td><StatusHadirBadge status={p.status} /></td>
                          <td style={{ fontSize: '13px' }}>
                            {kehadiranTerkunci(p) ? (
                              <span style={{ color: '#64748b' }} title="Sertifikat peserta sudah diterbitkan, kehadiran tidak dapat diubah">Sertifikat terbit</span>
                            ) : <>
                              {bisaVerifikasi(p) ? (
                                <div className="humas-tindakan-group">
                                  {p.status !== 'hadir-valid' && (
                                    <button className="btn-table-action" disabled={busy} onClick={() => verifikasi(p.attendanceId, 'hadir')}>
                                      <Check size={13} /> Terima
                                    </button>
                                  )}
                                </div>
                              ) : null}
                              {manualAktif && p.status !== 'hadir-valid' && p.status !== 'menunggu-verifikasi' && (
                                <button className="btn-table-action" disabled={busy} onClick={() => catatManual(p, 'hadir')} title="Catat hadir secara manual">
                                  <UserCheck size={13} /> Catat Hadir
                                </button>
                              )}
                              {manualAktif && p.status === 'hadir-valid' && p.metodeManual && (
                                <button className="btn-table-action" style={{ color: '#b45309' }} disabled={busy} onClick={() => catatManual(p, 'tidak-hadir')}>
                                  <X size={13} /> Batalkan
                                </button>
                              )}
                              {!manualAktif && !bisaVerifikasi(p) && <span style={{ color: '#64748b' }}>Tidak ada tindakan</span>}
                            </>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {presensiPager}
                </div>
              </div>
              </div>

            {/* Panel kontrol & QR (menempel saat menggulir) */}
            <aside className="ka-side" aria-label="Kontrol presensi">
              <>
              <div className="ka-side-card">
                <p className="ka-side-label">Status absensi</p>
                {absensiOpen
                  ? <span className="badge-absensi-dibuka">● Absensi Dibuka</span>
                  : <span className="badge-absensi-ditutup">● Absensi {kegiatan.statusPresensi === 'ditutup' ? 'Ditutup' : 'Belum Dibuka'}</span>}
                <p className="ka-side-desc">
                  {absensiOnline
                    ? 'Kegiatan online tanpa QR. Absensi dibuka otomatis saat kegiatan dinyatakan selesai: peserta mengisi form unggah bukti kehadiran per sesi dan langsung tercatat hadir. Berkas bukti dapat dilihat di tabel. Absensi tetap terbuka sampai ditutup manual.'
                    : `Peserta memindai QR dinamis dan mengirim lokasi GPS; hadir otomatis bila berada dalam radius gedung/ruangan. Absensi ditutup otomatis pada jam selesai kegiatan${kegiatan.waktuSelesai ? ` (${kegiatan.waktuSelesai} WIB)` : ''}.`}
                  {kelolaMitra && (absensiOnline ? ' Mitra penyelenggara ikut memantau dan dapat membuka/menutup absensi.' : ' Mitra penyelenggara ikut memantau, mencatat presensi manual, dan dapat membuka/menutup absensi.')}
                </p>
                {absensiTerkunci ? (
                  <p className="ka-side-lock" role="status">
                    <Lock size={14} aria-hidden="true" /> {!bolehKelolaAbsensi
                      ? 'Kegiatan kolaborasi dua mitra: absensi dibuka dan ditutup oleh mitra pengusul kegiatan.'
                      : absensiOnline
                      ? (kegiatan.absensiInfoBuka || 'Absensi kegiatan online dibuka otomatis setelah kegiatan dinyatakan selesai.')
                      : kegiatan.jadwalBerakhir
                      ? 'Jadwal pelaksanaan kegiatan sudah lewat, sehingga absensi tidak berlaku lagi dan tidak dapat dibuka kembali.'
                      : kegiatan.absensiInfoBuka || 'Absensi hanya dapat dibuka saat jadwal kegiatan sedang berlangsung.'}
                  </p>
                ) : (
                  <button type="button" className={absensiOpen ? 'btn-tutup-absensi' : 'btn-buka-absensi'} onClick={toggleAbsensi} disabled={busy}>
                    {absensiOpen ? 'Tutup Absensi' : 'Buka Absensi'}
                  </button>
                )}
              </div>
              {absensiOnline ? null : kodeAktif ? (
                <QrPresensi qr={kodeAktif} workshopId={kegiatan.id} slug={kegiatan.slug} title={kegiatan.nama} online={kegiatan.mode === 'online'} onClose={() => setQr(null)} onRenew={buatKode} />
              ) : (
                <div className="ka-side-card ka-qr-empty">
                  <QrCode size={34} />
                  <strong>Belum ada kode presensi aktif</strong>
                  <span>{absensiOpen ? 'Buat kode untuk ditampilkan kepada peserta.' : kegiatan.jadwalBerakhir ? 'Kegiatan sudah lewat — kode presensi tidak dapat dibuat.' : kegiatan.absensiBisaDibuka === false ? 'Kode presensi dibuat otomatis saat absensi dibuka pada jadwal kegiatan.' : 'Buka absensi terlebih dahulu; kode dibuat otomatis.'}</span>
                  {absensiOpen && bolehKelolaAbsensi && (
                    <button type="button" className="btn-lihat-kehadiran" onClick={buatKode} disabled={busy}>
                      <QrCode size={14} style={{ verticalAlign: -2 }} /> Buat Kode Presensi
                    </button>
                  )}
                </div>
              )}
              </>
            </aside>
          </div>
        )}


      </div>
    </div>

    {lihatSertifikat && (
      <PdfPreviewModal
        title={`Bentuk sertifikat: ${kegiatan.nama}`}
        subtitle="Pratinjau dengan data contoh dari template & tanda tangan yang sudah dibubuhkan mitra."
        load={muatSertifikat}
        onClose={() => setLihatSertifikat(false)}
      />
    )}

    {/* ── Modal Edit Kegiatan ── */}
    {showEdit && (
      <TambahKegiatanModal
        onClose={() => setShowEdit(false)}
        onSave={async payload => { await workshopsApi.update(kegiatan.id, payload); await reload(); }}
        editData={kegiatan}
      />
    )}

    </>
  );
}
