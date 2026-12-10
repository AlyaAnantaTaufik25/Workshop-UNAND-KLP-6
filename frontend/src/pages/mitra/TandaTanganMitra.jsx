import { useState, useRef } from 'react';
import { useParams } from 'react-router-dom';
import {
  Search,
  CheckCircle2,
  Clock,
  SearchX,
  Building2,
  FileBadge,
  FileText,
  Eye,
} from 'lucide-react';
import { SelNama, Chip } from '../../components/SelTabel';
import { usePortalData } from '../../context/PortalData';
import { certificatesApi } from '../../api';
import { usePagination } from '../../components/Pagination';
import { dialog, toast } from '../../components/Dialog';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import { PERIODE_OPTIONS, inPeriode } from '../../utils/periode';
import { statusConfig } from './tandaTangan/shared';
import DetailView from './tandaTangan/DetailView';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import SignView from './tandaTangan/SignView';
import { potongTtd, POSISI_TTD_DEFAULT } from '../../utils/potongTtd';
import useOnChange from '../../hooks/useOnChange';
import './mitra-static.css';

export default function TandaTanganMitra() {
  const { mitraTandaTangan, currentMitra, reload } = usePortalData();
  const [data, setData] = useState(mitraTandaTangan);
  useOnChange(mitraTandaTangan, next => setData(next));
  const [search, setSearch] = useUrlState('q');
  const [filterJenis, setFilterJenis] = useUrlState('jenis');
  const [filterKegiatan, setFilterKegiatan] = useUrlState('kegiatan');
  const [filterStatus, setFilterStatus] = useUrlState('status');
  const [filterTanggal, setFilterTanggal] = useUrlState('periode');

  // Mode View: 'list' | 'detail' | 'sign'
  const { id: routeId } = useParams();
  const [viewMode, setViewMode] = useState(routeId ? 'detail' : 'list');
  const [selectedId, setSelectedId] = useState(routeId ? Number(routeId) : null);

  // State untuk halaman tanda tangan
  const [tool, setTool] = useState('pen');
  const [lineWidth, setLineWidth] = useState(3);
  const [color, setColor] = useState('#000000');
  const [stampImg, setStampImg] = useState(null);
  const [posisiTtd, setPosisiTtd] = useState(POSISI_TTD_DEFAULT);
  const [signPin, setSignPin] = useState('');
  const [signPinError, setSignPinError] = useState('');
  const [signPage, setSignPage] = useState(1);
  const canvasRef = useRef(null);

  // Toast seragam (komponen Dialog global)
  const showToast = (msg) => toast(msg, { tone: /gagal|salah|tidak|ditolak/i.test(msg) ? 'error' : 'success' });

  const selectedItem = data.find((d) => d.id === selectedId) || data[0];

  // Nama & jabatan penandatangan instansi (dicetak di sertifikat) — diisi mitra, awal = isian terakhir instansi
  const [penandatangan, setPenandatangan] = useState({ nama: '', jabatan: '' });
  useOnChange(viewMode === 'sign' ? selectedItem?.id : null, (id) => {
    if (id == null) return;
    const b = selectedItem?.penandatanganBawaan || {};
    setPenandatangan({ nama: b.nama || '', jabatan: b.jabatan || `Pimpinan ${currentMitra?.instansi || 'Mitra'}` });
  });

  // Hitungan Statistik — per kegiatan/batch
  // Sertifikat kegiatan bermitra diterbitkan sendiri oleh mitra setelah seluruh pimpinan mitra tanda tangan
  const [busyTerbit, setBusyTerbit] = useState(false);
  const terbitkan = async () => {
    const ok = await dialog.confirm({
      title: 'Terbitkan sertifikat ke peserta?',
      message: `Sertifikat "${selectedItem.namaKegiatan}" akan diterbitkan ke ${selectedItem.jumlahSertifikat} peserta yang hadir. Tindakan ini tidak dapat dibatalkan.`,
      confirmText: 'Terbitkan',
    });
    if (!ok) return;
    setBusyTerbit(true);
    try {
      const hasil = await certificatesApi.sendSubmission(selectedItem.id);
      setData(prev => prev.map(d => (d.id === selectedItem.id ? { ...d, ...hasil } : d)));
      reload();
      toast('Sertifikat diterbitkan ke peserta.');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusyTerbit(false);
    }
  };
  const countMenungguTtd      = data.filter(d => d.statusTandaTangan === 'menunggu-ttd').length;
  const countSudahTtd         = data.filter(d => d.statusTandaTangan === 'diterbitkan' || d.statusTandaTangan === 'sudah-ditandatangani' || d.statusTandaTangan === 'selesai').length;
  const countMenungguRektor   = data.filter(d => ['menunggu-mitra-lain', 'menunggu-sekretariat', 'menunggu-rektor', 'siap-dikirim'].includes(d.statusTandaTangan)).length;

  // Daftar Kegiatan Unik untuk Filter
  const kegiatanList = Array.from(new Set(data.map(d => d.namaKegiatan)));

  // Filter Data
  const filtered = data.filter(d => {
    const q = search.toLowerCase();
    const matchSearch =
      d.namaKegiatan.toLowerCase().includes(q) ||
      (d.template || '').toLowerCase().includes(q) ||
      d.mitra.toLowerCase().includes(q) ||
      (d.nomorSK || '').toLowerCase().includes(q);
    const matchJenis    = filterJenis    ? d.jenis === filterJenis : true;
    const matchKegiatan = filterKegiatan ? d.namaKegiatan === filterKegiatan : true;
    const matchStatus   = filterStatus   ? d.statusTandaTangan === filterStatus : true;
    const matchTanggal  = inPeriode(d.isoTanggal, filterTanggal);
    return matchSearch && matchJenis && matchKegiatan && matchStatus && matchTanggal;
  });
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const resetFilter = () => {
    setSearch('');
    setFilterJenis('');
    setFilterKegiatan('');
    setFilterStatus('');
    setFilterTanggal('');
  };

  const handleBukaDetail = (item) => {
    setSelectedId(item.id);
    setViewMode('detail');
  };

  // Konfirmasi dan Pembubuhan TTE — dipanggil dari view 'sign'
  const handleProsesTTE = async () => {
    if (!signPin || signPin.length !== 6) {
      setSignPinError('PIN harus 6 digit');
      return;
    }
    if (canvasRef.current?.isEmpty()) {
      setSignPinError('Harap gambar tanda tangan terlebih dahulu');
      return;
    }
    const namaTtd = penandatangan.nama.replace(/\s+/g, ' ').trim();
    const jabatanTtd = penandatangan.jabatan.replace(/\s+/g, ' ').trim();
    if (namaTtd.length < 3) {
      setSignPinError('Isi nama penandatangan (minimal 3 karakter)');
      return;
    }
    if (jabatanTtd.length < 3) {
      setSignPinError('Isi jabatan penandatangan (minimal 3 karakter)');
      return;
    }
    // PIN diverifikasi server; status lanjut ke Rektor atau langsung terbit
    // Status berikutnya ditentukan server: menunggu mitra lain, siap diterbitkan, atau ke Sekretariat
    let hasil;
    try {
      const raw = canvasRef.current?.getDataURL();
      hasil = await certificatesApi.sign(selectedItem.id, signPin, (await potongTtd(raw).catch(() => null)) || raw, stampImg, posisiTtd, { namaPenandatangan: namaTtd, jabatanPenandatangan: jabatanTtd });
    } catch (err) {
      setSignPinError(err.message);
      return;
    }
    reload();

    const waktuSekarang = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' WIB';

    const newStatus = hasil?.statusTandaTangan || 'menunggu-sekretariat';

    setData((prev) =>
      prev.map((d) =>
        d.id === selectedItem.id
          ? {
              ...d,
              statusTandaTangan: newStatus,
              waktuTtdMitra: waktuSekarang,
              penandatanganMitra: hasil?.penandatanganMitra || namaTtd,
              jabatanMitra: hasil?.jabatanMitra || jabatanTtd,
              signatureImg: canvasRef.current?.getDataURL(),
            }
          : d
      )
    );

    // reset state sign
    canvasRef.current?.clear();
    setSignPin('');
    setSignPinError('');
    setStampImg(null);
    setSignPage(1);
    setViewMode('detail');

    showToast('Tanda tangan berhasil dibubuhkan. Berkas diteruskan ke Sekretariat Rektor.');
  };

  // Fungsi Pratinjau PDF Sertifikat Formal (contoh satu peserta dari batch)
  // Pratinjau PDF resmi: dibuat server dari template & tata letak yang sama dengan sertifikat terbit
  const [pdfOpen, setPdfOpen] = useState(false);
  const handlePratinjauPDF = () => setPdfOpen(true);

  // =========================================================================
  // TAMPILAN 2: DETAIL KEGIATAN BATCH & PROSES PENANDATANGANAN
  // =========================================================================
  if (viewMode === 'detail' && selectedItem) {
    return (
      <>
        <DetailView {...{ handlePratinjauPDF, setSignPinError, setSignPin, setSignPage, setTool, setViewMode, selectedItem, setStampImg, onTerbitkan: terbitkan, busyTerbit }} />
        {pdfOpen && (
          <PdfPreviewModal
            subtitle="Dibuat dengan data contoh — tampilannya sama dengan sertifikat yang nanti diterbitkan."
            load={() => certificatesApi.submissionPreview(selectedItem.id)}
            onClose={() => setPdfOpen(false)}
          />
        )}
      </>
    );
  }

  // =========================================================================
  // TAMPILAN 3: HALAMAN TANDA TANGAN TEMPLATE (canvas + tools + PIN)
  // =========================================================================
  if (viewMode === 'sign' && selectedItem) {
    return <SignView {...{ color, setSignPin, setLineWidth, signPinError, setTool, selectedItem, tool, canvasRef, handleProsesTTE, signPin, lineWidth, setColor, stampImg, signPage, setSignPage, setViewMode, setStampImg, posisiTtd, setPosisiTtd, currentMitra, penandatangan, setPenandatangan }} />;
  }

  // =========================================================================
  // TAMPILAN 1: HALAMAN DAFTAR SERTIFIKAT TTE (DEFAULT)
  // =========================================================================
  return (
    <div className="mitra-stack">

      {/* Header Halaman Sesuai Desain */}
      <div className="mitra-list-header">
        <div className="mitra-intro">
          <h2 className="ix-f185995">Tanda Tangan</h2>
          <p>Kelola proses penandatanganan sertifikat kegiatan yang menjadi kewenangan Mitra.</p>
        </div>
      </div>

      {/* Ringkasan Statistik (3 Cards dengan Ikon Formal) */}
      <div className="mitra-stats-grid">
        <div className="mitra-stat-box tone-kuning">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Menunggu TTD</p>
            <div className="mitra-stat-icon ix-347542b" >
              <Clock size={18} />
            </div>
          </div>
          <p className="mitra-stat-val ix-b3a24dc" >{countMenungguTtd}</p>
        </div>

        <div className="mitra-stat-box tone-hijau">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Sudah Ditandatangani</p>
            <div className="mitra-stat-icon ix-d21faf7" >
              <CheckCircle2 size={18} />
            </div>
          </div>
          <p className="mitra-stat-val ix-71d61ad" >{countSudahTtd}</p>
        </div>

        <div className="mitra-stat-box tone-biru">
          <div className="mitra-stat-top">
            <p className="mitra-stat-title">Diproses UNAND</p>
            <div className="mitra-stat-icon ix-950cb80" >
              <Building2 size={18} />
            </div>
          </div>
          <p className="mitra-stat-val ix-2e57c29" >{countMenungguRektor}</p>
        </div>
      </div>

      {/* ── BAGIAN DAFTAR SERTIFIKAT & FILTER ── */}
      <div className="ix-5007bfb">
        <h3 className="ix-a6e47fb">
          Daftar Kegiatan Sertifikat
        </h3>

        {/* Filter Bar */}
        <div className="mitra-filterbar">
          {/* Pencarian */}
          <label className="mitra-searchbox">
            <Search size={18} />
            <input
              type="search"
              placeholder="Cari nama kegiatan atau mitra..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </label>

          {/* Filter Jenis Kegiatan */}
          <Select
            value={filterJenis}
            onChange={e => setFilterJenis(e.target.value)}
          >
            <option value="">Semua jenis</option>
            <option value="Workshop">Workshop</option>
            <option value="Seminar">Seminar</option>
            <option value="Kuliah Umum">Kuliah Umum</option>
          </Select>

          {/* Filter Nama Kegiatan */}
          <Select
            value={filterKegiatan}
            onChange={e => setFilterKegiatan(e.target.value)}
            className="ix-ecb8243"
          >
            <option value="">Semua kegiatan</option>
            {kegiatanList.map(k => (
              <option key={k} value={k}>{k}</option>
            ))}
          </Select>

          {/* Filter Status Tanda Tangan */}
          <Select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            <option value="menunggu-ttd">Menunggu TTD</option>
            <option value="menunggu-mitra-lain">Menunggu TTD Mitra Lain</option>
            <option value="menunggu-sekretariat">Di Sekretariat Rektor</option>
            <option value="menunggu-rektor">Menunggu Rektor</option>
            <option value="siap-dikirim">Siap Dikirim</option>
            <option value="diterbitkan">Terkirim ke Peserta</option>
          </Select>

          {/* Filter Periode */}
          <Select className="filter-select ix-79f72d2" value={filterTanggal} onChange={e => setFilterTanggal(e.target.value)} aria-label="Filter periode">
            {PERIODE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>

          {(search || filterJenis || filterKegiatan || filterStatus || filterTanggal) && (
            <button type="button" className="mitra-btn mitra-btn--secondary ix-20b3fd9" onClick={resetFilter}
              
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* ── TABEL DAFTAR KEGIATAN SERTIFIKAT (PER BATCH KEGIATAN) ── */}
      <div className="mitra-table-card">
        <table className="mitra-table">
          <thead>
            <tr>
              <th>Kegiatan</th>
              <th>Sumber</th>
              <th>Sertifikat</th>
              <th>Status Tanda Tangan</th>
              <th>Tanggal Pengajuan</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6}>
                  <div className="mitra-empty">
                    <SearchX size={36} />
                    <p>Tidak ada kegiatan yang cocok dengan filter pencarian.</p>
                  </div>
                </td>
              </tr>
            ) : (
              pg_filtered.map(item => {
                const cfg = statusConfig[item.statusTandaTangan] ?? statusConfig['menunggu-ttd'];
                return (
                  <tr key={item.id}>
                    <td>
                      <SelNama nama={item.namaKegiatan} ikon={FileBadge} sub={[item.jenis, item.mitra].filter(Boolean).join(' · ')} onClick={() => handleBukaDetail(item)}>
                        <span className="tr-nama-sub" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <FileText size={12} aria-hidden="true" /> {item.template && item.template !== '-' ? item.template : 'Template belum dipilih'}
                        </span>
                      </SelNama>
                    </td>
                    <td><Chip tone={item.sumber === 'UNAND' ? 'hijau' : 'biru'}>{item.sumber}</Chip></td>
                    <td><span className="tr-angka">{item.jumlahSertifikat}<small>lembar</small></span></td>
                    <td><span className={cfg.className}>{cfg.label}</span></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{item.tanggalPengajuan}</td>
                    <td>
                      <button type="button" className="table-action-link" onClick={() => handleBukaDetail(item)}>
                        <Eye size={14} /> Detail
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
          {pager_filtered}
      </div>
    </div>
  );
}
