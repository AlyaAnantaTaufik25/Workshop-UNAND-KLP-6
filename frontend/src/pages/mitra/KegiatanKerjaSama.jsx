import TrendYearly from '../../components/TrendYearly';

import { Link, useNavigate } from 'react-router-dom';
import { Search, SearchX, CalendarDays, Clock, CheckCircle2 } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import { FileSignature } from 'lucide-react';
import useUrlState from '../../hooks/useUrlState';
import RoleHero, { HeroBars } from '../../components/RoleHero';
import CountUp from '../../components/CountUp';

export default function KegiatanKerjaSama() {
  const { mitraKegiatan, mitraTandaTangan, currentMitra } = usePortalData();
  const inisialInstansi = (currentMitra?.instansi || currentMitra?.nama || 'M').split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  // Tugas yang menunggu tindakan Mitra
  const menungguTte = mitraTandaTangan.filter(t => t.statusTandaTangan === 'menunggu-ttd');
  const navigate = useNavigate();
  const [search, setSearch]             = useUrlState('q');
  const [filterJenis, setFilterJenis]   = useUrlState('jenis');
  const [filterStatus, setFilterStatus] = useUrlState('status');

  // Ringkasan Statistik
  const totalKegiatan    = mitraKegiatan.length;
  const countBerlangsung = mitraKegiatan.filter(k => k.status === 'berlangsung').length;
  const countSelesai     = mitraKegiatan.filter(k => k.status === 'selesai').length;

  const filtered = mitraKegiatan.filter(k => {
    const q = search.toLowerCase();
    const matchSearch =
      k.nama.toLowerCase().includes(q) ||
      k.penyelenggara.toLowerCase().includes(q) ||
      k.lokasi.toLowerCase().includes(q);
    const matchJenis  = filterJenis  ? k.jenis === filterJenis   : true;
    const matchStatus = filterStatus ? k.status === filterStatus  : true;
    return matchSearch && matchJenis && matchStatus;
  });
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const jenisOptions = [...new Set(mitraKegiatan.map(k => k.jenis))];

  return (
    <div className="mitra-stack">
      {/* ── PAGE TITLE / HEADER ── */}
      <RoleHero
        theme="humas"
        slides={[
          { key: 'partisipasi', label: 'Partisipasi peserta', title: 'Peserta kegiatan kerja sama',
            content: (
              <div className="rh-split">
                <div className="rh-kpis">
                  <div><span>Total pendaftar</span><strong>{mitraKegiatan.reduce((n, k) => n + (k.pendaftar || 0), 0).toLocaleString('id-ID')}</strong></div>
                  <div><span>Hadir</span><strong>{mitraKegiatan.reduce((n, k) => n + (k.hadir || 0), 0).toLocaleString('id-ID')}</strong></div>
                </div>
                <HeroBars items={[...mitraKegiatan].sort((a, b) => (b.pendaftar || 0) - (a.pendaftar || 0)).slice(0, 4).map(k => ({ label: k.nama, value: k.pendaftar || 0, to: `/mitra/kegiatan-kerja-sama/${k.id}` }))} />
              </div>
            ) },
          { key: 'tahunan', label: 'Tahunan', title: 'Perbandingan antar tahun & semester', content: <TrendYearly /> },
          { key: 'status', label: 'Status kegiatan', title: 'Kegiatan per status',
            content: <HeroBars items={[
              { label: 'Akan datang', value: mitraKegiatan.filter(k => k.status === 'publik').length },
              { label: 'Berlangsung', value: countBerlangsung },
              { label: 'Selesai', value: countSelesai },
            ]} /> },
        ]}
        badge={<span className="rh-monogram" aria-hidden="true">{inisialInstansi}</span>}
        eyebrow="Mitra Kerja Sama UNAND"
        title={currentMitra.instansi || currentMitra.nama || 'Instansi Mitra'}
        subtitle="Kegiatan kolaborasi instansi Anda bersama Universitas Andalas, peserta, dan tanda tangan sertifikat."
        aside={
          <Link to="/mitra/tanda-tangan" className="rh-panel">
            <span className="rh-panel-label">Menunggu tanda tangan Anda</span>
            <span className="rh-panel-big"><CountUp value={menungguTte.length} /></span>
            <span className="rh-panel-meta">{menungguTte.length ? 'batch sertifikat siap ditandatangani' : 'tidak ada yang tertunda'}</span>
            <span className="rh-panel-cta"><FileSignature size={14} />Buka tanda tangan</span>
          </Link>
        }
      />

      {/* ── RINGKASAN STATISTIK (CARDS) ── */}

      <div className="mitra-stats-grid">
        <div
          className="mitra-stat-box"
          onClick={() => setFilterStatus('')}
          style={{
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            outline: filterStatus === '' ? '2px solid #14532d' : 'none',
          }}
          title="Klik untuk tampilkan semua kegiatan"
        >
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Total Kegiatan</p>
            <div className="mitra-stat-icon" style={{ background: '#EBF5EE', color: '#14532d' }}>
              <CalendarDays size={18} />
            </div>
          </div>
          <p className="mitra-stat-val">{totalKegiatan}</p>
        </div>

        <div
          className="mitra-stat-box"
          onClick={() => setFilterStatus(filterStatus === 'berlangsung' ? '' : 'berlangsung')}
          style={{
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            outline: filterStatus === 'berlangsung' ? '2px solid #B45309' : 'none',
          }}
          title="Klik untuk filter kegiatan berlangsung"
        >
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Berlangsung</p>
            <div className="mitra-stat-icon" style={{ background: '#FEF3C7', color: '#B45309' }}>
              <Clock size={18} />
            </div>
          </div>
          <p className="mitra-stat-val" style={{ color: '#b45309' }}>{countBerlangsung}</p>
        </div>

        <div
          className="mitra-stat-box"
          onClick={() => setFilterStatus(filterStatus === 'selesai' ? '' : 'selesai')}
          style={{
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            outline: filterStatus === 'selesai' ? '2px solid #15803d' : 'none',
          }}
          title="Klik untuk filter kegiatan selesai"
        >
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Selesai</p>
            <div className="mitra-stat-icon" style={{ background: '#DCFCE7', color: '#15803d' }}>
              <CheckCircle2 size={18} />
            </div>
          </div>
          <p className="mitra-stat-val" style={{ color: '#15803d' }}>{countSelesai}</p>
        </div>
      </div>

      {/* ── FILTER BAR ── */}
      <div className="mitra-filterbar">
        <label className="mitra-searchbox">
          <Search size={18} />
          <input
            type="search"
            placeholder="Cari nama kegiatan atau mitra..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <Select
          value={filterJenis}
          onChange={e => setFilterJenis(e.target.value)}
        >
          <option value="">Semua jenis</option>
          {jenisOptions.map(j => (
            <option key={j} value={j}>{j}</option>
          ))}
        </Select>
        <Select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
        >
          <option value="">Semua status</option>
          <option value="berlangsung">Berlangsung</option>
          <option value="selesai">Selesai</option>
        </Select>
      </div>

      {/* ── DATA TABLE ── */}
      <div className="mitra-table-card">
        <table className="mitra-table">
          <thead>
            <tr>
              <th>Nama Kegiatan</th>
              <th>Jenis</th>
              <th>Tanggal</th>
              <th>Penyelenggara / Mitra</th>
              <th>Lokasi</th>
              <th style={{ textAlign: 'center' }}>Pendaftar</th>
              <th style={{ textAlign: 'center' }}>Kuota</th>
              <th>Status</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <div className="mitra-empty">
                    <SearchX size={36} />
                    <p>Tidak ada kegiatan kerja sama yang cocok.</p>
                  </div>
                </td>
              </tr>
            ) : (
              pg_filtered.map(k => (
                <tr key={k.id}>
                  <td>
                    <span
                      className="mitra-activity-title"
                      onClick={() => navigate(`/mitra/kegiatan-kerja-sama/${k.id}`)}
                    >
                      {k.nama}
                    </span>
                  </td>
                  <td>
                    <div>
                      <span>{k.jenis}</span>
                      <div>
                        <span className={`mitra-mode-badge mitra-mode-badge--${k.mode || 'offline'}`}>
                          <i></i> {k.mode === 'online' ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{k.tanggal}</td>
                  <td>{k.penyelenggara}</td>
                  <td style={{ minWidth: 150 }}>{k.lokasi}</td>
                  <td style={{ textAlign: 'center', fontWeight: k.pendaftar > 0 ? 600 : 400 }}>
                    {k.pendaftar}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    {k.kuota === null ? (
                      <span style={{ color: '#66736c', fontSize: '12px', whiteSpace: 'nowrap' }}>Tanpa batas</span>
                    ) : (
                      k.kuota
                    )}
                  </td>
                  <td>
                    <span className={`mitra-badge-status mitra-badge-status--${k.status}`}>
                      <i></i> {k.status === 'berlangsung' ? 'Berlangsung' : 'Selesai'}
                    </span>
                  </td>
                  <td>
                    <button
                      className="mitra-action-link"
                      onClick={() => navigate(`/mitra/kegiatan-kerja-sama/${k.id}`)}
                    >
                      Lihat Detail
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
          {pager_filtered}
      </div>
    </div>
  );
}
