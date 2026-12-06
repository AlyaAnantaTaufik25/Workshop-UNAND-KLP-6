
import { useNavigate } from 'react-router-dom';
import { Search, Inbox, List, CalendarDays } from 'lucide-react';
import KalenderKegiatan from '../../components/KalenderKegiatan';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';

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

export default function Kegiatan() {
  const { workshops } = usePortalData();
  const navigate = useNavigate();
  const [search,     setSearch]     = useUrlState('q');
  const [tampilan,   setTampilan]   = useUrlState('tampilan');
  const [filterJenis, setFilterJenis] = useUrlState('jenis');
  const [filterMode,  setFilterMode]  = useUrlState('mode');
  const [filterStatus, setFilterStatus] = useUrlState('status');

  const filtered = workshops.filter(w => {
    const matchSearch = w.nama.toLowerCase().includes(search.toLowerCase()) ||
                        w.penyelenggara.toLowerCase().includes(search.toLowerCase());
    const matchJenis  = filterJenis  ? w.jenis === filterJenis : true;
    const matchMode   = filterMode   ? w.mode === filterMode   : true;
    const matchStatus = filterStatus ? w.statusSertifikat === filterStatus : true;
    return matchSearch && matchJenis && matchMode && matchStatus;
  });
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  return (
    <div>
      <h2 className="section-heading">Kegiatan</h2>
      <p className="section-subheading">
        Akses kegiatan dengan data presensi atau sertifikat untuk diproses.
      </p>

      <div className="kk-tampilan" role="tablist" aria-label="Tampilan kegiatan">
        <button type="button" role="tab" aria-selected={!tampilan} onClick={() => setTampilan('')}><List size={15} /> Daftar</button>
        <button type="button" role="tab" aria-selected={tampilan === 'kalender'} onClick={() => setTampilan('kalender')}><CalendarDays size={15} /> Kalender Kegiatan</button>
      </div>

      {tampilan === 'kalender' ? (
        <KalenderKegiatan basePath="/sekretariat/kegiatan" />
      ) : (<>
      {/* Filter bar */}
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

        <Select
          className="filter-select"
          value={filterJenis}
          onChange={e => setFilterJenis(e.target.value)}
        >
          <option value="">Semua jenis</option>
          <option value="Workshop">Workshop</option>
          <option value="Seminar">Seminar</option>
        </Select>

        <Select
          className="filter-select"
          value={filterMode}
          onChange={e => setFilterMode(e.target.value)}
        >
          <option value="">Semua kategori mode</option>
          <option value="offline">Offline (Tatap Muka)</option>
          <option value="online">Online (Daring)</option>
        </Select>

        <Select
          className="filter-select"
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
        >
          <option value="">Semua status</option>
          <option value="menunggu-rektor">Menunggu Rektor</option>
          <option value="menunggu-mitra">Menunggu Mitra</option>
          <option value="diterbitkan">Diterbitkan</option>
        </Select>
      </div>

      {/* Table */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nama Kegiatan</th>
              <th>Jenis</th>
              <th>Tanggal</th>
              <th>Penyelenggara / Mitra</th>
              <th>Lokasi</th>
              <th>Pendaftar</th>
              <th>Hadir</th>
              <th>Status Sertifikat</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada data yang ditemukan.</div></div></td>
              </tr>
            )}
            {pg_filtered.map(w => (
              <tr key={w.id}>
                <td>
                  <span className="table-name-bold">{w.nama}</span>
                </td>
                <td>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                    <span>{w.jenis}</span>
                    <span className={`mode-badge mode-badge--${w.mode || 'offline'}`}>
                      {w.mode === 'online' ? 'Online' : 'Offline'}
                    </span>
                  </div>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{w.tanggal}</td>
                <td>{w.penyelenggara}</td>
                <td>
                  <span className="table-link" style={{ display: 'inline-block', minWidth: 150 }}>{w.lokasi}</span>
                </td>
                <td style={{ textAlign: 'center' }}>{w.pendaftar}</td>
                <td style={{ textAlign: 'center' }}>{w.hadir}</td>
                <td>
                  <span className={statusClass[w.statusSertifikat] || 'badge badge-gray'}>
                    {statusLabel[w.statusSertifikat] || 'Belum diajukan'}
                  </span>
                </td>
                <td>
                  <span
                    className="table-action-link"
                    onClick={() => navigate(`/sekretariat/kegiatan/${w.id}`)}
                  >
                    Lihat Detail
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
          {pager_filtered}
      </div>
      </>)}
    </div>
  );
}

