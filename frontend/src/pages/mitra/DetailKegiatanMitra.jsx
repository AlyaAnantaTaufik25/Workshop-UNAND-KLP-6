import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CalendarDays, Clock, MapPin, ArrowLeft, Users, UserCheck, Calendar, Download, Inbox } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import MeetingLinkCard from '../../components/MeetingLinkCard';
import FeedbackPanel from '../../components/FeedbackPanel';
import { usePagination } from '../../components/Pagination';
import { exportExcel } from '../../utils/excel';
import { attendanceApi } from '../../api';
import { dialog, toast } from '../../components/Dialog';
import Select from '../../components/Select';
import { bolehPresensiManual, mintaAlasanManual, hariIniWIB } from '../../utils/presensiManual';

const DAY_STATUS = { hadir: 'hadir-valid', pending: 'menunggu-verifikasi', ditolak: 'ditolak', 'tidak-hadir': 'tidak-hadir' };
const METODE = { 'qr-location': 'Kode QR', upload: 'Unggah bukti', manual: 'Dicatat panitia' };
const formatHari = iso => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
function daftarHari(k) {
  if (k?.tanggalList?.length) return k.tanggalList;
  const out = [];
  if (!k?.tanggalMulai) return out;
  const akhir = k.tanggalSelesai || k.tanggalMulai;
  for (let d = new Date(`${k.tanggalMulai}T00:00:00Z`); d.toISOString().slice(0, 10) <= akhir && out.length < 60; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

const TABS = ['Informasi', 'Peserta', 'Presensi', 'Rekap', 'Pengumuman & Ulasan'];

const statusConfig = {
  berlangsung: { label: 'Berlangsung', className: 'mitra-badge mitra-badge-berlangsung' },
  selesai:     { label: 'Selesai',     className: 'mitra-badge mitra-badge-selesai'     },
};

function StatusHadirBadge({ status }) {
  if (status === 'hadir-valid') return <span className="mitra-badge mitra-badge-hadir">● Hadir</span>;
  if (status === 'menunggu-verifikasi') return <span className="mitra-badge mitra-badge-diproses">● Menunggu verifikasi</span>;
  if (status === 'ditolak') return <span className="mitra-badge mitra-badge-belum-hadir">● Ditolak</span>;
  if (status === 'tidak-hadir') return <span className="mitra-badge mitra-badge-belum-hadir">● Tidak hadir</span>;
  return <span className="mitra-badge mitra-badge-belum-hadir">● Belum hadir</span>;
}

export default function DetailKegiatanMitra() {
  const { mitraKegiatan, mitraDetailData, reload } = usePortalData();
  const { id } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('Informasi');
  const [hariPilih, setHariPilih] = useState('');
  const [busy, setBusy] = useState(false);

  const kegiatan = mitraKegiatan.find(k => k.id === Number(id));
  const detail   = mitraDetailData[Number(id)] ?? {
    tema: '-', waktu: '-', periodePendaftaran: '-', statusSertifikat: '-',
    tentang: '-', manfaat: '-', targetPeserta: '-', narasumber: [],
    peserta: [], rekap: { totalPendaftar: kegiatan?.pendaftar || 0, pesertaHadir: 0 },
  };
  // Paginasi daftar peserta (tab Peserta & Presensi memakai halaman yang sama)
  const { pageItems: pesertaPage, pager: pesertaPager } = usePagination(detail.peserta, 15);

  if (!kegiatan) {
    return (
      <div style={{ textAlign: 'center', padding: '60px', color: 'var(--mitra-muted)' }}>
        <p>Kegiatan tidak ditemukan.</p>
        <button
          className="mitra-btn mitra-btn--secondary"
          style={{ marginTop: 16 }}
          onClick={() => navigate('/mitra/kegiatan-kerja-sama')}
        >
          Kembali
        </button>
      </div>
    );
  }
  // Presensi per hari kegiatan
  const hariList = daftarHari(kegiatan);
  const hari = hariList.includes(hariPilih) ? hariPilih : (hariList.filter(d => d <= hariIniWIB()).pop() || hariList[0]);
  const barisHari = (detail.peserta || [])
    .filter(p => ['terdaftar', 'selesai'].includes(p.registrationStatus))
    .map(p => {
      const att = (p.presensiHarian || []).find(a => a.tanggal === hari);
      return { id: p.id, nama: p.nama, waktu: att && att.status !== 'tidak-hadir' ? att.waktu : null, metode: att?.metode || null, status: att ? DAY_STATUS[att.status] : 'belum-hadir' };
    });
  const manualAktif = bolehPresensiManual(kegiatan, hari);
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


  const cfg = statusConfig[kegiatan.status] ?? statusConfig.selesai;

  return (
    <div className="mitra-stack">
      {/* Tombol Kembali */}
      <div>
        <button
          className="mitra-back-btn"
          onClick={() => navigate('/mitra/kegiatan-kerja-sama')}
        >
          <ArrowLeft size={16} /> Kembali ke daftar kegiatan
        </button>
      </div>

      {/* Kartu Utama Detail Kegiatan */}
      <div className="mitra-card">
        {/* Header Kegiatan */}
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
          <span className={`mitra-badge-status mitra-badge-status--${kegiatan.status}`}>
            <i></i> {cfg.label}
          </span>
        </div>

        {/* Tab Navigasi */}
        <div className="mitra-tabs">
          {TABS.map(tab => (
            <button
              key={tab}
              className={'mitra-tab-btn' + (activeTab === tab ? ' is-active' : '')}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tab: Pengumuman & Ulasan */}
        {activeTab === 'Pengumuman & Ulasan' && (
          <div className="mitra-tab-content"><FeedbackPanel workshopId={kegiatan.slug || kegiatan.id} /></div>
        )}

        {/* Tab: Informasi */}
        {activeTab === 'Informasi' && (
          <div className="mitra-detail-body">
            <div className="mitra-detail-main">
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
                {detail?.narasumber?.map((n, i) => (
                  <p key={i} className="mitra-detail-text mitra-link">{n}</p>
                ))}
              </div>
            </div>

            {/* Sidebar Ringkasan */}
            <div className="mitra-detail-sidebar">
              <MeetingLinkCard workshop={kegiatan} onSaved={reload} />
              <div className="mitra-info-card">
                <h3 className="mitra-info-card-title">Informasi kegiatan</h3>
                <div className="mitra-info-rows">
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Penyelenggara / Mitra</span>
                    <span className="mitra-info-value mitra-link">{kegiatan.penyelenggara}</span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Tema</span>
                    <span className="mitra-info-value">{detail?.tema || '-'}</span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Lokasi</span>
                    <span className="mitra-info-value">{kegiatan.lokasi}</span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Periode pendaftaran</span>
                    <span className="mitra-info-value">{detail?.periodePendaftaran || '-'}</span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Kuota</span>
                    <span className="mitra-info-value">
                      {kegiatan.pendaftar} / {kegiatan.kuota ?? 'Tanpa batas'}{' '}
                      <span style={{ color: 'var(--mitra-muted)', fontSize: '12px' }}>terisi</span>
                    </span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Status sertifikat</span>
                    <span className="mitra-info-value">{detail?.statusSertifikat || '-'}</span>
                  </div>
                  <div className="mitra-info-row">
                    <span className="mitra-info-label">Status Pelaksanaan</span>
                    <span className={`mitra-badge-status mitra-badge-status--${kegiatan.status}`}>
                      <i></i> {cfg.label}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab: Peserta */}
        {activeTab === 'Peserta' && (
          <div className="mitra-tab-content">
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '14px' }}>
              <button
                type="button"
                className="mitra-btn mitra-btn--secondary"
                onClick={() => exportExcel({
                  fileName: `Daftar_Peserta_${kegiatan.nama}`,
                  title: 'Daftar Peserta Kegiatan',
                  subtitle: `${kegiatan.penyelenggara || 'Mitra'} · Sistem Informasi Workshop UNAND`,
                  info: [['Kegiatan', kegiatan.nama], ['Tanggal', kegiatan.tanggal || '-'], ['Jumlah peserta', `${(detail?.peserta ?? []).length} orang`]],
                  sheets: [{
                    name: 'Peserta', numbered: true,
                    columns: [
                      { header: 'Nama Peserta', key: 'nama' },
                      { header: 'Jenis Peserta', key: 'jenis', value: p => p.jenis || 'Mahasiswa' },
                      { header: 'Status Pendaftaran', key: 'statusPendaftaran', value: p => p.statusPendaftaran || 'Terdaftar' },
                    ],
                    rows: detail?.peserta ?? [],
                  }],
                })}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12.5px' }}
              >
                <Download size={14} />
                Unduh Data Peserta (CSV)
              </button>
            </div>
            <div className="mitra-table-card">
              <table className="mitra-table">
                <thead>
                  <tr>
                    <th>Nama Peserta</th>
                    <th>Jenis Peserta</th>
                    <th>Kegiatan</th>
                    <th>Status Pendaftaran</th>
                  </tr>
                </thead>
                <tbody>
                  {(detail?.peserta ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={4} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada data peserta.</div></div></td>
                    </tr>
                  ) : (
                    pesertaPage.map(p => (
                      <tr key={p.id}>
                        <td><span className="mitra-activity-title">{p.nama}</span></td>
                        <td>{p.jenis || 'Mahasiswa'}</td>
                        <td>{p.kegiatan || kegiatan.nama}</td>
                        <td>
                          <span className="mitra-badge-status mitra-badge-status--berlangsung">
                            <i></i> {p.statusPendaftaran || 'Terdaftar'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            {pesertaPager}
            </div>
          </div>
        )}

        {/* Tab: Presensi (per hari) + presensi manual oleh panitia */}
        {activeTab === 'Presensi' && (
          <div className="mitra-tab-content">
            <div className="mitra-presensi-bar">
              {hariList.length > 1 ? (
                <Select value={hari} onChange={e => setHariPilih(e.target.value)} aria-label="Pilih hari kegiatan">
                  {hariList.map((d, i) => <option key={d} value={d}>Hari {i + 1} · {formatHari(d)}</option>)}
                </Select>
              ) : <strong>{hari ? formatHari(hari) : '-'}</strong>}
              <span className="mitra-presensi-sum">{barisHari.filter(r => r.status === 'hadir-valid').length} dari {barisHari.length} peserta hadir</span>
            </div>
            {manualAktif && (
              <p className="mitra-presensi-note">Peserta tidak bisa presensi sendiri (HP mati, sinyal, lokasi)? Gunakan <b>Catat Hadir</b> untuk mencatat kehadirannya secara manual beserta alasannya.</p>
            )}
            <div className="mitra-table-card">
              <table className="mitra-table">
                <thead>
                  <tr>
                    <th>Nama Peserta</th>
                    <th>Waktu Presensi</th>
                    <th>Cara Presensi</th>
                    <th>Status Kehadiran</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {barisHari.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada data presensi.</div></div></td>
                    </tr>
                  ) : (
                    barisHari.map(p => (
                      <tr key={p.id}>
                        <td><span className="mitra-activity-title">{p.nama}</span></td>
                        <td style={{ color: p.waktu ? '#111827' : 'var(--mitra-muted)', fontSize: '13px' }}>{p.waktu || '—'}</td>
                        <td style={{ fontSize: '13px' }}>{p.metode ? METODE[p.metode] || p.metode : '—'}</td>
                        <td><StatusHadirBadge status={p.status} /></td>
                        <td>
                          {manualAktif && p.status !== 'hadir-valid' && p.status !== 'menunggu-verifikasi' ? (
                            <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => catatManual(p, 'hadir')}>
                              <UserCheck size={14} /> Catat Hadir
                            </button>
                          ) : manualAktif && p.status === 'hadir-valid' && p.metode === 'manual' ? (
                            <button type="button" className="mitra-btn mitra-btn--secondary mitra-btn--sm" disabled={busy} onClick={() => catatManual(p, 'tidak-hadir')}>
                              Batalkan
                            </button>
                          ) : <span style={{ color: 'var(--mitra-muted)', fontSize: 13 }}>—</span>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab: Rekap */}
        {activeTab === 'Rekap' && (
          <div className="mitra-tab-content">
            <div className="mitra-stats-grid">
              <div className="mitra-stat-box">
                <div className="mitra-stat-top">
                  <p className="mitra-stat-title">Total Kegiatan</p>
                  <div className="mitra-stat-icon" style={{ background: '#EBF5EE', color: '#14532d' }}>
                    <Calendar size={18} />
                  </div>
                </div>
                <p className="mitra-stat-val">1</p>
              </div>

              <div className="mitra-stat-box">
                <div className="mitra-stat-top">
                  <p className="mitra-stat-title">Total Pendaftar</p>
                  <div className="mitra-stat-icon" style={{ background: '#EBF5EE', color: '#14532d' }}>
                    <Users size={18} />
                  </div>
                </div>
                <p className="mitra-stat-val">{detail?.rekap?.totalPendaftar ?? kegiatan.pendaftar}</p>
              </div>

              <div className="mitra-stat-box">
                <div className="mitra-stat-top">
                  <p className="mitra-stat-title">Peserta Hadir</p>
                  <div className="mitra-stat-icon" style={{ background: '#DCFCE7', color: '#15803d' }}>
                    <UserCheck size={18} />
                  </div>
                </div>
                <p className="mitra-stat-val" style={{ color: '#15803d' }}>{detail?.rekap?.pesertaHadir ?? 0}</p>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
}
