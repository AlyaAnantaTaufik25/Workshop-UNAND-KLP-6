import { useState } from 'react';
import { STATUS_KEGIATAN, STATUS_INFO } from './statusKegiatan';
import LinkBelumDiisi from '../../components/LinkBelumDiisi';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { hapusKegiatan, bisaDihapus, arsipkanKegiatan, bisaDiarsipkan } from '../../utils/hapusKegiatan';
import ArsipKegiatanModal from '../../components/ArsipKegiatanModal';
import { Search, Plus, Eye, Pencil, Trash2, ClipboardCheck, Inbox, List, CalendarDays, Video, Landmark, Building2, Archive } from 'lucide-react';
import KalenderKegiatan from '../../components/KalenderKegiatan';
import { usePagination, IconAction } from '../../components/Pagination';
import TambahKegiatanModal from './components/TambahKegiatanModal';
import useKegiatan from './useKegiatan';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import Select from '../../components/Select';
import { Chip, ProgresKuota, SelNama } from '../../components/SelTabel';
import useUrlState from '../../hooks/useUrlState';

const statusConfig = STATUS_KEGIATAN;

export default function KelolaKegiatan() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialMitra = searchParams.get('mitra') || searchParams.get('q') || '';

  const { kegiatan, loading, error, reload, save } = useKegiatan();
  const [search, setSearch]             = useState(initialMitra);
  const [filterJenis, setFilterJenis]   = useUrlState('jenis');
  const [filterStatus, setFilterStatus] = useUrlState('status');
  const [showTambah, setShowTambah]     = useState(false);
  const [showArsip, setShowArsip]       = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [tampilan, setTampilan]         = useUrlState('tampilan');
  const [tanggalBaru, setTanggalBaru]   = useState('');


  const filtered = kegiatan.filter(k => {
    const q = search.toLowerCase();
    const matchSearch = k.nama.toLowerCase().includes(q) || k.penyelenggara.toLowerCase().includes(q);
    const matchJenis  = filterJenis  ? k.jenis === filterJenis  : true;
    const matchStatus = filterStatus ? k.status === filterStatus : true;
    return matchSearch && matchJenis && matchStatus;
  });

  // Simpan ke database; error ditampilkan di dalam modal
  const handleSave = (payload) => save(payload);

  const handleHapus = (k) => hapusKegiatan(k, { onSelesai: reload });

  const { pageItems, pager } = usePagination(filtered, 10);

  const jenisOptions = [...new Set(kegiatan.map(k => k.jenis))];

  return (
    <>
      <div className="humas-list-page">
        <ErrorNotice error={error} onRetry={reload} />
        {loading && !kegiatan.length && <PageLoader />}

        {/* Page heading + actions */}
        <div className="humas-list-header">
          <div>
            <h2 className="humas-section-title">Kelola Kegiatan</h2>
            <p className="humas-section-sub">
              Kelola informasi, pendaftaran, dan publikasi seluruh jenis kegiatan.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <button className="humas-tambah-btn" onClick={() => { setEditTarget(null); setTanggalBaru(''); setShowTambah(true); }}>
              <Plus size={15} /> Tambah Kegiatan
            </button>
          </div>
        </div>

        <div className="kk-tampilan" role="tablist" aria-label="Tampilan kegiatan">
          <button type="button" role="tab" aria-selected={!tampilan} onClick={() => setTampilan('')}><List size={15} /> Daftar</button>
          <button type="button" role="tab" aria-selected={tampilan === 'kalender'} onClick={() => setTampilan('kalender')}><CalendarDays size={15} /> Kalender</button>
        </div>

        {tampilan === 'kalender' ? (
          <KalenderKegiatan basePath="/humas/kelola-kegiatan" onTambah={t => { setEditTarget(null); setTanggalBaru(t); setShowTambah(true); }} />
        ) : (<>
        {/* Filter bar */}
        <div className="filter-bar">
          <div className="search-wrap" style={{ flex: 1 }}>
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
            {jenisOptions.map(j => <option key={j}>{j}</option>)}
          </Select>
          <Select className="filter-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">Semua status</option>
            {Object.entries(STATUS_KEGIATAN).map(([key, cfg]) => <option key={key} value={key}>{cfg.label}</option>)}
          </Select>
          <button type="button" className="btn-arsip-kegiatan" onClick={() => setShowArsip(true)} title="Kegiatan yang diarsipkan">
            <Archive size={15} />Arsip
          </button>
        </div>
        {showArsip && <ArsipKegiatanModal onClose={() => setShowArsip(false)} onBerubah={reload} />}


        {/* Table */}
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Kegiatan</th>
                <th>Tanggal</th>
                <th>Penyelenggara</th>
                <th>Pendaftar / Kuota</th>
                <th>Status</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada kegiatan ditemukan.</div></div></td>
                </tr>
              )}
              {pageItems.map(k => {
                const cfg = statusConfig[k.status] ?? statusConfig.draft;
                return (
                  <tr key={k.id}>
                    <td className="ui-cell-name">
                      <SelNama nama={k.nama} ikon={k.mode === 'online' ? Video : CalendarDays}
                        sub={`${k.jenis} · ${k.jenisPelaksanaan}${k.mode !== 'online' && k.lokasi ? ` · ${k.lokasi}` : ''}`}
                        onClick={() => navigate(`/humas/kelola-kegiatan/${k.id}`)}>
                        <LinkBelumDiisi kegiatan={k} />
                      </SelNama>
                    </td>
                    <td className="ui-nowrap">{k.tanggal}</td>
                    <td style={{ minWidth: 150 }}><Chip tone={k.penyelenggara === 'Universitas Andalas' ? 'hijau' : 'biru'} ikon={k.penyelenggara === 'Universitas Andalas' ? Landmark : Building2}>{k.penyelenggara}</Chip></td>
                    <td className="ui-nowrap"><ProgresKuota isi={k.pendaftar} kuota={k.kuota} /></td>
                    <td className="ui-nowrap"><span className={cfg.className} title={STATUS_INFO[k.status]}>● {cfg.label}</span></td>
                    <td>
                      <div className="ui-row-actions">
                        <IconAction icon={Eye} label="Lihat detail" onClick={() => navigate(`/humas/kelola-kegiatan/${k.id}`)} />
                        {k.status !== 'selesai' && <IconAction icon={Pencil} label="Edit kegiatan" onClick={() => { setEditTarget(k); setShowTambah(true); }} />}
                        <IconAction icon={ClipboardCheck} label="Lihat presensi" onClick={() => navigate(`/humas/kelola-kegiatan/${k.id}?tab=presensi`)} />
                        {bisaDiarsipkan(k) && <IconAction icon={Archive} label="Arsipkan kegiatan" onClick={() => arsipkanKegiatan(k, { onSelesai: reload })} />}
                        {bisaDihapus(k) && <IconAction icon={Trash2} tone="danger" label="Hapus kegiatan" onClick={() => handleHapus(k)} />}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {pager}
        </div>
        </>)}
      </div>

      {/* Tambah / Edit Kegiatan Modal */}
      {showTambah && (
        <TambahKegiatanModal
          onClose={() => { setShowTambah(false); setEditTarget(null); setTanggalBaru(''); }}
          onSave={handleSave}
          editData={editTarget}
          tanggalAwal={tanggalBaru}
        />
      )}

    </>
  );
}
