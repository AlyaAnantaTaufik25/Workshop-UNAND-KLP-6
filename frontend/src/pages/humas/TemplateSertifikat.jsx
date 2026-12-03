import { useState } from 'react';
import { Search, Plus, Eye, Pencil, Trash2, Inbox, Send, Handshake } from 'lucide-react';
import useApi from '../../hooks/useApi';
import { certificatesApi, workshopsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { usePagination, IconAction } from '../../components/Pagination';
import { dialog, toast } from '../../components/Dialog';
import TemplateForm from '../../components/TemplateForm';
import PdfPreviewModal from '../../components/PdfPreviewModal';
import '../../components/template-form.css';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';

// Status pengajuan template kegiatan UNAND ke Sekretariat Rektor → Rektor
const pengajuanConfig = {
  draf:                   { label: 'Belum diajukan',         className: 'humas-badge humas-badge-draft' },
  'menunggu-sekretariat': { label: 'Diperiksa Sekretariat',  className: 'humas-badge humas-badge-berlangsung' },
  'ditolak-sekretariat':  { label: 'Ditolak Sekretariat',    className: 'humas-badge humas-badge-ditolak' },
  'menunggu-rektor':      { label: 'Menunggu TTD Rektor',    className: 'humas-badge humas-badge-berlangsung' },
  'siap-dikirim':         { label: 'Ditandatangani Rektor',  className: 'humas-badge humas-badge-publik' },
  diterbitkan:            { label: 'Terkirim ke peserta',    className: 'humas-badge humas-badge-selesai' },
};
const BISA_DIAJUKAN = ['draf', 'ditolak-sekretariat'];

/** Template boleh diajukan: kegiatan UNAND saja, sudah dipilih, dan belum/ditolak diajukan */
const bisaAjukan = t => Boolean(t.workshopId) && !t.kegiatanMitra
  && (!t.pengajuan || BISA_DIAJUKAN.includes(t.pengajuan.status));

/** Template kegiatan bermitra: dikirim ke mitra terkait (tanda tangan pimpinan mitra), sekali sebelum ditandatangani */
const bisaKirimMitra = t => Boolean(t.workshopId) && t.kegiatanMitra && !t.sudahDitandatangani
  && (!t.pengajuan || t.pengajuan.status === 'menunggu-mitra')
  && !(t.dikirimMitraAt && t.pengajuan?.templateIni);

const statusConfig = {
  'dapat-dipakai': { label: 'Dapat dipakai',  className: 'humas-badge humas-badge-publik' },
  'dipakai':       { label: 'Dipakai',       className: 'humas-badge humas-badge-berlangsung' },
  'diterbitkan':   { label: 'Diterbitkan',   className: 'humas-badge humas-badge-selesai' },
};

export default function TemplateSertifikat() {
  // Template milik UNAND (bukan desain bawaan pustaka)
  const { data: templateData, loading, error, reload } = useApi(() => certificatesApi.templates({ library: 0 }), [], []);
  const templates = templateData || [];
  const { data: workshopData = [] } = useApi(() => workshopsApi.list(), []);
  const kegiatanOptions = (workshopData || []).map(w => w.nama);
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
    id: t.id, nama: t.nama, kegiatanTerkait: t.kegiatanTerkait,
    nomorMode: t.nomorMode || 'urut', nomorFormat: t.nomorFormat || '', nomorAwal: t.nomorAwal || 1,
    berkasSaatIni: t.berkasNama || `${t.nama}.pdf`,
    tataLetak: t.tataLetak || null,
  });
  const simpanForm = async (body) => {
    if (formTarget?.id) await certificatesApi.updateTemplate(formTarget.id, body);
    else await certificatesApi.createTemplate({ ...body, penerbit: 'UNAND' });
    toast(formTarget?.id ? 'Perubahan template berhasil disimpan.' : 'Template sertifikat berhasil ditambahkan.');
    setFormTarget(null);
    await reload();
  };

  const handleAjukan = async (t) => {
    const ulang = t.pengajuan?.status === 'ditolak-sekretariat';
    const ok = await dialog.confirm({
      title: ulang ? 'Ajukan ulang template?' : 'Ajukan template ke Sekretariat Rektor?',
      message: `Template "${t.nama}" untuk kegiatan "${t.kegiatanTerkait}" akan diperiksa Sekretariat Rektor. `
        + 'Bila diterima, sertifikat diteruskan ke Rektor untuk ditandatangani. Selama diperiksa, template tidak dapat diedit.',
      confirmText: ulang ? 'Ajukan Ulang' : 'Ajukan',
    });
    if (!ok) return;
    if (await run(() => certificatesApi.ajukanTemplate(t.id))) toast('Template diajukan ke Sekretariat Rektor.');
  };

  const handleKirimMitra = async (t) => {
    const ok = await dialog.confirm({
      title: 'Kirim template ke mitra terkait?',
      message: `Template "${t.nama}" dipakai untuk sertifikat kegiatan "${t.kegiatanTerkait}". Permintaan tanda tangan akan masuk ke akun mitra penyelenggara kegiatan tersebut. Setelah ditandatangani, template tidak dapat diubah.`,
      confirmText: 'Kirim ke Mitra',
    });
    if (!ok) return;
    if (await run(() => certificatesApi.kirimTemplateKeMitra(t.id))) toast('Template dikirim. Permintaan tanda tangan masuk ke akun mitra terkait.');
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
        kegiatanOptions={kegiatanOptions}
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
            <h2 className="humas-section-title">Template Sertifikat</h2>
            <p className="humas-section-sub">Kelola template sertifikat sumber UNAND. Kegiatan UNAND saja: ajukan ke Sekretariat Rektor untuk ditandatangani Rektor. Kegiatan bermitra: kirim ke mitra terkait untuk ditandatangani pimpinan mitra.</p>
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
                <th>KEGIATAN TERKAIT</th>
                <th>PENERBIT</th>
                <th>STATUS PENGGUNAAN</th>
                <th>PENGAJUAN</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada template sertifikat.</div></div></td>
                </tr>
              ) : (
                pg_filtered.map(t => {
                  const cfg = statusConfig[t.status] ?? statusConfig['dapat-dipakai'];
                  const locked = t.status === 'dipakai' || t.status === 'diterbitkan';
                  return (
                    <tr key={t.id}>
                      <td>
                        <span
                          className="table-name-bold humas-link"
                          style={{ cursor: 'pointer' }}
                          onClick={() => setPreviewTemplate(t)}
                        >
                          {t.nama}
                        </span>
                      </td>
                      <td>
                        <span className="humas-link" style={{ fontSize: '13px' }}>
                          {t.kegiatanTerkait}
                        </span>
                      </td>
                      <td>{t.penerbit}</td>
                      <td>
                        <span className={cfg.className}>● {cfg.label}</span>
                      </td>
                      <td>
                        {(() => {
                          if (!t.workshopId) return <span style={{ fontSize: 12, color: '#64748b' }}>Pilih kegiatan dulu</span>;
                          if (t.kegiatanMitra) {
                            const p = t.pengajuan;
                            // Alur tanda tangan kegiatan ini sudah berjalan (mis. dengan template mitra) → tampilkan statusnya
                            if (p && p.status !== 'menunggu-mitra' && !t.dikirimMitraAt) {
                              return <span className="humas-badge humas-badge-selesai">● {p.templateIni ? p.statusLabel : 'Memakai template lain'}</span>;
                            }
                            if (!t.dikirimMitraAt || !p?.templateIni) return <span className={pengajuanConfig.draf.className}>● Belum dikirim ke mitra</span>;
                            return (
                              <>
                                <span className={p.status === 'menunggu-mitra' ? 'humas-badge humas-badge-berlangsung' : 'humas-badge humas-badge-publik'}>● {p.status === 'menunggu-mitra' ? 'Menunggu TTD Mitra' : p.statusLabel}</span>
                                <div className="ui-cell-muted" style={{ fontSize: 11.5, marginTop: 3 }}>Dikirim {t.dikirimMitraAt}</div>
                              </>
                            );
                          }
                          const p = t.pengajuan;
                          if (!p || p.status === 'draf') return <span className={pengajuanConfig.draf.className}>● {pengajuanConfig.draf.label}</span>;
                          // Pengajuan kegiatan ini memakai template lain
                          if (!p.templateIni && !BISA_DIAJUKAN.includes(p.status)) return <span style={{ fontSize: 12, color: '#64748b' }}>Diajukan dengan template lain</span>;
                          const pc = pengajuanConfig[p.status] || { label: p.statusLabel, className: 'humas-badge humas-badge-selesai' };
                          return (
                            <>
                              <span className={pc.className}>● {pc.label}</span>
                              {p.status === 'ditolak-sekretariat' && p.catatanTolak && (
                                <div className="humas-catatan-tolak"><b>Catatan:</b> {p.catatanTolak}</div>
                              )}
                            </>
                          );
                        })()}
                      </td>
                      <td>
                        <div className="ui-row-actions">
                          {bisaKirimMitra(t) && (
                            <IconAction icon={Handshake} label="Kirim ke mitra terkait" onClick={() => handleKirimMitra(t)} />
                          )}
                          {bisaAjukan(t) && (
                            <IconAction
                              icon={Send}
                              label={t.pengajuan?.status === 'ditolak-sekretariat' ? 'Ajukan ulang ke Sekretariat Rektor' : 'Ajukan ke Sekretariat Rektor'}
                              onClick={() => handleAjukan(t)}
                            />
                          )}
                          <IconAction icon={Eye} label="Lihat detail" onClick={() => setPreviewTemplate(t)} />
                          {!locked && (
                            <IconAction icon={Pencil} label="Edit" onClick={() => bukaEdit(t)} />
                          )}
                          {!locked && (
                            <IconAction icon={Trash2} label="Hapus" tone="danger" onClick={() => handleHapus(t.id)} />
                          )}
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
        <p className="tf-footnote">Template yang sedang diajukan, sudah ditandatangani, atau diterbitkan tidak dapat diedit maupun dihapus. Bila Sekretariat Rektor menolak, perbaiki template sesuai catatan lalu ajukan ulang.</p>
      </div>

      {/* ─── PRATINJAU: PDF dari server ─── */}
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
