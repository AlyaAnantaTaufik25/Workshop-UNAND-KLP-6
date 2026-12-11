import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Eye, Pencil, Trash2, X, Inbox, UserPlus, Building2, Landmark, GraduationCap } from 'lucide-react';
import useCrud from '../../hooks/useCrud';
import { partnersApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { usePagination, IconAction } from '../../components/Pagination';
import { dialog } from '../../components/Dialog';
import Select from '../../components/Select';
import BackButton from '../../components/BackButton';
import { Chip, SelNama } from '../../components/SelTabel';
import useUrlState from '../../hooks/useUrlState';

const defaultForm = { nama: '', jenis: 'Eksternal', penanggungJawab: '', emailPenanggungJawab: '', email: '', kontak: '' };

/** Daftar akun pengguna mitra yang terhubung ke instansi (dibuat di Kelola Pengguna) */
function DaftarAkun({ akun = [], ringkas = false }) {
  if (!akun.length) return <span className="ui-cell-muted">Belum ada akun</span>;
  return (
    <ul className="mitra-akun-list">
      {akun.map(a => (
        <li key={a.id}>
          <span className="mitra-akun-nama">{a.nama}</span>
          {a.utama && <Chip tone="hijau" title="Akun login email instansi">Akun instansi</Chip>}
          {a.status !== 'Aktif' && <Chip>Nonaktif</Chip>}
          {!ringkas && <span className="ui-cell-muted mitra-akun-email">{a.email}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Form instansi (tambah & edit memakai isian yang sama) */
function FormMitra({ form, set }) {
  return (
    <>
      <div className="modal-grid-2">
        <div className="form-group">
          <label className="form-label">Nama Instansi <span className="req">*</span></label>
          <input className="form-input" value={form.nama} onChange={e => set('nama', e.target.value)} placeholder="Nama instansi..." />
        </div>
        <div className="form-group">
          <label className="form-label">Jenis Mitra <span className="req">*</span></label>
          <Select className="form-input form-select" value={form.jenis} onChange={e => set('jenis', e.target.value)}>
            <option value="Eksternal">Eksternal</option>
            <option value="Internal">Internal</option>
            <option value="Fakultas">Fakultas (mitra fakultas UNAND)</option>
          </Select>
        </div>
      </div>
      <div className="modal-grid-2">
        <div className="form-group">
          <label className="form-label">Penanggung jawab mitra <span className="req">*</span></label>
          <input className="form-input" value={form.penanggungJawab} onChange={e => set('penanggungJawab', e.target.value)} placeholder="Nama lengkap..." />
        </div>
        <div className="form-group">
          <label className="form-label">Email penanggung jawab <span className="req">*</span></label>
          <input className="form-input" type="email" value={form.emailPenanggungJawab} onChange={e => set('emailPenanggungJawab', e.target.value)} placeholder="nama@instansi.com" />
        </div>
      </div>
      <small className="ui-cell-muted" style={{ fontSize: 11.5, marginTop: -8, display: 'block' }}>Penanggung jawab adalah orang yang dapat dihubungi Humas terkait kerja sama ini. Nama penandatangan sertifikat diatur oleh mitra sendiri saat menandatangani.</small>
      <div className="modal-grid-2">
        <div className="form-group">
          <label className="form-label">Email instansi <span className="req">*</span></label>
          <input className="form-input" type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="humas@instansi.com" />
        </div>
        <div className="form-group">
          <label className="form-label">Kontak</label>
          <input className="form-input" value={form.kontak} onChange={e => set('kontak', e.target.value)} placeholder="Nomor telepon..." />
        </div>
      </div>
      <p className="mitra-detail-note" style={{ margin: 0 }}>
        Email instansi otomatis menjadi <b>akun login mitra</b> (kata sandi awal <code>password123</code>, wajib diganti
        saat pertama masuk). Akun ini melekat pada instansi, jadi tetap bisa dipakai walau penanggung jawab
        berganti. Mengubah email instansi ikut mengubah email akun tersebut.
      </p>
    </>
  );
}

export default function KelolaMitra() {
  const navigate = useNavigate();
  const { items, loading, error, reload, actionError, create, update, remove } = useCrud(partnersApi);
  const mitra = items;
  const [search, setSearch]         = useUrlState('q');
  const [showModal, setShowModal]   = useState(false);
  const [detailMitra, setDetailMitra] = useState(null);
  const [editMitra, setEditMitra]   = useState(null);
  const [form, setForm]             = useState(defaultForm);

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
  const formLengkap = form.nama.trim() && form.jenis && form.penanggungJawab.trim()
    && emailOk(form.emailPenanggungJawab || '') && form.email.trim();

  const q = search.toLowerCase();
  const filtered = mitra.filter(m =>
    m.nama.toLowerCase().includes(q) ||
    (m.penanggungJawab || '').toLowerCase().includes(q) ||
    (m.akun || []).some(a => a.nama.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
  );
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  const handleBukaTambah = () => { setForm(defaultForm); setShowModal(true); };
  const handleBukaEdit = (item) => {
    setEditMitra(item);
    setForm({ nama: item.nama, jenis: item.jenis, penanggungJawab: item.penanggungJawab || item.akun?.[0]?.nama || '', emailPenanggungJawab: item.emailPenanggungJawab || '', email: item.email, kontak: item.kontak });
  };

  const handleSimpanTambah = async () => {
    if (!formLengkap) return;
    const hasil = await create(form);
    if (!hasil) return;
    setForm(defaultForm); setShowModal(false);
    await dialog.alert({
      title: 'Mitra & akun instansi dibuat',
      message: `Akun login mitra: ${form.email.trim().toLowerCase()} · kata sandi awal: ${hasil.kataSandiBawaan || 'password123'}. Sampaikan ke instansi; kata sandi wajib diganti saat pertama masuk.`,
    });
  };

  const handleSimpanEdit = async () => {
    if (!editMitra) return;
    if (await update(editMitra.id, form)) { setEditMitra(null); setForm(defaultForm); }
  };

  const handleHapus = async (m) => {
    const akun = (m.akun || []).length;
    const ok = await dialog.confirm({
      title: 'Hapus mitra?',
      message: `Data instansi mitra akan dihapus. Kegiatan yang terkait tetap ada tanpa mitra.${akun ? ` ${akun} akun mitra yang terhubung tidak akan bisa mengakses data instansi ini lagi.` : ''}`,
      confirmText: 'Hapus Mitra', tone: 'danger',
    });
    if (ok) await remove(m.id);
  };

  const modalForm = (title, onSave, onClose) => (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <p className="modal-header-crumb">WORKSHOP UNAND</p>
            <h2 className="modal-header-title">{title}</h2>
          </div>
          <button className="modal-close-btn" onClick={onClose} aria-label="Tutup"><X size={16} /></button>
        </div>
        <div className="modal-body" style={{ gap: 16 }}><FormMitra form={form} set={set} /></div>
        <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="modal-btn modal-btn-batal" onClick={onClose}>Batal</button>
          <button type="button" className="modal-btn modal-btn-publish" onClick={onSave} disabled={!formLengkap}>Simpan</button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div className="humas-list-page">
        <ErrorNotice error={error} onRetry={reload} />
        {actionError && <ErrorNotice error={{ message: actionError }} />}
        {loading && !items.length && <PageLoader />}

        <div className="humas-list-header">
          <div>
            <h2 className="humas-section-title">Kelola Mitra</h2>
            <p className="humas-section-sub">
              Instansi mitra dikaitkan dengan kegiatan dan akun pengguna mitra. Akun mitra hanya dapat mengakses data instansinya sendiri.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button type="button" className="ui-btn ui-btn--secondary" onClick={() => navigate('/humas/kelola-pengguna?role=Mitra')}>
              <UserPlus size={15} /> Kelola Akun Mitra
            </button>
            <button className="humas-tambah-btn" onClick={handleBukaTambah}>
              <Plus size={15} /> Tambah Mitra
            </button>
          </div>
        </div>

        <div className="filter-bar">
          <div className="search-wrap" style={{ flex: 1 }}>
            <Search size={15} className="search-icon" />
            <input className="search-input" placeholder="Cari instansi atau nama akun..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nama Instansi</th>
                <th>Jenis Mitra</th>
                <th>Penanggung Jawab (Akun Mitra)</th>
                <th>Kontak Instansi</th>
                <th>Kegiatan Terkait</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada mitra ditemukan.</div></div></td>
                </tr>
              )}
              {pg_filtered.map(m => (
                <tr key={m.id}>
                  <td>
                    <SelNama nama={m.nama} ikon={m.jenis === 'Internal' ? Landmark : m.jenis === 'Fakultas' ? GraduationCap : Building2} onClick={() => setDetailMitra(m)} />
                  </td>
                  <td><Chip tone={m.jenis === 'Internal' ? 'hijau' : m.jenis === 'Fakultas' ? 'ungu' : 'biru'}>{m.jenis}</Chip></td>
                  <td style={{ minWidth: 180 }}><DaftarAkun akun={m.akun} /></td>
                  <td style={{ fontSize: '12.5px' }}>
                    {m.email && <div>{m.email}</div>}
                    {m.kontak && <div className="ui-cell-muted ui-nowrap">{m.kontak}</div>}
                    {!m.email && !m.kontak && <span className="ui-cell-muted">-</span>}
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      {m.kegiatanTerkait.length === 0 && <span className="ui-cell-muted">Belum ada</span>}
                      {m.kegiatanTerkait.length > 2 && <span className="ui-cell-muted">{m.kegiatanTerkait.length} kegiatan, terbaru:</span>}
                      {m.kegiatanTerkait.slice(0, 2).map((kg, i) => (
                        <button key={i} className="humas-link"
                          style={{ fontSize: '12.5px', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                          onClick={() => navigate(`/humas/kelola-kegiatan?q=${encodeURIComponent(kg)}`)}>
                          {kg}
                        </button>
                      ))}
                    </div>
                  </td>
                  <td>
                    <div className="ui-row-actions">
                      <IconAction icon={Eye} label="Lihat detail" onClick={() => setDetailMitra(m)} />
                      <IconAction icon={Pencil} label="Edit" onClick={() => handleBukaEdit(m)} />
                      <IconAction icon={Trash2} label="Hapus" tone="danger" onClick={() => handleHapus(m)} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pager_filtered}
        </div>
      </div>

      {detailMitra && (
        <div className="modal-overlay" onClick={() => setDetailMitra(null)}>
          <div className="modal-box" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">{detailMitra.nama}</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setDetailMitra(null)} aria-label="Tutup"><X size={16} /></button>
            </div>

            <div className="modal-body" style={{ gap: 0, padding: '16px 24px' }}>
              <div className="mitra-detail-row">
                <span className="mitra-detail-label">Jenis Mitra</span>
                <span className="mitra-detail-value">{detailMitra.jenis}</span>
              </div>
              <div className="mitra-detail-row">
                <span className="mitra-detail-label">Penanggung jawab</span>
                <span className="mitra-detail-value">
                  {detailMitra.penanggungJawab || '-'}
                  {detailMitra.emailPenanggungJawab && <span className="ui-cell-muted" style={{ display: 'block', fontSize: 12 }}>{detailMitra.emailPenanggungJawab}</span>}
                </span>
              </div>
              <div className="mitra-detail-row">
                <span className="mitra-detail-label">Email instansi</span>
                <span className="mitra-detail-value">{detailMitra.email || '-'}</span>
              </div>
              <div className="mitra-detail-row">
                <span className="mitra-detail-label">Kontak</span>
                <span className="mitra-detail-value">{detailMitra.kontak || '-'}</span>
              </div>
              <div className="mitra-detail-row">
                <span className="mitra-detail-label">Akun mitra ({(detailMitra.akun || []).length})</span>
                <span className="mitra-detail-value"><DaftarAkun akun={detailMitra.akun} /></span>
              </div>
              <div className="mitra-detail-row" style={{ borderBottom: 'none' }}>
                <span className="mitra-detail-label">Kegiatan terkait</span>
                <span className="mitra-detail-value">{detailMitra.kegiatanTerkait.length} kegiatan</span>
              </div>
              <p className="mitra-detail-note">
                Akun-akun di atas hanya dapat mengakses kegiatan, presensi, dan sertifikat milik {detailMitra.nama}.
              </p>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 10 }}>
              <BackButton onClick={() => setDetailMitra(null)} label="Kembali ke Daftar" />
              <button type="button" className="modal-btn modal-btn-outline"
                onClick={() => navigate(`/humas/kelola-kegiatan?q=${encodeURIComponent(detailMitra.nama)}`)}>
                Lihat Kegiatan Terkait
              </button>
              <button type="button" className="modal-btn modal-btn-publish"
                onClick={() => { const t = detailMitra; setDetailMitra(null); handleBukaEdit(t); }}>
                Edit Data
              </button>
            </div>
          </div>
        </div>
      )}

      {editMitra && modalForm('Edit Mitra', handleSimpanEdit, () => setEditMitra(null))}
      {showModal && modalForm('Tambah Mitra', handleSimpanTambah, () => setShowModal(false))}
    </>
  );
}
