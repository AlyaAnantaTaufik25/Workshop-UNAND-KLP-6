import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MapPin, Clock, Users, Check, Download, UserX, Percent, Search, Inbox } from 'lucide-react';
import BackButton from '../../components/BackButton';
import SertifikatKegiatanPanel from '../../components/SertifikatKegiatanPanel';
import { downloadRekapKegiatan } from './utils/exportHelper';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';

const statusLabel = {
  'menunggu-rektor': 'Menunggu Rektor',
  'menunggu-mitra':  'Menunggu Mitra',
  'diterbitkan':     'Diterbitkan',
};
const statusClass = {
  'menunggu-rektor': 'badge badge-orange',
  'menunggu-mitra':  'badge badge-amber',
  'diterbitkan':     'badge badge-green',
};

const tabs = ['Informasi', 'Rekap'];

const LABEL_HADIR = { 'hadir-valid': 'Hadir', 'menunggu-verifikasi': 'Menunggu verifikasi', ditolak: 'Ditolak', 'tidak-hadir': 'Tidak hadir', 'belum-hadir': 'Belum hadir' };
function usePesertaKegiatan(w) {
  const { presensiData } = usePortalData();
  return presensiData
    .filter(p => p.kegiatanId === w.id)
    .map(p => ({ id: p.id, nama: p.namaPeserta, nim: p.nim, prodi: p.prodi, kegiatan: w.nama, statusPendaftaran: 'Terdaftar', waktu: p.waktuPresensi, status: LABEL_HADIR[p.statusKehadiran] || 'Belum hadir', statusKehadiran: LABEL_HADIR[p.statusKehadiran] || 'Belum hadir' }));
}

// ── Tab: Informasi ───────────────────────────────────────────
function TabInformasi({ w }) {
  return (
    <div className="dk-two-col">
      {/* LEFT */}
      <div className="dk-left">
        {/* Banner image */}
        <div className="dk-img-wrap">
          <img
            src={w.imageUrl}
            alt={w.nama}
            className="dk-img"
            onError={e => { e.target.style.display = 'none'; }}
          />
        </div>

        <div className="dk-content-section">
          <h4 className="dk-content-heading">Tentang kegiatan</h4>
          <p className="dk-content-text">{w.tentang}</p>
        </div>

        <div className="dk-content-section">
          <h4 className="dk-content-heading">Manfaat / benefit</h4>
          <p className="dk-content-text">{w.manfaat}</p>
        </div>

        <div className="dk-content-section">
          <h4 className="dk-content-heading">Target peserta</h4>
          <p className="dk-content-text">{w.targetPeserta}</p>
        </div>

        <div className="dk-content-section">
          <h4 className="dk-content-heading">Narasumber</h4>
          {w.narasumber?.map((n, i) => (
            <p key={i} className={n.link ? 'dk-narasumber-link' : 'dk-content-text'}>
              {n.nama}
            </p>
          ))}
        </div>
      </div>

      {/* RIGHT: Info panel */}
      <div className="dk-right">
        <div className="dk-info-panel">
          <p className="dk-info-panel-title">Informasi kegiatan</p>

          <div className="dk-info-row">
            <span className="dk-info-label">Penyelenggara / Mitra</span>
            <span className="dk-info-value">{w.penyelenggara}</span>
          </div>
          <div className="dk-info-row">
            <span className="dk-info-label">Tema</span>
            <span className="dk-info-value">{w.tema}</span>
          </div>
          <div className="dk-info-row">
            <span className="dk-info-label">Lokasi</span>
            <span className="dk-info-value">{w.lokasi}</span>
          </div>
          <div className="dk-info-row">
            <span className="dk-info-label">Periode pendaftaran</span>
            <span className="dk-info-value">{w.periodePendaftaran}</span>
          </div>
          <div className="dk-info-row">
            <span className="dk-info-label">Kuota</span>
            <span className="dk-info-value">
              <span style={{ color: 'var(--green-700)', fontWeight: 700 }}>{w.pendaftar}</span>
              {' / '}{w.kuota} terisi
            </span>
          </div>
          <div className="dk-info-row">
            <span className="dk-info-label">Status sertifikat</span>
            <span className={statusClass[w.statusSertifikat]}>
              {statusLabel[w.statusSertifikat]}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Tab: Rekap (ringkasan kehadiran + data peserta, bisa diunduh) ──
const BADGE_HADIR = { Hadir: 'badge badge-green', 'Menunggu verifikasi': 'badge badge-amber', Ditolak: 'badge badge-orange', 'Tidak hadir': 'badge badge-orange' };
function TabRekap({ w }) {
  const peserta = usePesertaKegiatan(w);
  const [cari, setCari] = useState('');
  const hadir = peserta.filter(p => p.status === 'Hadir').length;
  const total = peserta.length;
  const tampil = peserta.filter(p => p.nama.toLowerCase().includes(cari.trim().toLowerCase()));
  const { pageItems, pager } = usePagination(tampil, 15);
  const cards = [
    { label: 'Total pendaftar', value: total, icon: Users, tone: 'biru' },
    { label: 'Peserta hadir', value: hadir, icon: Check, tone: 'hijau' },
    { label: 'Belum / tidak hadir', value: total - hadir, icon: UserX, tone: 'merah' },
    { label: 'Tingkat kehadiran', value: `${total ? Math.round((hadir / total) * 100) : 0}%`, icon: Percent, tone: 'ungu' },
  ];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <div className="rekap-cards-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        {cards.map(c => {
          const IconComponent = c.icon;
          return (
            <div className={`rekap-stat-card tone-${c.tone || 'hijau'}`} key={c.label}>
              <div className="rekap-stat-top">
                <div className="rekap-stat-icon-box"><IconComponent size={18} /></div>
                <span className="rekap-stat-label">{c.label}</span>
              </div>
              <div className="rekap-stat-value">{c.value}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="search-wrap" style={{ flex: '1 1 240px', maxWidth: 380, width: 'auto' }}>
          <Search size={15} className="search-icon" />
          <input className="search-input" placeholder="Cari nama peserta..." value={cari} onChange={e => setCari(e.target.value)} aria-label="Cari nama peserta" />
        </div>
        <button
          type="button"
          onClick={() => downloadRekapKegiatan(w, peserta)}
          className="btn-primary"
          disabled={!total}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 16px', fontSize: 13, width: 'auto', flex: '0 0 auto', marginLeft: 'auto' }}
        >
          <Download size={14} />
          Unduh Rekap Peserta (Excel)
        </button>
      </div>

      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>NAMA PESERTA</th>
              <th>JENIS PESERTA</th>
              <th>WAKTU PRESENSI</th>
              <th>STATUS KEHADIRAN</th>
            </tr>
          </thead>
          <tbody>
            {pageItems.length === 0 && (
              <tr><td colSpan={4} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">{total ? 'Peserta tidak ditemukan.' : 'Belum ada peserta terdaftar.'}</div></div></td></tr>
            )}
            {pageItems.map(p => (
              <tr key={p.id}>
                <td><span className="table-name-bold">{p.nama}</span></td>
                <td>{p.jenis || '—'}</td>
                <td style={{ color: p.waktu ? 'var(--gray-700)' : 'var(--gray-400)' }}>{p.waktu ?? '—'}</td>
                <td><span className={BADGE_HADIR[p.status] || 'badge badge-gray'}>{p.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {pager}
      </div>
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────
export default function DetailKegiatanKegiatan() {
  const { workshops } = usePortalData();
  const { id }      = useParams();
  const navigate    = useNavigate();
  const [activeTab, setActiveTab] = useState('Informasi');

  const w = workshops.find(w => String(w.id) === id);

  if (!w) {
    return (
      <div style={{ textAlign: 'center', padding: '48px', color: 'var(--gray-500, #6b7280)' }}>
        <p>Kegiatan tidak ditemukan.</p>
        <button className="dk-back-link" style={{ marginTop: '16px' }}
          onClick={() => navigate('/sekretariat/kegiatan')}>
          ← Kembali ke daftar kegiatan
        </button>
      </div>
    );
  }

  return (
    <div>
      {/* Back button */}
      <BackButton to="/sekretariat/kegiatan" label="Kembali ke Daftar Kegiatan" />

      {/* Main card */}
      <div className="dk-card">
        {/* Card header */}
        <div className="dk-card-header">
          <p className="dk-jenis-label">{w.jenis.toUpperCase()}</p>
          <h2 className="dk-title">{w.nama}</h2>
          <div className="dk-subtitle-row">
            <span className="dk-subtitle-item">
              <Clock size={13} /> {w.tanggal} · {w.waktu}
            </span>
            <span className="dk-subtitle-dot">·</span>
            <span className="dk-subtitle-item">
              <MapPin size={13} /> {w.lokasi}
            </span>
          </div>
        </div>

        {/* Tabs */}
        <div className="dk-tabs">
          {tabs.map(tab => (
            <button
              key={tab}
              className={`dk-tab${activeTab === tab ? ' dk-tab-active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="dk-tab-content">
          {activeTab === 'Informasi' && <TabInformasi w={w} />}
          {activeTab === 'Rekap'     && (
            <>
              <SertifikatKegiatanPanel workshopId={w.id} namaKegiatan={w.nama} />
              <TabRekap w={w} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
