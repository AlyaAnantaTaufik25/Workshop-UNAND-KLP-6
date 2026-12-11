import { useState } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  X,
  SearchX,
  AlertTriangle,
  Move,
  CalendarCheck,
  FileBadge,
  Building2,
} from 'lucide-react';
import { SelNama, Chip } from '../../components/SelTabel';
import { usePortalData } from '../../context/PortalData';
import { certificatesApi } from '../../api';
import { usePagination, IconAction } from '../../components/Pagination';
import { toast } from '../../components/Dialog';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import useOnChange from '../../hooks/useOnChange';
import TemplateForm from '../../components/TemplateForm';
import { pakaiSetelahDibuat } from '../../utils/pakaiTemplate';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import AturPosisiTemplate from '../../components/AturPosisiTemplate';
import PakaiTemplateModal from '../../components/PakaiTemplateModal';
import PemakaianTemplate from '../../components/PemakaianTemplate';
import { aksiTemplate } from '../../utils/templateAksi';
import '../../components/template-form.css';


const statusConfig = {
  'dapat-dipakai': { label: 'Dapat dipakai', className: 'mitra-badge-status mitra-badge-status--berlangsung' },
  'dipakai':       { label: 'Dipakai',       className: 'mitra-badge-status mitra-badge-status--dipakai' },
  'diterbitkan':   { label: 'Diterbitkan',   className: 'mitra-badge-status mitra-badge-status--gray' },
};

const defaultForm = { id: null, nama: '', berkas: null, berkasNama: '', nomorMode: 'urut', nomorFormat: '', nomorAwal: 1 };

export default function TemplateSertifikatMitra() {
  const { mitraTemplates, reload, currentMitra } = usePortalData();
  const [templates, setTemplates]       = useState(mitraTemplates);
  useOnChange(mitraTemplates, next => setTemplates(next));
  const [search, setSearch]             = useUrlState('q');
  const [filterStatus, setFilterStatus] = useUrlState('status');

  // View mode: 'list' atau 'form' (halaman form baru)
  const [viewMode, setViewMode]         = useState('list');
  const [isEdit, setIsEdit]             = useState(false);
  const [form, setForm]                 = useState(defaultForm);

  // Modal pratinjau & modal hapus kustom formal
  const [previewItem, setPreviewItem]   = useState(null);
  const [posisiTarget, setPosisiTarget] = useState(null);
  const [pakaiTarget, setPakaiTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);


  // Toast seragam (komponen Dialog global)
  const showToast = (msg) => toast(msg, { tone: /gagal|salah|tidak|ditolak/i.test(msg) ? 'error' : 'success' });

  const filtered = templates.filter(t => {
    const q = search.toLowerCase();
    const matchSearch =
      t.nama.toLowerCase().includes(q) ||
      t.kegiatanTerkait?.toLowerCase().includes(q);
    const matchStatus = filterStatus ? t.status === filterStatus : true;
    return matchSearch && matchStatus;
  });
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const handleBukaTambah = () => {
    setForm(defaultForm);
    setIsEdit(false);
    setViewMode('form');
  };

  const handleBukaEdit = (item) => {
    setForm({
      id: item.id,
      nama: item.nama,
      berkas: null,
      berkasNama: `${item.nama}.pdf`,
      nomorMode: item.nomorMode || 'urut', nomorFormat: item.nomorFormat || '', nomorAwal: item.nomorAwal || 1,
      tataLetak: item.tataLetak || null,
    });
    setIsEdit(true);
    setViewMode('form');
  };

  const simpanForm = async (body, { workshopId } = {}) => {
    if (isEdit && form.id) {
      await certificatesApi.updateTemplate(form.id, body);
      showToast('Perubahan template berhasil disimpan.');
    } else {
      const t = await certificatesApi.createTemplate(body);
      await pakaiSetelahDibuat(t, workshopId);
    }
    setViewMode('list');
    setForm(defaultForm);
    reload();
  };

  const handleConfirmHapus = async () => {
    if (deleteTarget) {
      try {
        await certificatesApi.deleteTemplate(deleteTarget.id);
      } catch (err) {
        showToast(err.message);
        setDeleteTarget(null);
        return;
      }
      reload();
      setTemplates(prev => prev.filter(t => t.id !== deleteTarget.id));
      showToast(`Template "${deleteTarget.nama}" berhasil dihapus.`);
      setDeleteTarget(null);
    }
  };

  // ── Form tambah / edit: komponen bersama (sama persis dengan Humas)
  if (viewMode === 'form') {
    return (
      <TemplateForm
        key={form.id || 'baru'}
        initial={{ ...form, berkasSaatIni: form.id ? form.berkasNama : '' }}
        penerbit={currentMitra?.instansi || 'Instansi mitra'}
        onSubmit={simpanForm}
        onCancel={() => setViewMode('list')}
      />
    );
  }


  // ── RENDER 2: HALAMAN DAFTAR UTAMA (TABEL TEMPLATE) ──
  return (
    <div className="mitra-stack">

      {/* Header */}
      <div className="mitra-list-header">
        <div className="mitra-intro">
          <h2>Kelola Template</h2>
          <p>Template sertifikat {currentMitra?.instansi || "instansi Anda"} — satu template hanya untuk satu kegiatan yang sudah selesai.</p>
        </div>
        <button className="mitra-btn" onClick={handleBukaTambah}>
          <Plus size={16} /> Tambah Template
        </button>
      </div>

      {/* Filter Bar */}
      <div className="mitra-filterbar">
        <label className="mitra-searchbox">
          <Search size={18} />
          <input
            type="search"
            placeholder="Cari nama template atau kegiatan..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
        <Select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Semua status</option>
          <option value="dapat-dipakai">Dapat dipakai</option>
          <option value="dipakai">Dipakai</option>
          <option value="diterbitkan">Diterbitkan</option>
        </Select>
      </div>

      {/* Table */}
      <div className="mitra-table-card">
        <table className="mitra-table">
          <thead>
            <tr>
              <th>Nama Template</th>
              <th>Dipakai untuk Kegiatan</th>
              <th>Penerbit</th>
              <th>Status Penggunaan</th>
              <th>Tindakan</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5}>
                  <div className="mitra-empty">
                    <SearchX size={36} />
                    <p>Belum ada template sertifikat yang cocok.</p>
                  </div>
                </td>
              </tr>
            ) : (
              pg_filtered.map(t => {
                const cfg = statusConfig[t.status] ?? statusConfig['dapat-dipakai'];
                const aksi = aksiTemplate(t);
                return (
                  <tr key={t.id}>
                    <td>
                      <SelNama nama={t.nama} ikon={FileBadge} onClick={() => setPreviewItem(t)} />
                    </td>
                    <td><PemakaianTemplate pemakaian={t.pemakaian} judul={t.nama} /></td>
                    <td><Chip tone="biru" ikon={Building2}>{t.penerbit}</Chip></td>
                    <td>
                      <span className={cfg.className}>
                        <i></i> {cfg.label}
                      </span>
                    </td>
                    <td>
                      <div className="ui-row-actions">
                        <IconAction icon={CalendarCheck} label="Pakai untuk kegiatan (yang sudah selesai)" onClick={() => setPakaiTarget(t)} />
                        <IconAction icon={Eye} label="Lihat detail" onClick={() => setPreviewItem(t)} />
                        {aksi.bisaAturPosisi && <IconAction icon={Move} label="Atur posisi isian" onClick={() => setPosisiTarget(t)} />}
                        <IconAction icon={Pencil} label={aksi.bisaEdit ? 'Edit' : 'Template sudah ditandatangani / diterbitkan'} disabled={!aksi.bisaEdit} onClick={() => handleBukaEdit(t)} />
                        <IconAction icon={Trash2} label={aksi.bisaHapus ? 'Hapus' : 'Template yang sedang dipakai tidak dapat dihapus'} tone="danger" disabled={!aksi.bisaHapus} onClick={() => setDeleteTarget(t)} />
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
      <p className="tf-footnote">Template masih dapat diedit selama belum ada tanda tangan atau belum diterbitkan. Template yang sedang dipakai di pengajuan aktif atau sudah diterbitkan tidak dapat dihapus.</p>

      {/* ── MODAL KONFIRMASI HAPUS FORMAL & ELEGAN ── */}
      {deleteTarget && (
        <div
          className="modal-overlay"
          onClick={() => setDeleteTarget(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(3px)',
            display: 'grid',
            placeItems: 'center',
            zIndex: 1050,
            padding: 16,
          }}
        >
          <div
            className="modal-box"
            style={{
              maxWidth: 480,
              width: '100%',
              background: '#FFFFFF',
              borderRadius: 12,
              border: '1px solid #E2E8F0',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
              overflow: 'hidden',
            }}
            onClick={e => e.stopPropagation()}
          >
            {/* Header Modal */}
            <div
              style={{
                padding: '20px 24px',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                borderBottom: '1px solid #F1F5F9',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    background: '#FEE2E2',
                    border: '1px solid #FECACA',
                    color: '#DC2626',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <AlertTriangle size={22} />
                </div>
                <div>
                  <h3 style={{ fontSize: 16.5, fontWeight: 700, color: '#111827', margin: 0 }}>
                    Hapus Template Sertifikat
                  </h3>
                  <p style={{ fontSize: 12.5, color: '#6B7280', margin: '3px 0 0 0' }}>
                    Konfirmasi penghapusan data berkas template resmi
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--gray-500, #6b7280)',
                  cursor: 'pointer',
                  padding: 4,
                  borderRadius: 6,
                }}
               aria-label="Tutup">
                <X size={18} />
              </button>
            </div>

            {/* Body Modal */}
            <div style={{ padding: '20px 24px' }}>
              <p style={{ fontSize: 13.5, color: '#374151', lineHeight: 1.6, margin: '0 0 16px 0' }}>
                Apakah Anda yakin ingin menghapus template sertifikat ini? Berkas desain dan konfigurasi yang telah dihapus tidak dapat dipulihkan kembali.
              </p>

              {/* Rincian Berkas yang akan dihapus */}
              <div
                style={{
                  background: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: 8,
                  padding: '12px 16px',
                  fontSize: 13,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748B', fontSize: 12 }}>Nama Template:</span>
                  <strong style={{ color: '#0F172A', textAlign: 'right' }}>{deleteTarget.nama}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: "#64748B", fontSize: 12 }}>Dipakai untuk:</span>
                  <span style={{ color: '#334155', textAlign: 'right' }}>{deleteTarget.kegiatanTerkait || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: '#64748B', fontSize: 12 }}>Instansi Penerbit:</span>
                  <span style={{ color: '#334155' }}>{deleteTarget.penerbit || currentMitra?.instansi || '-'}</span>
                </div>
              </div>

              <div
                style={{
                  marginTop: 14,
                  padding: '9px 12px',
                  background: '#FFFBEB',
                  border: '1px solid #FDE68A',
                  borderRadius: 6,
                  fontSize: 12,
                  color: '#92400E',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                }}
              >
                <span>⚠️</span>
                <span>Pastikan template tidak sedang terhubung pada kegiatan yang sertifikatnya sedang menunggu TTE.</span>
              </div>
            </div>

            {/* Footer Modal */}
            <div
              style={{
                padding: '16px 24px',
                background: '#F8FAFC',
                borderTop: '1px solid #E2E8F0',
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{
                  height: 38,
                  padding: '0 18px',
                  borderRadius: 8,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#334155',
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmHapus}
                style={{
                  height: 38,
                  padding: '0 18px',
                  borderRadius: 8,
                  border: 'none',
                  background: '#DC2626',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  boxShadow: '0 1px 3px rgba(220, 38, 38, 0.3)',
                }}
              >
                <Trash2 size={15} /> Ya, Hapus Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PRATINJAU: PDF dari server ── */}
      {pakaiTarget && <PakaiTemplateModal template={pakaiTarget} peran="mitra" onClose={() => setPakaiTarget(null)} onDone={reload} />}
      {posisiTarget && <AturPosisiTemplate template={posisiTarget} onClose={() => setPosisiTarget(null)} onSaved={reload} />}
      {previewItem && (
        <PdfPreviewModal
          title={`Pratinjau: ${previewItem.nama}`}
          subtitle={previewItem.hasBerkas === false
            ? 'Template ini belum memiliki berkas desain — pratinjau memakai desain bawaan sistem.'
            : 'Dibuat dengan data contoh dari berkas template & tata letak yang tersimpan — sama dengan sertifikat yang nanti terbit.'}
          load={() => certificatesApi.templatePreview(previewItem.id)}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </div>
  );
}
