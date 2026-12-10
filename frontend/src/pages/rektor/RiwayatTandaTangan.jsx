import { useNavigate } from 'react-router-dom';
import { Search, Inbox, FileText, FileCheck2, PenLine, Files, Send, Clock3, UserCheck } from 'lucide-react';
import { SelNama, Chip } from '../../components/SelTabel';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import PageHeader from '../../components/PageHeader';
import useUrlState from '../../hooks/useUrlState';
import { sertStatusLabel, sertStatusClass } from '../sekretariat/utils/sertifikatStatus';
import './riwayat-rektor.css';

const fmtAngka = n => Number(n || 0).toLocaleString('id-ID');

/** "18 Mei 2026, 14.20 WIB" → { tgl: "18 Mei 2026", jam: "14.20 WIB" } */
function pecahWaktu(teks) {
  if (!teks) return { tgl: '—', jam: '' };
  const i = teks.lastIndexOf(',');
  return i < 0 ? { tgl: teks, jam: '' } : { tgl: teks.slice(0, i), jam: teks.slice(i + 1).trim() };
}

export default function RiwayatTandaTangan() {
  const { sertifikatData } = usePortalData();
  const navigate = useNavigate();
  const [search, setSearch]             = useUrlState('q');
  const [filterJenis, setFilterJenis]   = useUrlState('jenis');
  const [filterSumber, setFilterSumber] = useUrlState('sumber');
  const [filterStatus, setFilterStatus] = useUrlState('status');
  const [urutan, setUrutan]             = useUrlState('urut');

  // Hanya dokumen yang benar-benar sudah ditandatangani Rektor (bukan yang terbit oleh mitra saja)
  const riwayatList = sertifikatData.filter(s =>
    s.waktuTtdRektor && ['siap-dikirim', 'diterbitkan'].includes(s.statusTandaTangan));

  const ringkas = {
    dokumen: riwayatList.length,
    sertifikat: riwayatList.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0),
    siap: riwayatList.filter(s => s.statusTandaTangan === 'siap-dikirim').length,
    terkirim: riwayatList.filter(s => s.statusTandaTangan === 'diterbitkan').length,
  };

  const kata = search.trim().toLowerCase();
  const filtered = riwayatList
    .filter(s => {
      const matchSearch = !kata || `${s.namaKegiatan} ${s.mitra || ''}`.toLowerCase().includes(kata);
      const matchJenis  = filterJenis  ? s.jenis === filterJenis : true;
      const matchSumber = filterSumber ? s.sumber === filterSumber : true;
      const matchStatus = filterStatus ? s.statusTandaTangan === filterStatus : true;
      return matchSearch && matchJenis && matchSumber && matchStatus;
    })
    .sort((a, b) => {
      const d = String(b.isoTtdRektor || '').localeCompare(String(a.isoTtdRektor || ''));
      return urutan === 'lama' ? -d : d;
    });
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);
  const jenisList = [...new Set(riwayatList.map(s => s.jenis).filter(Boolean))].sort();

  const ubin = [
    { ikon: PenLine, label: 'Dokumen ditandatangani', nilai: ringkas.dokumen, tone: 'biru', status: '' },
    { ikon: Files, label: 'Total sertifikat', nilai: ringkas.sertifikat, tone: 'ungu', satuan: 'lembar' },
    { ikon: Clock3, label: 'Siap dikirim', nilai: ringkas.siap, tone: 'kuning', status: 'siap-dikirim' },
    { ikon: Send, label: 'Terkirim ke peserta', nilai: ringkas.terkirim, tone: 'hijau', status: 'diterbitkan' },
  ];

  return (
    <div className="rw-rektor">
      <PageHeader title="Riwayat Tanda Tangan" description="Dokumen sertifikat yang sudah Anda tandatangani secara elektronik." />

      {/* ── Ringkasan (kartu dapat diklik sebagai filter status) ── */}
      <div className="rw-ringkas">
        {ubin.map(u => {
          const aktif = u.status !== undefined && filterStatus === u.status;
          return (
            <button
              key={u.label}
              type="button"
              className={`mitra-stat-box tone-${u.tone}${aktif ? ' is-aktif' : ''}`}
              aria-pressed={u.status !== undefined ? aktif : undefined}
              title={u.status === undefined ? 'Jumlah lembar sertifikat yang Anda tandatangani' : u.status ? `Klik untuk filter: ${u.label}` : 'Klik untuk tampilkan semua dokumen'}
              onClick={() => u.status !== undefined && setFilterStatus(u.status === filterStatus && u.status ? '' : u.status)}
            >
              <div className="mitra-stat-top">
                <p className="mitra-stat-title">{u.label}</p>
                <div className="mitra-stat-icon"><u.ikon size={18} aria-hidden="true" /></div>
              </div>
              <p className="mitra-stat-val">{fmtAngka(u.nilai)}{u.satuan && <small> {u.satuan}</small>}</p>
            </button>
          );
        })}
      </div>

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
          {jenisList.map(j => <option key={j} value={j}>{j}</option>)}
        </Select>
        <Select className="filter-select" value={filterSumber} onChange={e => setFilterSumber(e.target.value)}>
          <option value="">Semua sumber</option>
          <option value="UNAND">UNAND</option>
          <option value="Mitra">Mitra</option>
        </Select>
        <Select className="filter-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Semua status</option>
          <option value="siap-dikirim">Siap Dikirim</option>
          <option value="diterbitkan">Terkirim</option>
        </Select>
        <Select className="filter-select" value={urutan} onChange={e => setUrutan(e.target.value)}>
          <option value="">TTD terbaru</option>
          <option value="lama">TTD terlama</option>
        </Select>
      </div>

      {/* ── Tabel Riwayat ── */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Sumber</th>
              <th>Sertifikat</th>
              <th>Ditandatangani</th>
              <th>Status</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">{riwayatList.length ? 'Tidak ada dokumen yang cocok dengan filter.' : 'Belum ada dokumen yang Anda tandatangani.'}</div></div></td>
              </tr>
            )}
            {pg_filtered.map(s => {
              const w = pecahWaktu(s.waktuTtdRektor);
              return (
                <tr key={s.id}>
                  <td>
                    <SelNama nama={s.namaKegiatan} ikon={FileCheck2} sub={[s.jenis, s.mitra].filter(Boolean).join(' · ')} onClick={() => navigate(`/rektor/riwayat/${s.id}`)} />
                  </td>
                  <td><Chip tone={s.sumber === 'UNAND' ? 'hijau' : 'biru'}>{s.sumber}</Chip></td>
                  <td><span className="tr-angka">{fmtAngka(s.jumlahSertifikat)}<small>lembar</small></span></td>
                  <td>
                    <div className="rw-waktu">
                      <strong>{w.tgl}</strong>
                      {w.jam && <span>{w.jam}</span>}
                      {s.ttdRektorDiwakilkan && (
                        <Chip tone="kuning" ikon={UserCheck} title={s.mandatRektor || undefined}>Diwakilkan{s.pewakilRektor ? ` · ${s.pewakilRektor}` : ''}</Chip>
                      )}
                    </div>
                  </td>
                  <td><span className={sertStatusClass[s.statusTandaTangan] || 'badge badge-gray'}>{sertStatusLabel[s.statusTandaTangan] || s.statusTandaTangan}</span></td>
                  <td>
                    <button type="button" className="table-action-link" onClick={() => navigate(`/rektor/riwayat/${s.id}`)}>
                      <FileText size={14} /> Dokumen
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
          {pager_filtered}
      </div>
    </div>
  );
}
