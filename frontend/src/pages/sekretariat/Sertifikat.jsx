
import { useNavigate } from 'react-router-dom';
import { Search, Inbox, FileBadge, Eye } from 'lucide-react';
import { Chip, SelNama } from '../../components/SelTabel';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import PageHeader from '../../components/PageHeader';
import useUrlState from '../../hooks/useUrlState';
import { sertStatusLabel as ttdLabel, sertStatusClass as ttdClass } from './utils/sertifikatStatus';

export default function Sertifikat() {
  const { sertifikatData } = usePortalData();
  const navigate = useNavigate();
  const [search, setSearch]                 = useUrlState('q');
  const [filterJenis, setFilterJenis]       = useUrlState('jenis');
  const [filterStatus, setFilterStatus]     = useUrlState('status');

  const filteredSert = sertifikatData.filter(s => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q || s.namaKegiatan.toLowerCase().includes(q) || String(s.mitra || '').toLowerCase().includes(q);
    const matchJenis  = filterJenis  ? s.jenis === filterJenis : true;
    const matchStatus = filterStatus ? s.statusTandaTangan === filterStatus : true;
    return matchSearch && matchJenis && matchStatus;
  });
  // Paginasi tabel
  const { pageItems: pg_filteredSert, pager: pager_filteredSert } = usePagination(filteredSert, 10);

  return (
    <div>
      <PageHeader
        title="Sertifikat"
        description="Periksa nomor & template, teruskan ke Rektor, lalu kirim sertifikat ke peserta."
      />

      {/* ── Filter Bar ── */}
      <div className="filter-bar">
        <div className="search-wrap">
          <Search size={15} className="search-icon" />
          <input
            className="search-input"
            placeholder="Cari nama kegiatan atau mitra..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <Select className="filter-select" value={filterJenis} onChange={e => setFilterJenis(e.target.value)}>
          <option value="">Semua jenis</option>
          {[...new Set(sertifikatData.map(s => s.jenis).filter(Boolean))].sort().map(j => <option key={j} value={j}>{j}</option>)}
        </Select>
        <Select className="filter-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Semua status</option>
          {Object.entries(ttdLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>

      {/* ── Tabel Pengajuan Sertifikat Utama ── */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Sumber</th>
              <th style={{ textAlign: 'center' }}>Sertifikat</th>
              <th>Status Tanda Tangan</th>
              <th>Tanggal Pengajuan</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filteredSert.length === 0 && (
              <tr>
                <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada data yang ditemukan.</div></div></td>
              </tr>
            )}
            {pg_filteredSert.map(s => (
              <tr key={s.id}>
                <td>
                  <SelNama nama={s.namaKegiatan} ikon={FileBadge} sub={[s.jenis, s.mitra].filter(Boolean).join(' · ')}
                    onClick={() => navigate(`/sekretariat/sertifikat/${s.id}`)} />
                </td>
                <td><Chip tone={s.sumber === 'UNAND' ? 'hijau' : 'biru'}>{s.sumber}</Chip></td>
                <td style={{ textAlign: 'center' }}>
                  <span className="tr-angka">{s.jumlahSertifikat}<small>lembar</small></span>
                </td>
                <td>
                  <span className={ttdClass[s.statusTandaTangan]}>
                    {ttdLabel[s.statusTandaTangan]}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{s.tanggalPengajuan}</td>
                <td>
                  <button type="button" className="table-action-link" onClick={() => navigate(`/sekretariat/sertifikat/${s.id}`)}>
                    <Eye size={14} /> Detail
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
          {pager_filteredSert}
      </div>
    </div>
  );
}
