import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, ArrowLeft, Users, UserCheck, UserX, Percent, Download, Inbox, Search, Check, X, FileImage, QrCode } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import MeetingLinkCard from '../../components/MeetingLinkCard';
import FeedbackPanel from '../../components/FeedbackPanel';
import { usePagination } from '../../components/Pagination';
import { exportExcel } from '../../utils/excel';
import { attendanceApi, workshopsApi } from '../../api';
import PersetujuanMitra from '../../components/PersetujuanMitra';
import QrPresensi from '../../components/QrPresensi';
import TambahKegiatanModal from '../humas/components/TambahKegiatanModal';
import { dialog, toast } from '../../components/Dialog';
import Select from '../../components/Select';
import { bolehPresensiManual, mintaAlasanManual, hariIniWIB, urutanPresensi } from '../../utils/presensiManual';
import { STATUS_PELAKSANAAN } from './statusPelaksanaan';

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

const TABS = ['Informasi', 'Rekap', 'Pengumuman', 'Ulasan'];

export default function DetailKegiatanMitra() {
  const { mitraKegiatan, mitraDetailData, reload, currentMitra } = usePortalData();
  const { id } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('Informasi');
  const [hariPilih, setHariPilih] = useState('');
  const [cari, setCari] = useState('');
  const [busy, setBusy] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [qr, setQr] = useState(null);

  const kegiatan = mitraKegiatan.find(k => k.id === Number(id));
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
    return { id: p.id, nama: p.nama, jenis: p.jenis || '-', waktu: att && att.status !== 'tidak-hadir' ? att.waktu : null, metode: att?.metode || null, status, attendanceId: att?.id || null, buktiUrl: att?.fileUrl || null, alasan: att?.alasanTolak || '' };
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
  // Persetujuan draf kegiatan oleh instansi mitra ini
  const setujui = async () => {
    const ok = await dialog.confirm({
      title: 'Setujui draf kegiatan?',
      message: kegiatan.mitraList?.length > 1
        ? 'Setelah seluruh mitra menyetujui, kegiatan diajukan ke Humas untuk dipublikasikan. Perubahan setelah ini mengulang persetujuan.'
        : 'Kegiatan akan diajukan ke Humas untuk disetujui dan dipublikasikan.',
      confirmText: 'Setujui & Ajukan',
    });
    if (ok) await jalankan(() => workshopsApi.setujuiMitra(kegiatan.id), 'Persetujuan instansi Anda tersimpan.');
  };
  // Presensi dikelola mitra: buka/tutup absensi & kode presensi
  const presensiAktif = ['publik', 'berlangsung', 'selesai'].includes(kegiatan.status);
  const absensiOpen = kegiatan.statusPresensi === 'dibuka';
  const toggleAbsensi = () => jalankan(
    () => workshopsApi.setStatus(kegiatan.id, { statusPresensi: absensiOpen ? 'ditutup' : 'dibuka' }),
    absensiOpen ? 'Absensi ditutup.' : 'Absensi dibuka.',
  );
  const buatKode = () => jalankan(async () => { setQr(await attendanceApi.generateQr(kegiatan.id, kegiatan.mode === 'online' ? 120 : 30)); });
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
    subtitle: `${kegiatan.penyelenggara || 'Mitra'} · Sistem Informasi Workshop UNAND`,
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
        { header: 'Jenis Peserta', key: 'jenis', value: p => p.jenis || '-' },
        { header: 'Status Pendaftaran', key: 'statusPendaftaran', value: p => p.statusPendaftaran || 'Terdaftar' },
        ...hariList.map((d, i) => ({
          header: hariList.length > 1 ? `Hari ${i + 1} (${formatHariPendek(d)})` : 'Status Kehadiran',
          key: `hari_${d}`,
          value: p => {
            const { att, status } = statusHari(p, d);
            return STATUS_LABEL[status] + (att?.waktu && status === 'hadir-valid' ? ` · ${att.waktu}` : '');
          },
        })),
      ],
      rows: peserta,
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
          <span className={statusCls}>{statusLbl}</span>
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
            {/* Kontrol presensi: dikelola mitra penyelenggara (Humas hanya memantau) */}
            {presensiAktif && (
              <div className="mitra-info-card" style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
                  <div>
                    <h3 className="mitra-info-card-title" style={{ marginBottom: 4 }}>Presensi peserta</h3>
                    <span className={absensiOpen ? 'badge badge-green' : 'badge badge-gray'}>
                      Absensi {absensiOpen ? 'dibuka' : kegiatan.statusPresensi === 'ditutup' ? 'ditutup' : 'belum dibuka'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" className={`mitra-btn${absensiOpen ? ' mitra-btn--secondary' : ''}`} disabled={busy} onClick={toggleAbsensi}>
                      {absensiOpen ? 'Tutup Absensi' : 'Buka Absensi'}
                    </button>
                    {absensiOpen && (
                      <button type="button" className="mitra-btn mitra-btn--secondary" disabled={busy} onClick={buatKode}>
                        <QrCode size={15} /> Buat Kode Presensi
                      </button>
                    )}
                  </div>
                </div>
                {qr && (
                  <div style={{ marginTop: 14 }}>
                    <QrPresensi qr={qr} slug={kegiatan.slug} title={kegiatan.nama} online={kegiatan.mode === 'online'} onClose={() => setQr(null)} onRenew={buatKode} />
                  </div>
                )}
              </div>
            )}
            <div className="mitra-rekap-stats">
              {[
                { label: 'Total pendaftar', value: totalPendaftar, icon: Users },
                { label: 'Peserta hadir', value: pesertaHadir, icon: UserCheck },
                { label: 'Belum / tidak hadir', value: Math.max(0, totalPendaftar - pesertaHadir), icon: UserX },
                { label: 'Tingkat kehadiran', value: `${persenHadir}%`, icon: Percent },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="mitra-stat-box">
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
                <Download size={15} /> Unduh Rekap (Excel)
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
                    <th>Jenis Peserta</th>
                    <th>Waktu Presensi</th>
                    <th>Cara Presensi</th>
                    <th>Status Kehadiran</th>
                    {kolomAksi && <th>Aksi</th>}
                  </tr>
                </thead>
                <tbody>
                  {pageItems.length === 0 ? (
                    <tr><td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">{peserta.length ? 'Peserta tidak ditemukan.' : 'Belum ada peserta terdaftar.'}</div></div></td></tr>
                  ) : pageItems.map(p => (
                    <tr key={p.id}>
                      <td><span className="mitra-activity-title">{p.nama}</span></td>
                      <td>{p.jenis}</td>
                      <td style={{ color: p.waktu ? '#111827' : 'var(--mitra-muted)', fontSize: 13 }}>{p.waktu || '—'}</td>
                      <td style={{ fontSize: 13 }}>{p.metode ? METODE[p.metode] || p.metode : '—'}</td>
                      <td>
                        <span className={STATUS_BADGE[p.status]}>{STATUS_LABEL[p.status]}</span>
                        {p.buktiUrl && <a className="mitra-bukti-link" href={p.buktiUrl} target="_blank" rel="noreferrer"><FileImage size={13} />Lihat bukti</a>}
                        {p.status === 'ditolak' && p.alasan && <small className="mitra-bukti-alasan">{p.alasan}</small>}
                      </td>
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
          onSave={async payload => { await workshopsApi.update(kegiatan.id, payload); await reload(); toast('Detail kegiatan disimpan. Persetujuan mitra diulang.'); }}
        />
      )}
    </div>
  );
}
