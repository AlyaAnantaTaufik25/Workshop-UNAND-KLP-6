
import { useNavigate } from 'react-router-dom';
import { Search, Inbox, List, CalendarDays, Video, MapPin, Eye, Landmark, Building2 } from 'lucide-react';
import { Chip, ProgresKuota, SelNama } from '../../components/SelTabel';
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
              <th>Kegiatan</th>
              <th>Waktu &amp; Tempat</th>
              <th>Penyelenggara / Mitra</th>
              <th>Hadir / Pendaftar</th>
              <th>Status Sertifikat</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada data yang ditemukan.</div></div></td>
              </tr>
            )}
            {pg_filtered.map(w => (
              <tr key={w.id}>
                <td>
                  <SelNama nama={w.nama} ikon={w.mode === 'online' ? Video : CalendarDays} onClick={() => navigate(`/sekretariat/kegiatan/${w.id}`)}>
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                      <Chip>{w.jenis}</Chip>
                      <Chip tone={w.mode === 'online' ? 'ungu' : 'teal'}>{w.mode === 'online' ? 'Online' : 'Offline'}</Chip>
                    </span>
                  </SelNama>
                </td>
                <td style={{ minWidth: 190 }}>
                  <div className="tr-nama-teks">
                    <strong style={{ fontWeight: 600, color: '#10291b', whiteSpace: 'nowrap' }}>{w.tanggal}</strong>
                    <span className="tr-nama-sub" style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 5 }}><MapPin size={13} style={{ marginTop: 2, flex: 'none' }} aria-hidden="true" />{w.lokasi || '—'}</span>
                  </div>
                </td>
                <td style={{ minWidth: 150 }}>
                  <Chip tone={w.penyelenggara === 'Universitas Andalas' ? 'hijau' : 'biru'} ikon={w.penyelenggara === 'Universitas Andalas' ? Landmark : Building2}>{w.penyelenggara}</Chip>
                </td>
                <td><ProgresKuota hadir isi={w.hadir} kuota={w.pendaftar} /></td>
                <td>
                  <span className={statusClass[w.statusSertifikat] || 'badge badge-gray'}>
                    {statusLabel[w.statusSertifikat] || 'Belum diajukan'}
                  </span>
                </td>
                <td>
                  <button type="button" className="table-action-link" onClick={() => navigate(`/sekretariat/kegiatan/${w.id}`)}>
                    <Eye size={14} /> Detail
                  </button>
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

