import { useState } from 'react';
import LinkBelumDiisi from '../../components/LinkBelumDiisi';
import TambahKegiatanModal from '../humas/components/TambahKegiatanModal';
import { workshopsApi } from '../../api';
import { toast } from '../../components/Dialog';

import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search, SearchX, CalendarDays, Clock, CheckCircle2, Plus, List, Building2, Video, MapPin, Landmark, Eye, Trash2, Archive } from 'lucide-react';
import { hapusKegiatan, bisaDihapus, arsipkanKegiatan, bisaDiarsipkan } from '../../utils/hapusKegiatan';
import ArsipKegiatanModal from '../../components/ArsipKegiatanModal';
import { SelNama, Chip, ProgresKuota } from '../../components/SelTabel';
import KalenderKegiatan from '../../components/KalenderKegiatan';
import KalenderRuangan from '../humas/components/KalenderRuangan';
import { usePortalData } from '../../context/PortalData';
import { usePagination, IconAction } from '../../components/Pagination';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import { STATUS_PELAKSANAAN } from './statusPelaksanaan';

export default function KegiatanKerjaSama() {
  const { mitraKegiatan, currentMitra, reload } = usePortalData();
  // ?tambah=1 (mis. dari tombol "Ajukan kegiatan" di dashboard) langsung membuka form tambah
  const [params, setParams] = useSearchParams();
  const [showTambah, setShowTambah] = useState(() => params.get('tambah') === '1');
  const [tanggalBaru, setTanggalBaru] = useState('');
  const [showArsip, setShowArsip] = useState(false);
  const [tampilan, setTampilan] = useUrlState('tampilan');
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
      <div className="mitra-list-header">
        <div className="mitra-intro">
          <h2>Kegiatan Kerja Sama</h2>
          <p>
            Daftar kegiatan kolaborasi {currentMitra?.instansi || currentMitra?.nama || 'instansi Anda'} bersama Universitas Andalas.
          </p>
        </div>
        <button type="button" className="mitra-btn" onClick={() => { setTanggalBaru(''); setShowTambah(true); }}>
          <Plus size={16} /> Tambah Kegiatan
        </button>
      </div>
      {showTambah && (
        <TambahKegiatanModal
          mitraBaru
          instansiSaya={currentMitra?.instansi || ''}
          tanggalAwal={tanggalBaru}
          onClose={() => { setShowTambah(false); setTanggalBaru(''); if (params.has('tambah')) { const n = new URLSearchParams(params); n.delete('tambah'); setParams(n, { replace: true }); } }}
          onSave={async payload => {
            const k = await workshopsApi.create(payload);
            await reload();
            toast(k?.status === 'diajukan'
              ? 'Berhasil! Kegiatan dibuat dan diajukan ke Humas UNAND.'
              : 'Berhasil! Kegiatan dibuat — mitra kolaborasi sudah diberi notifikasi untuk meninjau.');
            if (k?.id) navigate(`/mitra/kegiatan-kerja-sama/${k.id}`);
          }}
        />
      )}

      <div className="kk-tampilan" role="tablist" aria-label="Tampilan kegiatan">
        <button type="button" role="tab" aria-selected={!tampilan} onClick={() => setTampilan('')}><List size={15} /> Daftar</button>
        <button type="button" role="tab" aria-selected={tampilan === 'kalender'} onClick={() => setTampilan('kalender')}><CalendarDays size={15} /> Kalender Kegiatan</button>
        <button type="button" role="tab" aria-selected={tampilan === 'ruangan'} onClick={() => setTampilan('ruangan')}><Building2 size={15} /> Kalender Gedung</button>
      </div>

      {tampilan === 'kalender' ? (
        <KalenderKegiatan basePath="/mitra/kegiatan-kerja-sama" onTambah={t => { setTanggalBaru(t); setShowTambah(true); }} />
      ) : tampilan === 'ruangan' ? (
        <KalenderRuangan basePath="/mitra/kegiatan-kerja-sama" />
      ) : (<>
      {/* ── RINGKASAN STATISTIK (CARDS) ── */}

      <div className="mitra-stats-grid">
        <div
          className="mitra-stat-box tone-biru"
          onClick={() => setFilterStatus('')}
          style={{
            cursor: 'pointer',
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
          className="mitra-stat-box tone-kuning"
          onClick={() => setFilterStatus(filterStatus === 'berlangsung' ? '' : 'berlangsung')}
          style={{
            cursor: 'pointer',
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
          className="mitra-stat-box tone-hijau"
          onClick={() => setFilterStatus(filterStatus === 'selesai' ? '' : 'selesai')}
          style={{
            cursor: 'pointer',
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
          <option value="draft">Draf</option>
          <option value="diajukan">Menunggu Humas</option>
          <option value="ditolak">Ditolak Humas</option>
          <option value="publik">Akan datang</option>
          <option value="berlangsung">Berlangsung</option>
          <option value="selesai">Selesai</option>
        </Select>
        <button type="button" className="btn-arsip-kegiatan" onClick={() => setShowArsip(true)} title="Kegiatan yang diarsipkan">
          <Archive size={15} />Arsip
        </button>
      </div>
      {showArsip && <ArsipKegiatanModal onClose={() => setShowArsip(false)} onBerubah={reload} />}

      {/* ── DATA TABLE ── */}
      <div className="mitra-table-card">
        <table className="mitra-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Waktu &amp; Tempat</th>
              <th>Penyelenggara / Mitra</th>
              <th>Pendaftar / Kuota</th>
              <th>Status</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="mitra-empty">
                    <SearchX size={36} />
                    <p>Tidak ada kegiatan kerja sama yang cocok.</p>
                  </div>
                </td>
              </tr>
            ) : (
              pg_filtered.map(k => {
                const st = STATUS_PELAKSANAAN[k.status] || STATUS_PELAKSANAAN.selesai;
                const buka = () => navigate(`/mitra/kegiatan-kerja-sama/${k.id}`);
                return (
                <tr key={k.id}>
                  <td>
                    <SelNama nama={k.nama} ikon={k.mode === 'online' ? Video : CalendarDays} onClick={buka}>
                      <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                        <Chip>{k.jenis}</Chip>
                        <Chip tone={k.mode === 'online' ? 'ungu' : 'teal'}>{k.mode === 'online' ? 'Online' : 'Offline'}</Chip>
                      </span>
                      <LinkBelumDiisi kegiatan={k} />
                    </SelNama>
                  </td>
                  <td style={{ minWidth: 190 }}>
                    <div className="tr-nama-teks">
                      <strong style={{ fontWeight: 600, color: '#10291b' }}>{k.tanggal}</strong>
                      <span className="tr-nama-sub" style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 5 }}><MapPin size={13} style={{ marginTop: 2, flex: 'none' }} aria-hidden="true" />{k.lokasi || '—'}</span>
                    </div>
                  </td>
                  <td style={{ minWidth: 150 }}>
                    <Chip tone={k.penyelenggara === 'Universitas Andalas' ? 'hijau' : 'biru'} ikon={k.penyelenggara === 'Universitas Andalas' ? Landmark : Building2}>{k.penyelenggara}</Chip>
                  </td>
                  <td><ProgresKuota isi={k.pendaftar} kuota={k.kuota} /></td>
                  <td><span className={st[0]}>{st[1]}</span></td>
                  <td>
                    <div className="ui-row-actions">
                      <button type="button" className="table-action-link" onClick={buka}>
                        <Eye size={14} /> Detail
                      </button>
                      {bisaDiarsipkan(k) && <IconAction icon={Archive} label="Arsipkan kegiatan" onClick={() => arsipkanKegiatan(k, { onSelesai: reload })} />}
                      {bisaDihapus(k) && <IconAction icon={Trash2} tone="danger" label="Hapus kegiatan" onClick={() => hapusKegiatan(k, { onSelesai: reload })} />}
                    </div>
                  </td>
                </tr>
                );
              })
            )}
          </tbody>
        </table>
          {pager_filtered}
      </div>
      </>)}
    </div>
  );
}
