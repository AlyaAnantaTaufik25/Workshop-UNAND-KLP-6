import { useState } from 'react';
import BuktiPresensi from '../../components/BuktiPresensi';
import { useParams, useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, ArrowLeft, Users, UserCheck, UserX, Percent, Download, Inbox, Search, Check, X, QrCode, PlayCircle, Flag, FileText } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import MeetingLinkCard from '../../components/MeetingLinkCard';
import FeedbackPanel from '../../components/FeedbackPanel';
import SertifikatKegiatanPanel from '../../components/SertifikatKegiatanPanel';
import { usePagination } from '../../components/Pagination';
import { exportExcel } from '../../utils/excel';
import { attendanceApi, workshopsApi } from '../../api';
import PersetujuanMitra from '../../components/PersetujuanMitra';
import QrPresensi from '../../components/QrPresensi';
import TambahKegiatanModal from '../humas/components/TambahKegiatanModal';
import { dialog, toast } from '../../components/Dialog';
import Select from '../../components/Select';
import { bolehPresensiManual, mintaAlasanManual, hariIniWIB, urutanPresensi } from '../../utils/presensiManual';
import SyaratKehadiran from '../../components/SyaratKehadiran';
import { LabelPendaftaran, TombolJawaban } from '../../components/JawabanPeserta';
import useApi from '../../hooks/useApi';
import DokumentasiPanel from '../../components/DokumentasiPanel';
import { STATUS_PELAKSANAAN } from './statusPelaksanaan';
import PeringatanLokasi from '../../components/PeringatanLokasi';

const DAY_STATUS = { hadir: 'hadir-valid', pending: 'menunggu-verifikasi', ditolak: 'ditolak', 'tidak-hadir': 'tidak-hadir' };
const STATUS_LABEL = { 'hadir-valid': 'Hadir', 'menunggu-verifikasi': 'Menunggu verifikasi', ditolak: 'Ditolak', 'tidak-hadir': 'Tidak hadir', 'belum-hadir': 'Belum hadir' };
const STATUS_BADGE = { 'hadir-valid': 'badge badge-green', 'menunggu-verifikasi': 'badge badge-amber', ditolak: 'badge badge-orange', 'tidak-hadir': 'badge badge-orange', 'belum-hadir': 'badge badge-gray' };
const METODE = { 'qr-location': 'Kode QR', upload: 'Unggah bukti', manual: 'Dicatat panitia' };
const formatHari = iso => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const formatHariPendek = iso => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
function daftarHari(k) {
  if (k?.tanggalList?.length) return k.tanggalList;
  const out = [];
  if (!k?.tanggalMulai) return out;
  const akhir = k.tanggalSelesai || k.tanggalMulai;
  for (let d = new Date(`${k.tanggalMulai}T00:00:00Z`); d.toISOString().slice(0, 10) <= akhir && out.length < 60; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

const TABS = ['Informasi', 'Rekap', 'Pengumuman', 'Ulasan', 'Dokumentasi & LPJ'];

export default function DetailKegiatanMitra() {
  const { mitraKegiatan, mitraDetailData, reload, currentMitra } = usePortalData();
  const { id } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('Informasi');
  const [hariPilih, setHariPilih] = useState('');
  const [cari, setCari] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyLaporan, setBusyLaporan] = useState(false);
  // Laporan pertanggungjawaban kegiatan (PDF dari server)
  const unduhLaporan = async () => {
    setBusyLaporan(true);
    try { await workshopsApi.laporanPdf(kegiatan.id, kegiatan.nama); toast('LPJ kegiatan (PDF) berhasil diunduh.'); }
    catch (err) { toast(err.message, { tone: 'error' }); }
    finally { setBusyLaporan(false); }
  };
  const [showEdit, setShowEdit] = useState(false);
  const [qr, setQr] = useState(null);

  const kegiatan = mitraKegiatan.find(k => k.id === Number(id));
  // Jawaban form pendaftaran hanya ada di detail kegiatan (dimuat bila kegiatan memakai form)
  const adaForm = (kegiatan?.formPendaftaran || []).length > 0;
  const { data: detailServer } = useApi(() => (kegiatan ? workshopsApi.get(kegiatan.id) : Promise.resolve(null)), [kegiatan?.id, kegiatan?.pendaftar]);
  const infoDaftar = Object.fromEntries((detailServer?.peserta || []).map(p => [p.registrationId, p]));
  const detail = mitraDetailData[Number(id)] ?? {
    tema: '-', waktu: '-', periodePendaftaran: '-', statusSertifikat: '-',
    tentang: '-', manfaat: '-', targetPeserta: '-', narasumber: [],
    peserta: [], rekap: { totalPendaftar: kegiatan?.pendaftar || 0, pesertaHadir: 0 },
  };

  // Peserta terkonfirmasi + presensi per hari kegiatan
  const hariList = daftarHari(kegiatan);
  const hari = hariList.includes(hariPilih) ? hariPilih : (hariList.filter(d => d <= hariIniWIB()).pop() || hariList[0]);
  const peserta = (detail.peserta || []).filter(p => ['terdaftar', 'selesai'].includes(p.registrationStatus));
  const statusHari = (p, tgl) => {
    const att = (p.presensiHarian || []).find(a => a.tanggal === tgl);
    return { att, status: att ? DAY_STATUS[att.status] : 'belum-hadir' };
  };
  const barisHari = peserta.map(p => {
    const { att, status } = statusHari(p, hari);
    return { id: p.id, nama: p.nama, nim: p.nim || '-', waktu: att && att.status !== 'tidak-hadir' ? att.waktu : null, metode: att?.metode || null, status, attendanceId: att?.id || null, buktiUrl: att?.fileUrl || null, fileName: att?.fileName || '', alasan: att?.alasanTolak || '', kehadiran: p.kehadiran, lokasiCuriga: att?.lokasiCuriga || null, percobaanLokasiPalsu: p.percobaanLokasiPalsu || 0, lokasiPalsuTerakhir: p.lokasiPalsuTerakhir || null };
  });
  const q = cari.trim().toLowerCase();
  // Yang belum absen paling atas, lalu bukti yang menunggu verifikasi
  const tampil = barisHari.filter(p => !q || p.nama.toLowerCase().includes(q))
    .sort((x, y) => urutanPresensi(x.status) - urutanPresensi(y.status));
  const { pageItems, pager } = usePagination(tampil, 15);

  if (!kegiatan) {
    return (
      <div style={{ textAlign: 'center', padding: '60px', color: 'var(--mitra-muted)' }}>
        <p>Kegiatan tidak ditemukan.</p>
        <button className="mitra-btn mitra-btn--secondary" style={{ marginTop: 16 }} onClick={() => navigate('/mitra/kegiatan-kerja-sama')}>
          Kembali
        </button>
      </div>
    );
  }

  const manualAktif = bolehPresensiManual(kegiatan, hari);
  const jalankan = async (fn, pesan) => {
    setBusy(true);
    try { await fn(); await reload(); if (pesan) toast(pesan); return true; }
    catch (err) { toast(err.message, { tone: 'error' }); return false; }
    finally { setBusy(false); }
  };
  // Mitra kolaborasi meninjau lalu "Buat Kegiatan" → diajukan ke Humas
  const setujui = async () => {
    const ok = await dialog.confirm({
      title: 'Buat kegiatan & ajukan ke Humas?',
      message: kegiatan.mitraList?.length > 1
        ? 'Setelah seluruh mitra menyetujui, kegiatan dikirim ke Humas untuk diterima atau ditolak. Detail tidak bisa diubah selama ditinjau Humas.'
        : 'Kegiatan dikirim ke Humas untuk diterima atau ditolak.',
      confirmText: 'Buat Kegiatan',
    });
    if (ok) await jalankan(() => workshopsApi.setujuiMitra(kegiatan.id), 'Berhasil! Persetujuan instansi Anda tersimpan.');
  };
  // Absensi dibuka & ditutup oleh penyelenggara: Humas atau mitra; kolaborasi dua mitra → mitra pengusul saja
  const presensiAktif = ['publik', 'berlangsung', 'selesai'].includes(kegiatan.status);
  const absensiOpen = kegiatan.statusPresensi === 'dibuka';
  const absensiOnline = kegiatan.mode === 'online';
  const bolehKelolaAbsensi = !kegiatan.partner2Id || kegiatan.partnerId === currentMitra?.partnerId;
  // Offline: dapat dibuka saat jadwal berlangsung; online: dibuka otomatis saat selesai, lalu buka/tutup manual
  const bisaBukaAbsensi = absensiOnline ? kegiatan.status === 'selesai' : kegiatan.absensiBisaDibuka !== false && !kegiatan.jadwalBerakhir;
  const toggleAbsensi = () => jalankan(async () => {
    const buka = !absensiOpen;
    await workshopsApi.setStatus(kegiatan.id, { statusPresensi: buka ? 'dibuka' : 'ditutup' });
    if (!buka) setQr(null);
  }, absensiOpen ? 'Absensi ditutup.' : 'Absensi dibuka.');
  const buatKode = () => jalankan(async () => {
    const aktif = await attendanceApi.currentQr(kegiatan.id);
    setQr(aktif || await attendanceApi.generateQr(kegiatan.id, kegiatan.mode === 'online' ? 120 : 30));
  });
  const kodeAktif = qr || (absensiOpen && kegiatan.kodePresensiAktif ? kegiatan.kodePresensiAktif : null);
  // Mitra penyelenggara menandai kegiatan berlangsung / selesai
  const ubahPelaksanaan = async status => {
    const selesai = status === 'selesai';
    const ok = await dialog.confirm({
      title: selesai ? 'Kegiatan telah selesai?' : 'Tandai kegiatan sedang berlangsung?',
      message: selesai
        ? (kegiatan.mode === 'online'
          ? 'Status kegiatan menjadi "Selesai" dan absensi online (form unggah bukti per sesi) dibuka untuk peserta sampai ditutup penyelenggara. Humas & mitra lain diberi notifikasi.'
          : 'Status kegiatan menjadi "Selesai" dan absensi ditutup. Humas & mitra lain diberi notifikasi.')
        : 'Status kegiatan berubah menjadi "Berlangsung".',
      confirmText: selesai ? 'Ya, Kegiatan Selesai' : 'Tandai Berlangsung',
    });
    if (!ok) return;
    const berhasil = await jalankan(() => workshopsApi.setStatus(kegiatan.id, { status }), selesai ? 'Berhasil! Kegiatan dinyatakan selesai.' : 'Kegiatan ditandai berlangsung.');
    if (selesai && berhasil !== false) {
      const keTemplate = await dialog.confirm({
        title: 'Kegiatan dinyatakan selesai',
        message: 'Anda sekarang bisa mengajukan sertifikat untuk peserta di menu Kelola Template Sertifikat.',
        confirmText: 'Buka Kelola Template', cancelText: 'Nanti',
      });
      if (keTemplate) navigate('/mitra/template-sertifikat');
    }
  };
  const catatManual = async (p, status) => {
    const alasan = await mintaAlasanManual(dialog, p.nama, hari ? formatHari(hari) : '', status);
    if (alasan === null) return;
    setBusy(true);
    try {
      await attendanceApi.manual({ registrationId: p.id, tanggal: hari, status, alasan });
      await reload();
      toast(status === 'hadir' ? `Kehadiran ${p.nama} dicatat.` : `${p.nama} ditandai tidak hadir.`);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  // Verifikasi bukti presensi online (terima / tolak dengan alasan)
  const verifikasi = async (p, status) => {
    let reason;
    if (status === 'ditolak') {
      reason = await dialog.prompt({
        title: `Tolak presensi ${p.nama}`, label: 'Alasan penolakan', required: true, confirmText: 'Tolak Presensi',
        placeholder: 'Contoh: bukti tidak sesuai / peserta tidak terlihat di lokasi.',
      });
      if (reason === null || reason === undefined || !String(reason).trim()) return;
    }
    setBusy(true);
    try {
      await attendanceApi.verify(p.attendanceId, status, reason ? String(reason).trim() : undefined);
      await reload();
      toast(status === 'hadir' ? `Kehadiran ${p.nama} diterima.` : `Presensi ${p.nama} ditolak.`);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  const adaPending = barisHari.some(r => r.status === 'menunggu-verifikasi');
  // Bukti unggahan bisa diterima / ditolak kapan saja (mis. tangkapan layar yang janggal setelah dicek ulang)
  // Setelah sertifikat terbit, peserta yang hadir sudah menerima sertifikat → kehadirannya terkunci
  const kehadiranTerkunci = p => kegiatan.statusSertifikat === 'diterbitkan' && p.status === 'hadir-valid';
  // Presensi online maupun offline (QR & GPS) bisa ditolak bila janggal; presensi manual dikoreksi lewat "Batalkan"
  const bisaVerifikasi = p => Boolean(p.attendanceId) && !kehadiranTerkunci(p)
    && (p.status === 'menunggu-verifikasi' || (p.metode !== 'manual' && ['hadir-valid', 'ditolak'].includes(p.status)));
  const kolomAksi = manualAktif || barisHari.some(bisaVerifikasi);

  const [statusCls, statusLbl] = STATUS_PELAKSANAAN[kegiatan.status] || STATUS_PELAKSANAAN.selesai;
  const totalPendaftar = detail.rekap?.totalPendaftar ?? kegiatan.pendaftar ?? 0;
  const pesertaHadir = detail.rekap?.pesertaHadir ?? 0;
  const persenHadir = totalPendaftar ? Math.round((pesertaHadir / totalPendaftar) * 100) : 0;
  const poster = kegiatan.imageUrl || detail.imageUrl;

  // Unduh rekap: data peserta + status kehadiran setiap hari kegiatan (satu berkas Excel)
  const unduhRekap = () => exportExcel({
    fileName: `Rekap_Peserta_${kegiatan.nama}`,
    title: 'Rekap Peserta & Presensi Kegiatan',
    subtitle: `${kegiatan.penyelenggara || 'Mitra'} · SERTA UNAND`,
    info: [
      ['Kegiatan', kegiatan.nama],
      ['Tanggal', kegiatan.tanggal || '-'],
      ['Lokasi', kegiatan.lokasi || '-'],
      ['Kehadiran', `${pesertaHadir} dari ${totalPendaftar} peserta hadir (${persenHadir}%)`],
    ],
    sheets: [{
      name: 'Peserta & Presensi',
      numbered: true,
      columns: [
        { header: 'Nama Peserta', key: 'nama' },
        { header: 'NIM', key: 'nim', value: p => p.nim || '-' },
        { header: 'Status Pendaftaran', key: 'statusPendaftaran', value: p => p.statusPendaftaran || 'Terdaftar' },
        ...hariList.map((d, i) => ({
          header: hariList.length > 1 ? `Hari ${i + 1} (${formatHariPendek(d)})` : 'Status Kehadiran',
          key: `hari_${d}`,
          value: p => {
            const { att, status } = statusHari(p, d);
            return STATUS_LABEL[status] + (att?.waktu && status === 'hadir-valid' ? ` · ${att.waktu}` : '');
          },
        })),
        ...(hariList.length > 1 ? [{ header: 'Jumlah Hari Hadir', key: 'jumlahHadir', type: 'number', value: p => hariList.filter(d => statusHari(p, d).status === 'hadir-valid').length }] : []),
        ...(kegiatan.formPendaftaran || []).map(q => ({
          header: q.label, key: `q_${q.id}`,
          value: p => { const j = (infoDaftar[p.id]?.jawaban || []).find(x => x.questionId === q.id); return j ? (j.berkas ? `[Berkas] ${j.berkas.nama}` : j.jawaban || '-') : '-'; },
        })),
        { header: 'Metode Presensi', key: 'metode', value: p => [...new Set((p.presensiHarian || []).filter(a => a.metode && DAY_STATUS[a.status] === 'hadir-valid').map(a => METODE[a.metode] || a.metode))].join(', ') || '-' },
      ],
      rows: peserta,
    }, {
      // Ringkasan kehadiran per hari pelaksanaan
      name: 'Ringkasan per Hari',
      numbered: true,
      totals: hariList.length > 1,
      columns: [
        { header: 'Hari', key: 'hari', width: 34 },
        { header: 'Hadir', key: 'hadir', type: 'number' },
        { header: 'Menunggu Verifikasi', key: 'menunggu', type: 'number' },
        { header: 'Ditolak', key: 'ditolak', type: 'number' },
        { header: 'Tidak / Belum Hadir', key: 'absen', type: 'number' },
        { header: 'Kehadiran', key: 'persen', type: 'percent' },
      ],
      rows: hariList.map((d, i) => {
        const st = peserta.map(p => statusHari(p, d).status);
        const n = k => st.filter(x => x === k).length;
        return {
          hari: `${hariList.length > 1 ? `Hari ${i + 1} · ` : ''}${formatHari(d)}`,
          hadir: n('hadir-valid'), menunggu: n('menunggu-verifikasi'), ditolak: n('ditolak'),
          absen: n('tidak-hadir') + n('belum-hadir'),
          persen: peserta.length ? n('hadir-valid') / peserta.length : 0,
        };
      }),
      emptyText: 'Jadwal kegiatan belum diatur',
    }],
  });

  return (
    <div className="mitra-stack">
      <div>
        <button className="mitra-back-btn" onClick={() => navigate('/mitra/kegiatan-kerja-sama')}>
          <ArrowLeft size={16} /> Kembali ke daftar kegiatan
        </button>
      </div>

      <div className="mitra-card">
        {/* Header kegiatan */}
        <div className="mitra-detail-header">
          <div className="mitra-detail-header-left">
            <span className="mitra-jenis-badge">{kegiatan.jenis.toUpperCase()}</span>
            <h2 className="mitra-detail-title">{kegiatan.nama}</h2>
            <div className="mitra-detail-meta">
              <span><CalendarDays size={14} color="var(--mitra-accent)" /> {kegiatan.tanggal}</span>
              {detail?.waktu && <span><Clock size={14} color="var(--mitra-accent)" /> {detail.waktu}</span>}
              <span><MapPin size={14} color="var(--mitra-accent)" /> {kegiatan.lokasi}</span>
            </div>
          </div>
          <div className="mitra-detail-header-actions">
            <span className={statusCls}>{statusLbl}</span>
            {!['draft', 'diajukan', 'ditolak'].includes(kegiatan.status) && (
              <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busyLaporan} onClick={unduhLaporan}
                title="Laporan pertanggungjawaban: informasi kegiatan, peserta, kehadiran per hari, evaluasi, sertifikat">
                <FileText size={14} /> {busyLaporan ? 'Menyiapkan…' : 'Unduh LPJ (PDF)'}
              </button>
            )}
            {kegiatan.status === 'publik' && (
              <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => ubahPelaksanaan('berlangsung')}>
                <PlayCircle size={14} /> Tandai Berlangsung
              </button>
            )}
            {['publik', 'berlangsung'].includes(kegiatan.status) && (
              <button type="button" className="mitra-btn mitra-btn--sm" disabled={busy} onClick={() => ubahPelaksanaan('selesai')}>
                <Flag size={14} /> Kegiatan Telah Selesai
              </button>
            )}
          </div>
        </div>

        <div style={{ padding: '0 24px' }}>
          <PersetujuanMitra kegiatan={kegiatan} role="mitra" myPartnerId={currentMitra?.partnerId} busy={busy}
            onEdit={() => setShowEdit(true)} onSetujui={setujui} />
        </div>

        <div className="mitra-tabs" role="tablist">
          {TABS.map(tab => (
            <button key={tab} type="button" role="tab" aria-selected={activeTab === tab}
              className={'mitra-tab-btn' + (activeTab === tab ? ' is-active' : '')} onClick={() => setActiveTab(tab)}>
              {tab}
            </button>
          ))}
        </div>

        {/* ── Informasi ── */}
        {activeTab === 'Informasi' && (
          <div className="mitra-detail-body">
            <div className="mitra-detail-main">
              {poster && (
                <div className="mitra-detail-poster">
                  <img src={poster} alt={`Poster ${kegiatan.nama}`} onError={e => { e.currentTarget.parentElement.style.display = 'none'; }} />
                </div>
              )}
              <div className="mitra-detail-section">
                <h3 className="mitra-detail-section-title">Tentang kegiatan</h3>
                <p className="mitra-detail-text">{detail?.tentang || '-'}</p>
              </div>
              <div className="mitra-detail-section">
                <h3 className="mitra-detail-section-title">Manfaat / benefit</h3>
                <p className="mitra-detail-text">{detail?.manfaat || '-'}</p>
              </div>
              <div className="mitra-detail-section">
                <h3 className="mitra-detail-section-title">Target peserta</h3>
                <p className="mitra-detail-text">{detail?.targetPeserta || '-'}</p>
              </div>
              <div className="mitra-detail-section">
                <h3 className="mitra-detail-section-title">Narasumber</h3>
                {detail?.narasumber?.length
                  ? detail.narasumber.map((n, i) => <p key={i} className="mitra-detail-text">{n}</p>)
                  : <p className="mitra-detail-text">-</p>}
              </div>
            </div>

            <div className="mitra-detail-sidebar">
              <MeetingLinkCard workshop={kegiatan} onSaved={reload} />
              <div className="mitra-info-card">
                <h3 className="mitra-info-card-title">Informasi kegiatan</h3>
                <div className="mitra-info-rows">
                  <div className="mitra-info-row"><span className="mitra-info-label">Penyelenggara / Mitra</span><span className="mitra-info-value">{kegiatan.penyelenggara}</span></div>
                  <div className="mitra-info-row"><span className="mitra-info-label">Tema</span><span className="mitra-info-value">{detail?.tema || '-'}</span></div>
                  <div className="mitra-info-row"><span className="mitra-info-label">Lokasi</span><span className="mitra-info-value">{kegiatan.lokasi}</span></div>
                  <div className="mitra-info-row"><span className="mitra-info-label">Periode pendaftaran</span><span className="mitra-info-value">{detail?.periodePendaftaran || '-'}</span></div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Kuota</span>
                    <span className="mitra-info-value">{kegiatan.pendaftar} / {kegiatan.kuota ?? 'Tanpa batas'} <span style={{ color: 'var(--mitra-muted)', fontSize: 12 }}>terisi</span></span>
                  </div>
                  <div className="mitra-info-row"><span className="mitra-info-label">Status sertifikat</span><span className="mitra-info-value">{detail?.statusSertifikat || '-'}</span></div>
                  <div className="mitra-info-row"><span className="mitra-info-label">Status pelaksanaan</span><span className={statusCls}>{statusLbl}</span></div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── Rekap: ringkasan + data peserta & presensi (bisa diunduh) ── */}
        {activeTab === 'Rekap' && (
          <div className="mitra-tab-content mitra-rekap">
            <SertifikatKegiatanPanel workshopId={kegiatan.id} namaKegiatan={kegiatan.nama} />
            {/* Presensi: dibuka Humas; mitra melihat status, menampilkan QR dinamis, dan mencatat manual */}
            {presensiAktif && (
              <div className="mitra-info-card mitra-presensi-card">
                <div className="mitra-presensi-head">
                  <div>
                    <h3 className="mitra-info-card-title" style={{ marginBottom: 4 }}>Presensi peserta</h3>
                    <span className={absensiOpen ? 'badge badge-green' : 'badge badge-gray'}>
                      Absensi {absensiOpen ? 'dibuka' : kegiatan.statusPresensi === 'ditutup' ? 'ditutup' : 'belum dibuka'}
                    </span>
                    <p className="mitra-presensi-note" style={{ margin: '6px 0 0' }}>
                      {absensiOnline
                        ? 'Kegiatan online tanpa QR: absensi dibuka otomatis saat kegiatan dinyatakan selesai. Peserta mengisi form unggah bukti kehadiran per sesi dan langsung tercatat hadir; berkas bukti dapat dilihat di daftar peserta. Absensi tetap terbuka sampai ditutup.'
                        : absensiOpen
                          ? 'Tampilkan QR — kode berganti setiap 30 detik. Peserta memindai lalu lokasi GPS dicocokkan dengan gedung/ruangan; absensi ditutup otomatis pada jam selesai kegiatan.'
                          : 'Absensi dapat dibuka saat jadwal kegiatan berlangsung.'}
                      {!bolehKelolaAbsensi && ' Absensi kegiatan ini dibuka dan ditutup oleh mitra pengusul.'}
                    </p>
                  </div>
                  <div className="mitra-presensi-aksi">
                    {bolehKelolaAbsensi && (absensiOpen || bisaBukaAbsensi) && (
                      <button type="button" className={absensiOpen ? 'mitra-btn mitra-btn--secondary' : 'mitra-btn'} disabled={busy} onClick={toggleAbsensi}>
                        {absensiOpen ? 'Tutup Absensi' : 'Buka Absensi'}
                      </button>
                    )}
                    {!absensiOnline && absensiOpen && !kodeAktif && bolehKelolaAbsensi && (
                      <button type="button" className="mitra-btn" disabled={busy} onClick={buatKode}>
                        <QrCode size={15} /> Tampilkan QR Presensi
                      </button>
                    )}
                  </div>
                </div>
                {!absensiOnline && absensiOpen && kodeAktif && (
                  <div style={{ marginTop: 14 }}>
                    <QrPresensi qr={kodeAktif} workshopId={kegiatan.id} slug={kegiatan.slug} title={kegiatan.nama} online={kegiatan.mode === 'online'} onClose={() => setQr(null)} onRenew={buatKode} />
                  </div>
                )}
              </div>
            )}
            <div className="mitra-rekap-stats">
              {[
                { label: 'Total pendaftar', value: totalPendaftar, icon: Users, tone: 'biru' },
                { label: 'Peserta hadir', value: pesertaHadir, icon: UserCheck, tone: 'hijau' },
                { label: 'Belum / tidak hadir', value: Math.max(0, totalPendaftar - pesertaHadir), icon: UserX, tone: 'merah' },
                { label: 'Tingkat kehadiran', value: `${persenHadir}%`, icon: Percent, tone: 'ungu' },
              ].map(({ label, value, icon: Icon, tone }) => (
                <div key={label} className={`mitra-stat-box tone-${tone}`}>
                  <div className="mitra-stat-top">
                    <p className="mitra-stat-title">{label}</p>
                    <div className="mitra-stat-icon" style={{ background: '#EBF5EE', color: '#14532d' }}><Icon size={18} /></div>
                  </div>
                  <p className="mitra-stat-val">{value}</p>
                </div>
              ))}
            </div>

            <div className="mitra-rekap-bar">
              <label className="mitra-searchbox">
                <Search size={18} />
                <input type="search" placeholder="Cari nama peserta..." value={cari} onChange={e => setCari(e.target.value)} aria-label="Cari nama peserta" />
              </label>
              {hariList.length > 1 && (
                <Select value={hari} onChange={e => setHariPilih(e.target.value)} aria-label="Pilih hari kegiatan" searchable={false}>
                  {hariList.map((d, i) => <option key={d} value={d}>Hari {i + 1} · {formatHari(d)}</option>)}
                </Select>
              )}
              <button type="button" className="mitra-btn" onClick={unduhRekap} disabled={!peserta.length}>
                <Download size={15} /> Unduh Rekap Kehadiran (Excel)
              </button>
            </div>
            <p className="mitra-presensi-note">
              <b>{barisHari.filter(r => r.status === 'hadir-valid').length} dari {barisHari.length}</b> peserta hadir {hari ? `pada ${formatHari(hari)}` : ''}.
              {adaPending && <> <b>{barisHari.filter(r => r.status === 'menunggu-verifikasi').length} bukti kehadiran</b> menunggu verifikasi Anda.</>}
              {manualAktif && <> Peserta tidak bisa presensi sendiri (HP mati, sinyal, lokasi)? Gunakan <b>Catat Hadir</b> untuk mencatat kehadirannya secara manual.</>}
            </p>

            <div className="mitra-table-card">
              <table className="mitra-table">
                <thead>
                  <tr>
                    <th>Nama Peserta</th>
                    <th>NIM</th>
                    <th>Waktu Presensi</th>
                    <th>Cara Presensi</th>
                    <th>Status Kehadiran</th>
                    <th>Syarat Sertifikat</th>
                    {adaForm && <th>Formulir</th>}
                    {kolomAksi && <th>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {pageItems.length === 0 ? (
                    <tr><td colSpan={8} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">{peserta.length ? 'Peserta tidak ditemukan.' : 'Belum ada peserta terdaftar.'}</div></div></td></tr>
                  ) : pageItems.map(p => (
                    <tr key={p.id}>
                      <td><span className="mitra-activity-title">{p.nama}</span><div><LabelPendaftaran peserta={infoDaftar[p.id]} adaForm={adaForm} /></div></td>
                      <td style={{ fontVariantNumeric: 'tabular-nums' }}>{p.nim}</td>
                      <td style={{ color: p.waktu ? '#111827' : 'var(--mitra-muted)', fontSize: 13 }}>{p.waktu || '—'}</td>
                      <td style={{ fontSize: 13 }}>{p.metode ? METODE[p.metode] || p.metode : '—'}</td>
                      <td>
                        <span className={STATUS_BADGE[p.status]}>{STATUS_LABEL[p.status]}</span>
                        {p.buktiUrl && (
                          <div><BuktiPresensi url={p.buktiUrl} fileName={p.fileName} nama={p.nama} waktu={p.waktu || ''} label="Lihat foto" busy={busy}
                            onTerima={bisaVerifikasi(p) && p.status !== 'hadir-valid' ? () => verifikasi(p, 'hadir') : undefined}
                            onTolak={bisaVerifikasi(p) && p.status !== 'ditolak' ? () => verifikasi(p, 'ditolak') : undefined} /></div>
                        )}
                        {p.status === 'ditolak' && p.alasan && <small className="mitra-bukti-alasan">{p.alasan}</small>}
                        <PeringatanLokasi curiga={p.lokasiCuriga} percobaan={p.percobaanLokasiPalsu} terakhir={p.lokasiPalsuTerakhir} />
                      </td>
                      <td><SyaratKehadiran kehadiran={p.kehadiran} /></td>
                      {adaForm && <td>{infoDaftar[p.id] ? <TombolJawaban peserta={infoDaftar[p.id]} /> : <span style={{ color: 'var(--mitra-muted)', fontSize: 13 }}>—</span>}</td>}
                      {kolomAksi && (
                        <td>
                          {bisaVerifikasi(p) ? (
                            <span className="mitra-verif-actions">
                              {p.status !== 'hadir-valid' && <button type="button" className="mitra-btn mitra-btn--sm" disabled={busy} onClick={() => verifikasi(p, 'hadir')}><Check size={14} /> Terima</button>}
                              {p.status !== 'ditolak' && <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => verifikasi(p, 'ditolak')}><X size={14} /> Tolak</button>}
                            </span>
                          ) : manualAktif && p.status !== 'hadir-valid' ? (
                            <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => catatManual(p, 'hadir')}>
                              <UserCheck size={14} /> Catat Hadir
                            </button>
                          ) : manualAktif && p.status === 'hadir-valid' && p.metode === 'manual' && !kehadiranTerkunci(p) ? (
                            <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => catatManual(p, 'tidak-hadir')}>
                              Batalkan
                            </button>
                          ) : <span style={{ color: 'var(--mitra-muted)', fontSize: 13 }}>—</span>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {pager}
            </div>
          </div>
        )}

        {activeTab === 'Dokumentasi & LPJ' && (
          <div className="mitra-tab-content"><DokumentasiPanel workshopId={kegiatan.id} nama={kegiatan.nama} bolehUnggah={!['draft', 'diajukan', 'ditolak', 'dibatalkan'].includes(kegiatan.status)} /></div>
        )}
        {activeTab === 'Pengumuman' && (
          <div className="mitra-tab-content"><FeedbackPanel workshopId={kegiatan.slug || kegiatan.id} show="pengumuman" /></div>
        )}
        {activeTab === 'Ulasan' && (
          <div className="mitra-tab-content"><FeedbackPanel workshopId={kegiatan.slug || kegiatan.id} show="ulasan" /></div>
        )}
      </div>
      {showEdit && (
        <TambahKegiatanModal
          mitraMode
          editData={kegiatan}
          onClose={() => setShowEdit(false)}
          onSave={async payload => { await workshopsApi.update(kegiatan.id, payload); await reload(); toast('Berhasil! Detail kegiatan disimpan.'); }}
        />
      )}
    </div>
  );
}
