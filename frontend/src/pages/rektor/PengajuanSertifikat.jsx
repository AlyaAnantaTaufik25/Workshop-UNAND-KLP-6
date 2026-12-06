
import { useNavigate } from 'react-router-dom';
import { Search, Inbox } from 'lucide-react';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import Select from '../../components/Select';
import PageHeader from '../../components/PageHeader';
import useUrlState from '../../hooks/useUrlState';
import { sertStatusLabel as ttdLabel, sertStatusClass as ttdClass } from '../sekretariat/utils/sertifikatStatus';
import RoleHero from '../../components/RoleHero';
import '../../components/analytics-panel.css';
import { Landmark, PenLine } from 'lucide-react';
import { useState } from 'react';
import RingkasanAntrean, { UsiaAntrean } from './RingkasanAntrean';
import { BATAS_HARI, usiaHari } from './antrean';
import './RingkasanAntrean.css';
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
  const [filterStatus, setFilterStatus]     = useUrlState('status');
  const [filterUsia, setFilterUsia]         = useUrlState('usia');
  // Waktu acuan usia antrean (dibekukan saat halaman dibuka)
  const [now] = useState(() => Date.now());
  // Ringkasan tugas Rektor
  const menungguSaya = sertifikatData.filter(s => s.statusTandaTangan === 'menunggu-rektor').length;

  const filteredSert = sertifikatData.filter(s => {
    const q = search.trim().toLowerCase();
    const matchSearch = !q || s.namaKegiatan.toLowerCase().includes(q) || String(s.mitra || '').toLowerCase().includes(q);
    const matchJenis  = filterJenis  ? s.jenis === filterJenis : true;
    const matchStatus = filterStatus ? s.statusTandaTangan === filterStatus : true;
    const matchUsia = filterUsia === 'lama' ? bisaDipilih(s) && usiaHari(s, now) > BATAS_HARI : true;
    return matchSearch && matchJenis && matchStatus && matchUsia;
  })
    // Yang menunggu tanda tangan Rektor selalu di atas, yang paling lama menunggu lebih dulu
    .sort((a, b) => Number(bisaDipilih(b)) - Number(bisaDipilih(a)) || usiaHari(b, now) - usiaHari(a, now));
  // Paginasi tabel
  const { pageItems: pg_filteredSert, pager: pager_filteredSert } = usePagination(filteredSert, 10);

  return (
    <div>
      <RoleHero
        theme="humas"
        compact
        icon={Landmark}
        eyebrow="Pimpinan Universitas"
        title={`Selamat datang, ${currentRektor?.nama || 'Rektor'}`}
        subtitle={menungguSaya
          ? `${menungguSaya} pengajuan sertifikat sudah diperiksa Sekretariat Rektor dan menunggu tanda tangan Anda.`
          : 'Semua pengajuan sertifikat sudah Anda tandatangani.'}
        stats={[
          { label: 'Menunggu tanda tangan', value: menungguSaya },
          { label: 'Sudah ditandatangani', value: sudahTtd },
          { label: 'Total pengajuan', value: sertifikatData.length },
        ]}
        aside={menungguSaya > 0 && (
          <nav className="rh-actions" aria-label="Pintasan Rektor">
            <button type="button" className="rh-action is-primary" onClick={() => setFilterStatus(filterStatus === 'menunggu-rektor' ? '' : 'menunggu-rektor')}>
              <PenLine size={15} />{filterStatus === 'menunggu-rektor' ? 'Tampilkan semua' : 'Tampilkan yang menunggu'}
            </button>
          </nav>
        )}
      />
      <PageHeader
        title="Pengajuan Sertifikat"
        description="Semua pengajuan sertifikat yang sudah diteruskan Sekretariat Rektor."
      />

      <RingkasanAntrean items={sertifikatData} now={now} filterUsia={filterUsia} onFilterUsia={setFilterUsia} />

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
          {/* Rektor hanya menerima pengajuan yang sudah diterima & diteruskan Sekretariat */}
          {['menunggu-rektor', 'siap-dikirim', 'diterbitkan'].map(k => <option key={k} value={k}>{ttdLabel[k]}</option>)}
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
                  <UsiaAntrean item={s} now={now} />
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
