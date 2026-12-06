import DampakMitra from './DampakMitra';
import EvaluationReport from '../../components/EvaluationReport';
import RentangWaktu, { resolveRentang, dalamRentang, labelBulan } from '../../components/RentangWaktu';
import { useState } from 'react';
import { TrendChart, KomposisiBar } from '../../components/Dashboard';
import JenisBars from '../../components/JenisBars';
import { usePortalData } from '../../context/PortalData';
import { usePagination } from '../../components/Pagination';
import { dialog } from '../../components/Dialog';
import Select from '../../components/Select';
import { exportExcel } from '../../utils/excel';
import {
  Search,
  FileSpreadsheet,
  FileText,
  SearchX,
  CheckCircle2,
  Users,
  UserCheck,
  UserX,
} from 'lucide-react';
import useUrlState from '../../hooks/useUrlState';
import { PERIODE_OPTIONS, inPeriode, periodeLabel } from '../../utils/periode';

const jenisOptions = ['Workshop', 'Seminar', 'Kuliah Umum'];

export default function LaporanMitra() {
  const { mitraKegiatan } = usePortalData();
  const [search, setSearch] = useUrlState('q');
  const [filterJenis, setFilterJenis] = useUrlState('jenis');
  const [filterKegiatan, setFilterKegiatan] = useUrlState('kegiatan');
  const [filterTanggal, setFilterTanggal] = useUrlState('periode');
  // Bulan pelaksanaan (YYYY-MM) — dipilih dengan mengklik kolom grafik tren
  const [filterBulan, setFilterBulan] = useUrlState('bulan');
  // Rentang waktu grafik & laporan (lihat RentangWaktu)
  const [filterRentang, setFilterRentang] = useUrlState('rentang');
  const rentang = resolveRentang(filterRentang);
  const [exportToast, setExportToast] = useState('');

  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const sebelumBulan = mitraKegiatan.filter(k => {
    const q = search.toLowerCase();
    const matchSearch = k.nama.toLowerCase().includes(q) || k.penyelenggara.toLowerCase().includes(q);
    const matchJenis = filterJenis ? k.jenis === filterJenis : true;
    const matchKegiatan = filterKegiatan ? k.nama === filterKegiatan : true;
    const matchTanggal = inPeriode(k.isoTanggal, filterTanggal);
    return matchSearch && matchJenis && matchKegiatan && matchTanggal && dalamRentang(k.isoTanggal, rentang);
  });
  const filtered = filterBulan ? sebelumBulan.filter(k => (k.isoTanggal || '').startsWith(filterBulan)) : sebelumBulan;

  // Data grafik: tren per bulan (sebelum filter bulan agar bulan lain tetap bisa dipilih), per jenis, komposisi
  const perBulan = {};
  sebelumBulan.forEach(k => {
    const key = (k.isoTanggal || '').slice(0, 7);
    if (!key) return;
    perBulan[key] = perBulan[key] || { bulan: key, label: `${BULAN[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`, pendaftar: 0, hadir: 0, kegiatan: 0 };
    perBulan[key].pendaftar += k.pendaftar || 0; perBulan[key].hadir += k.hadir || 0; perBulan[key].kegiatan += 1;
  });
  // Tanpa rentang: 12 bulan terakhir; dengan rentang: seluruh bulan dalam rentang
  const trendData = Object.values(perBulan).sort((a, b) => a.bulan.localeCompare(b.bulan)).slice(filterRentang ? -36 : -12);
  const perJenis = {};
  filtered.forEach(k => {
    perJenis[k.jenis] = perJenis[k.jenis] || { jenis: k.jenis, pendaftar: 0, hadir: 0, kegiatan: 0 };
    perJenis[k.jenis].pendaftar += k.pendaftar || 0; perJenis[k.jenis].hadir += k.hadir || 0; perJenis[k.jenis].kegiatan += 1;
  });
  const jenisData = Object.values(perJenis).sort((a, b) => b.pendaftar - a.pendaftar);
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const totalPendaftar = filtered.reduce((s, k) => s + (k.pendaftar || 0), 0);
  const totalHadir = filtered.reduce((s, k) => s + (k.hadir || 0), 0);
  const totalBelum = filtered.reduce((s, k) => s + (k.belumAbsen || 0), 0);
  const totalMenunggu = filtered.reduce((s, k) => s + (k.menungguVerifikasi || 0), 0);
  const totalDitolak = filtered.reduce((s, k) => s + (k.ditolak || 0), 0);

  const resetFilter = () => {
    setSearch('');
    setFilterJenis('');
    setFilterKegiatan('');
    setFilterTanggal('');
    setFilterBulan('');
    setFilterRentang('');
  };

  // ── Ekspor Excel (.xlsx) ──
  const handleExportExcel = async () => {
    try {
      await exportExcel({
        fileName: 'Laporan_Kegiatan_Mitra',
        title: 'Laporan Kegiatan Kerja Sama',
        subtitle: `${mitraKegiatan[0]?.penyelenggara || 'Mitra'} · SERTA UNAND`,
        info: [
          ['Jenis', filterJenis || 'Semua jenis'],
          ...(filterKegiatan ? [['Kegiatan', filterKegiatan]] : []),
          ['Periode', periodeLabel(filterTanggal)],
          ...(rentang ? [['Rentang', `${labelBulan(rentang.dari)} – ${labelBulan(rentang.sampai)}`]] : []),
          ...(filterBulan ? [['Bulan', perBulan[filterBulan]?.label || filterBulan]] : []),
          ...(search ? [['Pencarian', `"${search}"`]] : []),
          ['Jumlah kegiatan', `${filtered.length} kegiatan`],
        ],
        sheets: [{
          name: 'Rekap Kegiatan', numbered: true, totals: true,
          columns: [
            { header: 'Kegiatan', key: 'nama', width: 38 },
            { header: 'Jenis', key: 'jenis' },
            { header: 'Pelaksanaan', key: 'mode', value: k => (k.mode === 'online' ? 'Online' : 'Offline') },
            { header: 'Tanggal', key: 'tanggal', width: 24 },
            { header: 'Pendaftar', key: 'pendaftar', type: 'number' },
            { header: 'Hadir', key: 'hadir', type: 'number' },
            { header: 'Tidak Hadir', key: 'belumAbsen', type: 'number' },
            { header: 'Menunggu Verifikasi', key: 'menungguVerifikasi', type: 'number' },
            { header: 'Ditolak', key: 'ditolak', type: 'number' },
            { header: 'Kehadiran', key: 'persen', type: 'percent', value: k => (k.pendaftar ? (k.hadir || 0) / k.pendaftar : 0) },
          ],
          rows: filtered,
        }],
      });
      setExportToast('Laporan Excel (.xlsx) berhasil diunduh.');
    } catch (err) {
      setExportToast(`Gagal membuat file Excel: ${err.message}`);
    }
    setTimeout(() => setExportToast(''), 3500);
  };

  // ── FUNGSI EKSPOR PDF (Blob Printable Page Resmi UNAND) ──
  const handleExportPDF = () => {
    const printDate = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    const rowsHtml = filtered.map((k, idx) => `
      <tr>
        <td style="text-align: center;">${idx + 1}</td>
        <td style="font-weight: 600;">${k.nama}</td>
        <td style="text-align: center;">${k.mode === 'online' ? 'Online' : 'Offline'}</td>
        <td style="text-align: center;">${k.tanggal}</td>
        <td style="text-align: center;">${k.pendaftar || 0}</td>
        <td style="text-align: center; color: #166534; font-weight: 600;">${k.hadir || 0}</td>
        <td style="text-align: center; color: #c2410c;">${k.belumAbsen || 0}</td>
        <td style="text-align: center; color: #b45309;">${k.menungguVerifikasi || 0}</td>
        <td style="text-align: center; color: #dc2626;">${k.ditolak || 0}</td>
      </tr>
    `).join('');

    const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Laporan_Kegiatan_Mitra_PT_Semen_Padang</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      margin: 0;
      padding: 0;
      color: #111827;
      background: #f9fafb;
    }
    .action-bar {
      position: sticky;
      top: 0;
      z-index: 999;
      background: #ffffff;
      border-bottom: 2px solid #14532d;
      padding: 14px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
    }
    .action-info h2 {
      margin: 0 0 2px 0;
      font-size: 15px;
      color: #14532d;
      font-weight: 700;
    }
    .action-info p {
      margin: 0;
      font-size: 12px;
      color: #4b5563;
    }
    .btn-group {
      display: flex;
      gap: 10px;
      align-items: center;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 18px;
      border-radius: 8px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      border: none;
      transition: all 0.15s;
    }
    .btn-save-pdf {
      background: #14532d;
      color: #ffffff;
      box-shadow: 0 2px 6px rgba(20, 83, 45, 0.25);
    }
    .btn-save-pdf:hover {
      background: #0f3d21;
    }
    .btn-close {
      background: #ffffff;
      color: #374151;
      border: 1px solid #d1d5db;
    }
    .btn-close:hover {
      background: #f3f4f6;
    }
    .page-container {
      max-width: 1000px;
      margin: 24px auto;
      background: #ffffff;
      padding: 36px 40px;
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
    }
    .header {
      border-bottom: 2.5px solid #14532d;
      padding-bottom: 14px;
      margin-bottom: 22px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .header h1 {
      font-size: 18px;
      color: #14532d;
      margin: 0 0 5px 0;
      letter-spacing: -0.3px;
    }
    .header p {
      font-size: 12.5px;
      color: #4b5563;
      margin: 0;
    }
    .meta {
      font-size: 12px;
      text-align: right;
      color: #6b7280;
    }
    .stats-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 14px;
      margin-bottom: 24px;
    }
    .stat-card {
      border: 1px solid #e5e7eb;
      border-radius: 8px;
      padding: 12px 16px;
      background: #f9fafb;
    }
    .stat-label {
      font-size: 10.5px;
      text-transform: uppercase;
      color: #6b7280;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .stat-val {
      font-size: 22px;
      font-weight: 800;
      color: #111827;
      margin-top: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12px;
      margin-top: 10px;
    }
    th {
      background: #14532d;
      color: #ffffff;
      padding: 10px 8px;
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    td {
      padding: 10px 8px;
      border-bottom: 1px solid #e5e7eb;
    }
    tr:nth-child(even) td {
      background: #f9fafb;
    }
    .footer {
      margin-top: 48px;
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      page-break-inside: avoid;
    }
    .ttd-box {
      text-align: center;
      width: 220px;
    }
    .ttd-line {
      margin-top: 64px;
      border-bottom: 1px solid #111827;
    }

    @media print {
      .no-print {
        display: none !important;
      }
      body {
        background: #ffffff !important;
        padding: 0 !important;
      }
      .page-container {
        max-width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        border: none !important;
        box-shadow: none !important;
      }
      @page {
        size: landscape;
        margin: 12mm;
      }
    }
  </style>
</head>
<body>
  <div class="action-bar no-print">
    <div class="action-info">
      <h2>Pratinjau PDF Laporan Kegiatan Mitra</h2>
      <p>Klik tombol di samping untuk menyimpan langsung sebagai PDF atau mencetak dokumen.</p>
    </div>
    <div class="btn-group">
      <button class="btn btn-save-pdf" onclick="window.print()">
        🖨️ Cetak / Simpan sebagai PDF
      </button>
      <button class="btn btn-close" onclick="window.close()">
        Tutup
      </button>
    </div>
  </div>

  <div class="page-container">
    <div class="header">
      <div>
        <h1>UNIVERSITAS ANDALAS — LAPORAN REKAPITULASI MITRA</h1>
        <p>Mitra Kerja Sama Resmi: <strong>PT Semen Padang</strong></p>
      </div>
      <div class="meta">
        Tanggal Dokumen: ${printDate}
      </div>
    </div>

    <div class="stats-row">
      <div class="stat-card">
        <div class="stat-label">Total Kegiatan</div>
        <div class="stat-val">${filtered.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Total Pendaftar</div>
        <div class="stat-val">${totalPendaftar}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Peserta Hadir</div>
        <div class="stat-val" style="color: #166534;">${totalHadir}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">Tidak Hadir</div>
        <div class="stat-val" style="color: #c2410c;">${totalBelum}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width: 25px; text-align: center;">No</th>
          <th>Kegiatan</th>
          <th style="text-align: center;">Pelaksanaan</th>
          <th style="text-align: center;">Periode</th>
          <th style="text-align: center;">Pendaftar</th>
          <th style="text-align: center;">Hadir</th>
          <th style="text-align: center;">Tidak hadir</th>
          <th style="text-align: center;">Menunggu</th>
          <th style="text-align: center;">Ditolak</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="footer">
      <div class="ttd-box">
        <div>Mengetahui,</div>
        <div style="font-weight: 600; margin-top: 4px;">Pimpinan PT Semen Padang</div>
        <div class="ttd-line"></div>
        <div style="margin-top: 4px;">Ahmad Rizal</div>
      </div>
      <div class="ttd-box">
        <div>Padang, ${printDate}</div>
        <div style="font-weight: 600; margin-top: 4px;">Sekretariat Kerja Sama UNAND</div>
        <div class="ttd-line"></div>
        <div style="margin-top: 4px;">Humas & Protokoler UNAND</div>
      </div>
    </div>
  </div>

  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 350);
    });
  </script>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const printWindow = window.open(blobUrl, '_blank');

    if (!printWindow) {
      dialog.alert({ title: 'Pop-up diblokir', message: 'Izinkan pop-up browser untuk mencetak atau menyimpan PDF laporan.', tone: 'warning' });
      return;
    }

    setExportToast('Membuka pratinjau cetak / simpan PDF laporan.');
    setTimeout(() => setExportToast(''), 3500);
  };

  return (
    <div className="mitra-stack">
      {/* Header Halaman */}
      <div className="mitra-list-header">
        <div className="mitra-intro">
          <h2>Laporan Kegiatan</h2>
          <p>Rekapitulasi partisipasi dan kehadiran seluruh kegiatan kerja sama mitra PT Semen Padang.</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            className="mitra-export-btn mitra-export-excel"
            onClick={handleExportExcel}
            title="Unduh rekapitulasi laporan dalam format Excel (.xlsx)"
          >
            <FileSpreadsheet size={15} /> Ekspor Excel
          </button>
          <button
            type="button"
            className="mitra-export-btn mitra-export-pdf"
            onClick={handleExportPDF}
            title="Cetak atau simpan laporan ke PDF resmi"
          >
            <FileText size={15} /> Ekspor PDF
          </button>
        </div>
      </div>

      <DampakMitra />

      {exportToast && (
        <div
          style={{
            background: 'var(--mitra-tint)',
            border: '1px solid #b9cec0',
            color: 'var(--mitra-green)',
            padding: '10px 16px',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <CheckCircle2 size={16} /> {exportToast}
        </div>
      )}

      {/* Ringkasan Kartu Statistik */}
      <div className="mitra-stats-grid">
        <div className="mitra-stat-box">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Total Pendaftar</p>
            <div className="mitra-stat-icon" style={{ background: '#EBF5EE', color: '#14532d' }}>
              <Users size={18} />
            </div>
          </div>
          <p className="mitra-stat-val">{totalPendaftar}</p>
        </div>

        <div className="mitra-stat-box">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Peserta Hadir</p>
            <div className="mitra-stat-icon" style={{ background: '#DCFCE7', color: '#15803d' }}>
              <UserCheck size={18} />
            </div>
          </div>
          <p className="mitra-stat-val">{totalHadir}</p>
        </div>

        <div className="mitra-stat-box">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Tidak Hadir</p>
            <div className="mitra-stat-icon" style={{ background: '#FFEDD5', color: '#C2410C' }}>
              <UserX size={18} />
            </div>
          </div>
          <p className="mitra-stat-val" style={{ color: '#c2410c' }}>{totalBelum}</p>
        </div>
      </div>

      {/* ── FILTER BAR LENGKAP: Search, Semua Jenis, Semua Kegiatan, Tanggal ── */}
      <div className="mitra-filterbar">
        {/* Tempat Mencari */}
        <label className="mitra-searchbox">
          <Search size={18} />
          <input
            type="search"
            placeholder="Cari nama kegiatan..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>

        {/* Filter Semua Jenis */}
        <Select value={filterJenis} onChange={e => setFilterJenis(e.target.value)}>
          <option value="">Semua jenis</option>
          {jenisOptions.map(j => (
            <option key={j} value={j}>{j}</option>
          ))}
        </Select>

        {/* Filter Semua Kegiatan */}
        <Select
          value={filterKegiatan}
          onChange={e => setFilterKegiatan(e.target.value)}
          style={{ maxWidth: 220 }}
        >
          <option value="">Semua kegiatan</option>
          {mitraKegiatan.map(k => (
            <option key={k.id} value={k.nama}>{k.nama}</option>
          ))}
        </Select>

        {/* Filter Periode */}
        <Select className="filter-select" value={filterTanggal} onChange={e => setFilterTanggal(e.target.value)} style={{ minWidth: 160 }} aria-label="Filter periode">
          {PERIODE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>

        {(search || filterJenis || filterKegiatan || filterTanggal || filterBulan || filterRentang) && (
          <button
            type="button"
            className="mitra-btn mitra-btn--secondary"
            onClick={resetFilter}
            style={{ minHeight: 42, padding: '0 14px' }}
          >
            Reset
          </button>
        )}
      </div>

      {/* ── GRAFIK INTERAKTIF: klik kolom bulan / baris jenis untuk memfilter tabel ── */}
      <RentangWaktu value={filterRentang} onChange={v => { setFilterRentang(v); setFilterBulan(''); }} bulanData={mitraKegiatan.map(k => (k.isoTanggal || '').slice(0, 7)).filter(Boolean)} />
      <div className="laporan-charts--mitra">
        <TrendChart data={trendData} subtitle={rentang ? `Per bulan pelaksanaan · ${labelBulan(rentang.dari)} – ${labelBulan(rentang.sampai)}` : 'Per bulan pelaksanaan, 12 bulan terakhir yang ada datanya'} selected={filterBulan} onSelect={setFilterBulan} />
        <JenisBars data={jenisData} selected={filterJenis} onSelect={setFilterJenis} />
      </div>
      <KomposisiBar
        title="Komposisi status kehadiran"
        subtitle={`Dari ${totalPendaftar.toLocaleString('id-ID')} pendaftar${filterBulan ? ` · ${perBulan[filterBulan]?.label || filterBulan}` : ''}${filterJenis ? ` · ${filterJenis}` : ''}`}
        parts={[
          { key: 'hadir', label: 'Hadir', value: totalHadir, color: '#1a7f45' },
          { key: 'menunggu', label: 'Menunggu verifikasi', value: totalMenunggu, color: '#fbb315', ink: '#0b0b0b' },
          { key: 'ditolak', label: 'Bukti ditolak', value: totalDitolak, color: '#dc3c3d' },
          { key: 'belum', label: 'Tidak hadir / belum absen', value: totalBelum, color: '#9aa7a0', ink: '#0b0b0b' },
        ]}
      />

      {/* ── DATA TABLE LAPORAN (URUTAN KOLOM SESUAI PERMINTAAN) ── */}
      <div className="mitra-table-card">
        <table className="mitra-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Jenis Pelaksanaan</th>
              <th>Periode</th>
              <th style={{ textAlign: 'center' }}>Pendaftar</th>
              <th style={{ textAlign: 'center' }}>Hadir</th>
              <th style={{ textAlign: 'center' }}>Tidak hadir</th>
              <th style={{ textAlign: 'center' }}>Menunggu Verifikasi</th>
              <th style={{ textAlign: 'center' }}>Ditolak</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8}>
                  <div className="mitra-empty">
                    <SearchX size={36} />
                    <p>Tidak ada data laporan kegiatan yang cocok dengan filter.</p>
                  </div>
                </td>
              </tr>
            ) : (
              pg_filtered.map(k => (
                <tr key={k.id}>
                  {/* 1. Kegiatan */}
                  <td>
                    <span className="mitra-activity-title">{k.nama}</span>
                  </td>

                  {/* 2. Jenis Pelaksanaan (hanya offline atau online) */}
                  <td>
                    <span className={`mitra-mode-badge mitra-mode-badge--${k.mode || 'offline'}`}>
                      <i></i> {k.mode === 'online' ? 'Online' : 'Offline'}
                    </span>
                  </td>

                  {/* 3. Periode (sama artinya dengan tanggal) */}
                  <td style={{ whiteSpace: 'nowrap', fontSize: '13px' }}>
                    {k.tanggal}
                  </td>

                  {/* 4. Pendaftar */}
                  <td style={{ textAlign: 'center', fontWeight: 600 }}>
                    {k.pendaftar}
                  </td>

                  {/* 5. Hadir */}
                  <td style={{ textAlign: 'center', fontWeight: 700, color: '#15803d' }}>
                    {k.hadir ?? 0}
                  </td>

                  {/* 6. Belum Absen / Tidak hadir */}
                  <td style={{ textAlign: 'center', fontWeight: 600, color: k.belumAbsen > 0 ? '#c2410c' : 'var(--mitra-muted)' }}>
                    {k.belumAbsen ?? 0}
                  </td>

                  {/* 7. Menunggu Verifikasi */}
                  <td style={{ textAlign: 'center', fontWeight: 600, color: k.menungguVerifikasi > 0 ? '#b45309' : 'var(--mitra-muted)' }}>
                    {k.menungguVerifikasi ?? 0}
                  </td>

                  {/* 8. Ditolak */}
                  <td style={{ textAlign: 'center', fontWeight: 600, color: k.ditolak > 0 ? '#dc2626' : 'var(--mitra-muted)' }}>
                    {k.ditolak ?? 0}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
          {pager_filtered}
      </div>

      <div style={{ marginTop: 22 }}><EvaluationReport /></div>
    </div>
  );
}
