import { useState } from 'react';
import { Search, Plus, Eye, Pencil, Trash2, Inbox, Move, CalendarCheck, FileBadge } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { certificatesApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { usePagination, IconAction } from '../../components/Pagination';
import { dialog, toast } from '../../components/Dialog';
import TemplateForm from '../../components/TemplateForm';
import { pakaiSetelahDibuat } from '../../utils/pakaiTemplate';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import AturPosisiTemplate from '../../components/AturPosisiTemplate';
import PakaiTemplateModal from '../../components/PakaiTemplateModal';
import PemakaianTemplate from '../../components/PemakaianTemplate';
import { aksiTemplate } from '../../utils/templateAksi';
import '../../components/template-form.css';
import Select from '../../components/Select';
import { Chip, SelNama } from '../../components/SelTabel';
import useUrlState from '../../hooks/useUrlState';

const statusConfig = {
  'dapat-dipakai': { label: 'Dapat dipakai',  className: 'humas-badge humas-badge-publik' },
  'dipakai':       { label: 'Dipakai',       className: 'humas-badge humas-badge-berlangsung' },
  'diterbitkan':   { label: 'Diterbitkan',   className: 'humas-badge humas-badge-selesai' },
};

export default function TemplateSertifikat() {
  // Template milik UNAND (bukan desain bawaan pustaka)
  const { data: templateData, loading, error, reload } = useApi(() => certificatesApi.templates({ library: 0 }), [], []);
  const templates = templateData || [];
  const [actionError, setActionError] = useState('');
  const run = async fn => {
    try { await fn(); setActionError(''); await reload(); return true; }
    catch (err) { setActionError(err.message); return false; }
  };
  const [search, setSearch] = useUrlState('q');
  const [filterStatus, setFilterStatus] = useUrlState('status');

  // Form tambah / edit (halaman penuh, sama dengan Mitra)
  const [formTarget, setFormTarget] = useState(null); // null = daftar · {} = tambah · {id,…} = edit

  // Modal Pratinjau
  const [previewTemplate, setPreviewTemplate] = useState(null);
  const [posisiTarget, setPosisiTarget] = useState(null);
  const [pakaiTarget, setPakaiTarget] = useState(null);


  const filtered = templates.filter(t => {
    const q = search.toLowerCase();
    const matchSearch =
      t.nama.toLowerCase().includes(q) ||
      (t.kegiatanTerkait && t.kegiatanTerkait.toLowerCase().includes(q));
    const matchStatus = filterStatus ? t.status === filterStatus : true;
    return matchSearch && matchStatus;
  });
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const bukaEdit = (t) => setFormTarget({
    id: t.id, nama: t.nama,
    nomorMode: t.nomorMode || 'urut', nomorFormat: t.nomorFormat || '', nomorAwal: t.nomorAwal || 1,
    berkasSaatIni: t.berkasNama || `${t.nama}.pdf`,
    tataLetak: t.tataLetak || null,
  });
  const simpanForm = async (body, { workshopId } = {}) => {
    if (formTarget?.id) {
      await certificatesApi.updateTemplate(formTarget.id, body);
      toast('Perubahan template berhasil disimpan.');
    } else {
      const t = await certificatesApi.createTemplate({ ...body, penerbit: 'UNAND' });
      await pakaiSetelahDibuat(t, workshopId);
    }
    setFormTarget(null);
    await reload();
  };

  const handleHapus = async (id) => {
    if (await dialog.confirm({ title: 'Hapus template?', message: 'Template sertifikat ini akan dihapus permanen.', confirmText: 'Hapus Template', tone: 'danger' })) await run(() => certificatesApi.deleteTemplate(id));
  };

  if (formTarget) {
    return (
      <TemplateForm
        key={formTarget.id || 'baru'}
        initial={formTarget}
        penerbit="UNAND"
        aturNomor={false}
        onSubmit={simpanForm}
        onCancel={() => setFormTarget(null)}
      />
    );
  }

  return (
    <>
      <div className="humas-list-page">
        <ErrorNotice error={error} onRetry={reload} />
        {actionError && <ErrorNotice error={{ message: actionError }} />}
        {loading && !templates.length && <PageLoader />}
        {/* Header bar dengan notifikasi dan tombol aksi kanan atas */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <h2 className="humas-section-title">Kelola Template</h2>
            <p className="humas-section-sub">Satu template hanya untuk satu kegiatan. Pakai template setelah kegiatan selesai: kegiatan UNAND langsung diajukan ke Sekretariat Rektor, kegiatan bermitra dikirim ke mitra untuk ditandatangani pimpinannya.</p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <button className="humas-tambah-btn" onClick={() => setFormTarget({})}>
              <Plus size={15} /> Tambah Template
            </button>
          </div>
        </div>

        {/* Filter bar */}
        <div className="filter-bar" style={{ marginBottom: 16 }}>
          <div className="search-wrap" style={{ flex: 1 }}>
            <Search size={15} className="search-icon" />
            <input
              className="search-input"
              placeholder="Cari nama template atau k..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="filter-select"
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            <option value="dapat-dipakai">Dapat dipakai</option>
            <option value="dipakai">Dipakai</option>
            <option value="diterbitkan">Diterbitkan</option>
          </Select>
        </div>

        {/* Table */}
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>NAMA TEMPLATE</th>
                <th>DIPAKAI UNTUK KEGIATAN</th>
                <th>PENERBIT</th>
                <th>STATUS</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada template sertifikat.</div></div></td>
                </tr>
              ) : (
                pg_filtered.map(t => {
                  const cfg = statusConfig[t.status] ?? statusConfig['dapat-dipakai'];
                  const aksi = aksiTemplate(t);
                  return (
                    <tr key={t.id}>
                      <td>
                        <SelNama nama={t.nama} ikon={FileBadge} onClick={() => setPreviewTemplate(t)} />
                      </td>
                      <td><PemakaianTemplate pemakaian={t.pemakaian} judul={t.nama} /></td>
                      <td><Chip tone={t.penerbit === 'UNAND' ? 'hijau' : 'biru'}>{t.penerbit}</Chip></td>
                      <td><span className={cfg.className}>● {cfg.label}</span></td>
                      <td>
                        <div className="ui-row-actions">
                          <IconAction icon={CalendarCheck} label="Pakai untuk kegiatan (yang sudah selesai)" onClick={() => setPakaiTarget(t)} />
                          <IconAction icon={Eye} label="Lihat detail" onClick={() => setPreviewTemplate(t)} />
                          {aksi.bisaAturPosisi && <IconAction icon={Move} label="Atur posisi isian" onClick={() => setPosisiTarget(t)} />}
                          {aksi.bisaEdit && <IconAction icon={Pencil} label="Edit" onClick={() => bukaEdit(t)} />}
                          {aksi.bisaHapus && <IconAction icon={Trash2} label="Hapus" tone="danger" onClick={() => handleHapus(t.id)} />}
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

        {/* Footer note */}
        <p className="tf-footnote">Template yang sudah ditandatangani atau diterbitkan tidak dapat diedit (sertifikat yang terbit memakai desain ini), tetapi tetap bisa dipakai untuk kegiatan lain. Bila Sekretariat Rektor menolak, perbaiki template lalu pakai ulang untuk kegiatan tersebut.</p>
      </div>

      {/* ─── PRATINJAU: PDF dari server ─── */}
      {pakaiTarget && <PakaiTemplateModal template={pakaiTarget} peran="humas" onClose={() => setPakaiTarget(null)} onDone={reload} />}
      {posisiTarget && <AturPosisiTemplate template={posisiTarget} onClose={() => setPosisiTarget(null)} onSaved={reload} />}
      {previewTemplate && (
        <PdfPreviewModal
          title={`Pratinjau: ${previewTemplate.nama}`}
          subtitle={previewTemplate.hasBerkas === false
            ? 'Template ini belum memiliki berkas desain — pratinjau memakai desain bawaan sistem.'
            : 'Dibuat dengan data contoh dari berkas template & tata letak yang tersimpan — sama dengan sertifikat yang nanti terbit.'}
          load={() => certificatesApi.templatePreview(previewTemplate.id)}
          onClose={() => setPreviewTemplate(null)}
        />
      )}
    </>
  );
}
