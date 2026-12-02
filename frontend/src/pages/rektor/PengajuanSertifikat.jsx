import TrendYearly from '../../components/TrendYearly';

import { useNavigate } from 'react-router-dom';
import { Search, Inbox } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import PageHeader from '../../components/PageHeader';
import useUrlState from '../../hooks/useUrlState';
import { sertStatusLabel as ttdLabel, sertStatusClass as ttdClass } from '../sekretariat/utils/sertifikatStatus';
import RoleHero, { HeroBars, HeroList } from '../../components/RoleHero';
import { Landmark, PenLine } from 'lucide-react';
import CountUp from '../../components/CountUp';
import { useState } from 'react';
import BatchSignModal from './BatchSignModal';
import { PenTool } from 'lucide-react';


export default function PengajuanSertifikat() {
  const { sertifikatData, currentRektor, reload } = usePortalData();
  // TTE massal: pilih beberapa pengajuan yang menunggu tanda tangan Rektor
  const [pilih, setPilih] = useState(() => new Set());
  const [batchOpen, setBatchOpen] = useState(false);
  const bisaDipilih = s => s.statusTandaTangan === 'menunggu-rektor';
  const togglePilih = id => setPilih(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const terpilih = sertifikatData.filter(s => pilih.has(s.id) && bisaDipilih(s));
  const sudahTtd = sertifikatData.filter(s => ['siap-dikirim', 'diterbitkan'].includes(s.statusTandaTangan)).length;
  const navigate = useNavigate();
  const [search, setSearch]                 = useUrlState('q');
  const [filterJenis, setFilterJenis]       = useUrlState('jenis');
  const [filterKegiatan, setFilterKegiatan] = useUrlState('kegiatan');
  const [filterStatus, setFilterStatus]     = useUrlState('status');
  // Ringkasan tugas Rektor
  const menungguSaya = sertifikatData.filter(s => s.statusTandaTangan === 'menunggu-rektor').length;

  const filteredSert = sertifikatData.filter(s => {
    const matchSearch = s.namaKegiatan.toLowerCase().includes(search.toLowerCase());
    const matchJenis  = filterJenis  ? s.jenis === filterJenis : true;
    const matchStatus = filterStatus ? s.statusTandaTangan === filterStatus : true;
    return matchSearch && matchJenis && matchStatus;
  })
    // Yang menunggu tanda tangan Rektor selalu di atas
    .sort((a, b) => Number(bisaDipilih(b)) - Number(bisaDipilih(a)));
  // Paginasi tabel
  const { pageItems: pg_filteredSert, pager: pager_filteredSert } = usePagination(filteredSert, 10);

  return (
    <div>
      <RoleHero
        theme="humas"
        slides={[
          { key: 'sumber', label: 'Sumber penyelenggara', title: 'UNAND dan Mitra kerja sama',
            content: (
              <div className="rh-split">
                <HeroBars items={['UNAND', 'Mitra'].map(src => ({ label: `Kegiatan ${src}`, value: sertifikatData.filter(s => s.sumber === src).length }))} />
                <div className="rh-kpis">
                  <div><span>Total sertifikat</span><strong>{sertifikatData.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0).toLocaleString('id-ID')}</strong></div>
                  <div><span>Rata-rata per kegiatan</span><strong>{sertifikatData.length ? Math.round(sertifikatData.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0) / sertifikatData.length) : 0}</strong></div>
                </div>
              </div>
            ) },
          { key: 'tahunan', label: 'Tahunan', title: 'Perbandingan antar tahun & semester', content: <TrendYearly /> },
          { key: 'antrean', label: 'Menunggu Anda', title: 'Pengajuan yang perlu ditandatangani',
            content: <HeroList empty="Semua pengajuan sudah Anda tandatangani." items={sertifikatData.filter(s => s.statusTandaTangan === 'menunggu-rektor').slice(0, 3).map(s => ({
              key: s.id, title: s.namaKegiatan, sub: `${s.jumlahSertifikat} sertifikat · ${s.sumber} · diajukan ${s.tanggalPengajuan}`, to: `/rektor/pengajuan/${s.id}`, chip: 'Tanda tangani',
            }))} /> },
        ]}
        icon={Landmark}
        eyebrow="Pimpinan Universitas"
        title={`Selamat datang, ${currentRektor?.nama || 'Rektor'}`}
        subtitle="Sertifikat yang sudah diperiksa Sekretariat Rektor menunggu tanda tangan elektronik Anda."
        stats={[
          { label: 'Ditandatangani', value: sudahTtd },
          { label: 'Total pengajuan', value: sertifikatData.length },
        ]}
        aside={
          <button type="button" className="rh-panel" style={{ textAlign: 'left', border: 0, cursor: 'pointer', font: 'inherit' }}
            onClick={() => setFilterStatus(filterStatus === 'menunggu-rektor' ? '' : 'menunggu-rektor')}>
            <span className="rh-panel-label">Menunggu tanda tangan</span>
            <span className="rh-panel-big"><CountUp value={menungguSaya} /></span>
            <span className="rh-panel-meta">{menungguSaya ? 'pengajuan perlu Anda tandatangani' : 'semua sudah ditandatangani'}</span>
            <span className="rh-panel-cta"><PenLine size={14} />{filterStatus === 'menunggu-rektor' ? 'Tampilkan semua' : 'Tampilkan yang menunggu'}</span>
          </button>
        }
      />
      <PageHeader
        title="Pengajuan Sertifikat"
        description="Semua pengajuan sertifikat yang sudah diteruskan Sekretariat Rektor."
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
          <option value="Workshop">Workshop</option>
          <option value="Seminar">Seminar</option>
        </Select>
        <Select className="filter-select" value={filterKegiatan} onChange={e => setFilterKegiatan(e.target.value)}>
          <option value="">Semua kegiatan</option>
          {sertifikatData.map(s => (
            <option key={s.id} value={s.id}>{s.namaKegiatan}</option>
          ))}
        </Select>
        <Select className="filter-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Semua status</option>
          {Object.entries(ttdLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>

      {/* ── TTE massal ── */}
      {menungguSaya > 0 && (
        <div className="filter-bar" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 13, color: '#3f4b45' }}>
            {terpilih.length
              ? <><b>{terpilih.length}</b> pengajuan dipilih · {terpilih.reduce((n, s) => n + (s.jumlahSertifikat || 0), 0)} sertifikat</>
              : <>Pilih beberapa pengajuan untuk ditandatangani sekaligus dengan satu kali PIN.</>}
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="fb-btn fb-btn--ghost" onClick={() => setPilih(terpilih.length === menungguSaya ? new Set() : new Set(sertifikatData.filter(bisaDipilih).map(s => s.id)))}>
              {terpilih.length === menungguSaya ? 'Batal pilih' : `Pilih semua menunggu (${menungguSaya})`}
            </button>
            <button type="button" className="fb-btn" disabled={!terpilih.length} onClick={() => setBatchOpen(true)}>
              <PenTool size={15} />Tandatangani terpilih
            </button>
          </span>
        </div>
      )}

      {/* ── Tabel Pengajuan Sertifikat Utama ── */}
      <div className="table-container">
        <table className="data-table">
          <thead>
            <tr>
              <th style={{ width: 36 }}><span className="fb-sr-only">Pilih</span></th>
              <th>NAMA KEGIATAN</th>
              <th>JENIS</th>
              <th>MITRA</th>
              <th>SUMBER</th>
              <th>JUMLAH SERTIFIKAT</th>
              <th>STATUS TANDA TANGAN</th>
              <th>TANGGAL PENGAJUAN</th>
              <th>TINDAKAN</th>
            </tr>
          </thead>
          <tbody>
            {filteredSert.length === 0 && (
              <tr>
                <td colSpan={9} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada data yang ditemukan.</div></div></td>
              </tr>
            )}
            {pg_filteredSert.map(s => (
              <tr key={s.id}>
                <td>
                  {bisaDipilih(s) && (
                    <input type="checkbox" checked={pilih.has(s.id)} onChange={() => togglePilih(s.id)}
                      aria-label={`Pilih ${s.namaKegiatan} untuk ditandatangani`} style={{ width: 17, height: 17, accentColor: '#14532d', cursor: 'pointer' }} />
                  )}
                </td>
                <td><span className="table-name-bold">{s.namaKegiatan}</span></td>
                <td>{s.jenis}</td>
                <td>{s.mitra}</td>
                <td>
                  <span className={`source-tag ${s.sumber === 'UNAND' ? 'source-unand' : 'source-mitra'}`}>
                    {s.sumber}
                  </span>
                </td>
                <td style={{ textAlign: 'center', fontWeight: 600, color: 'var(--green-700)' }}>
                  {s.jumlahSertifikat}
                </td>
                <td>
                  <span className={ttdClass[s.statusTandaTangan]}>
                    {ttdLabel[s.statusTandaTangan]}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{s.tanggalPengajuan}</td>
                <td>
                  <span
                    className="table-action-link"
                    onClick={() => navigate(`/rektor/pengajuan/${s.id}`)}
                  >
                    Lihat Detail
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
          {pager_filteredSert}
      </div>
      {batchOpen && terpilih.length > 0 && (
        <BatchSignModal items={terpilih} onClose={() => setBatchOpen(false)} onDone={() => { setPilih(new Set()); reload(); }} />
      )}
    </div>
  );
}
