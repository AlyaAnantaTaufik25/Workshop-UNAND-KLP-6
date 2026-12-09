import { useState } from 'react';
import { Search, Plus, Pencil, X, UserX, UserCheck, Inbox, KeyRound, FileSpreadsheet, Building2 } from 'lucide-react';
import ImporPenggunaModal from './components/ImporPenggunaModal';
import { dialog } from '../../components/Dialog';
import useCrud from '../../hooks/useCrud';
import { usersApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import Pagination, { IconAction } from '../../components/Pagination';
import Select from '../../components/Select';
import useUrlState from '../../hooks/useUrlState';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import { cekNim } from '../../utils/nim';

const roleOptions = ['Peserta', 'Humas', 'Sekretariat Rektor', 'Mitra', 'Rektor'];
// Akun Humas hanya satu (akun institusi) — tidak bisa dipilih saat menambah/mengubah akun
// Akun mitra dibuat otomatis dari menu Mitra (email instansi) — tidak dibuat dari sini
const roleInputOptions = roleOptions.filter(r => r !== 'Humas' && r !== 'Mitra');
const defaultForm = { nama: '', email: '', nim: '', prodi: '', role: 'Peserta', status: 'Aktif', partnerId: '' };
// Peserta = mahasiswa UNAND → masuk memakai NIM 10 digit (Peraturan Rektor UNAND No. 14/2020 Pasal 10)
/** Identitas singkat untuk pesan konfirmasi: NIM untuk peserta, email untuk peran lain */
const identitas = p => (p.roleCode === 'peserta' && p.nim ? `NIM ${p.nim}` : p.email);
/** Nama tampilan: akun mitra memakai nama instansinya */
const namaAkun = p => (p.roleCode === 'mitra' && p.instansi ? p.instansi : p.nama);

export default function KelolaPengguna() {
  const [search, setSearchRaw]          = useUrlState('q');
  const [filterRole, setFilterRoleRaw]  = useUrlState('role');
  const [pageParam, setPage]            = useUrlState('page', '1');
  const page = Math.max(1, parseInt(pageParam, 10) || 1);
  const setSearch = v => { setSearchRaw(v); setPage('1'); };
  const setFilterRole = v => { setFilterRoleRaw(v); setPage('1'); };
  const q = useDebouncedValue(search, 300);
  // Pencarian, filter, dan pagination dilakukan di server
  const { data, loading, error, reload, actionError, create, update, run } = useCrud(
    usersApi, () => usersApi.list({ q: q || undefined, role: filterRole || undefined, page, limit: 10 }), [q, filterRole, page],
  );
  const pengguna = data?.items || [];
  const [showImpor, setShowImpor] = useState(false);
  const meta = data?.meta || { page: 1, pages: 1, total: 0, limit: 10 };
  const [showModal, setShowModal]       = useState(false);
  const [editPengguna, setEditPengguna] = useState(null);
  const [form, setForm]                 = useState(defaultForm);

  const set = (k, v) => setForm(prev => ({ ...prev, [k]: v }));
  const isPeserta = form.role === 'Peserta';
  const nimError = cekNim(form.nim);
  const nimValid = !nimError;
  const formValid = form.nama.trim() && form.role && form.status
    && (isPeserta ? nimValid : form.email.trim());
  const payload = () => {
    const { nim, prodi, ...rest } = form;
    return isPeserta
      ? { ...rest, email: form.email.trim(), nim: nim.trim(), prodi: prodi.trim(), partnerId: null }
      : { ...rest, partnerId: null };
  };

  // Isian identitas: peserta → NIM (wajib) + email opsional + prodi; peran lain → email (wajib)
  const isianIdentitas = isPeserta ? (
        <div className="form-group">
          <label className="form-label">NIM <span className="req">*</span></label>
          <input
            className="form-input"
            inputMode="numeric"
            maxLength={10}
            value={form.nim}
            onChange={e => set('nim', e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="mis. 2311522008"
            aria-invalid={form.nim !== '' && !nimValid}
          />
          {form.nim !== '' && nimError && <span className="form-hint" style={{ color: 'var(--danger, #b42318)' }}>{nimError}.</span>}
        </div>
      ) : (
        <div className="form-group">
          <label className="form-label">Email <span className="req">*</span></label>
          <input
            className="form-input"
            type="email"
            value={form.email}
            onChange={e => set('email', e.target.value)}
            placeholder="email@unand.ac.id"
          />
        </div>
      );
  const isianPeserta = isPeserta && (
    <div className="modal-grid-2">
      <div className="form-group">
        <label className="form-label">Email <span className="ui-cell-muted" style={{ fontWeight: 400 }}>(opsional)</span></label>
        <input className="form-input" type="email" value={form.email} onChange={e => set('email', e.target.value)} placeholder="untuk kontak, bukan untuk masuk" />
      </div>
      <div className="form-group">
        <label className="form-label">Program studi</label>
        <input className="form-input" value={form.prodi} onChange={e => set('prodi', e.target.value)} placeholder="mis. Sistem Informasi" />
      </div>
    </div>
  );

  const filtered = pengguna;
  const pg_filtered = pengguna;
  const pager_filtered = <Pagination page={meta.page} pages={meta.pages} total={meta.total} pageSize={meta.limit} onChange={n => setPage(String(n))} />;

  // Reset kata sandi ke bawaan; pengguna wajib membuat kata sandi baru saat masuk
  const handleResetSandi = async p => {
    const ok = await dialog.confirm({
      title: `Reset kata sandi ${namaAkun(p)}?`,
      message: 'Kata sandi akan dikembalikan ke bawaan "password123". Saat masuk, pengguna wajib membuat kata sandi baru.',
      confirmText: 'Reset kata sandi',
      tone: 'warning',
    });
    if (!ok) return;
    if (await run(() => usersApi.resetPassword(p.id))) {
      dialog.alert({ title: 'Kata sandi direset', message: `Beritahu ${namaAkun(p)} (${identitas(p)}) untuk masuk dengan kata sandi bawaan "password123", lalu membuat kata sandi baru.`, tone: 'info' });
    }
  };

  const handleBukaTambah = () => {
    setForm(defaultForm);
    setShowModal(true);
  };

  const handleBukaEdit = (item) => {
    setEditPengguna(item);
    setForm({
      nama: item.nama,
      email: item.email || '',
      nim: item.nim || '',
      prodi: item.prodi || '',
      role: item.role,
      status: item.status,
      partnerId: item.partnerId ? String(item.partnerId) : '',
    });
  };

  // Akun baru memakai kata sandi awal "password123"
  const handleSimpanTambah = async () => {
    if (!formValid) return;
    if (await create(payload())) {
      setForm(defaultForm);
      setShowModal(false);
    }
  };

  const handleSimpanEdit = async () => {
    if (!editPengguna) return;
    if (editMitra) {
      // Akun mitra: hanya status akun yang diubah dari sini
      if (await update(editPengguna.id, { status: form.status })) { setEditPengguna(null); setForm(defaultForm); }
      return;
    }
    if (!formValid) return;
    if (await update(editPengguna.id, payload())) {
      setEditPengguna(null);
      setForm(defaultForm);
    }
  };

  const editMitra = editPengguna?.roleCode === 'mitra';

  const handleToggleStatus = async (id) => {
    const p = pengguna.find(item => item.id === id);
    if (!p) return;
    const nonaktifkan = p.status === 'Aktif';
    const ok = await dialog.confirm(nonaktifkan
      ? { title: 'Nonaktifkan akun?', message: `${namaAkun(p)} (${identitas(p)}) tidak akan bisa masuk sampai akunnya diaktifkan kembali.`, confirmText: 'Nonaktifkan', tone: 'danger' }
      : { title: 'Aktifkan akun?', message: `${namaAkun(p)} (${identitas(p)}) akan bisa masuk kembali.`, confirmText: 'Aktifkan' });
    if (!ok) return;
    await run(() => usersApi.setStatus(id, nonaktifkan ? 'Nonaktif' : 'Aktif'));
  };

  return (
    <>
      <div className="humas-list-page">
        <ErrorNotice error={error} onRetry={reload} />
        {actionError && <ErrorNotice error={{ message: actionError }} />}
        {loading && !data && <PageLoader />}

        {/* Header + actions */}
        <div className="humas-list-header">
          <div>
            <h2 className="humas-section-title">Kelola Pengguna</h2>
            <p className="humas-section-sub">
              Pengelolaan akun oleh Humas, terpisah dari profil pribadi.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <button type="button" className="ui-btn ui-btn--secondary" onClick={() => setShowImpor(true)}>
                <FileSpreadsheet size={15} /> Impor dari Excel
              </button>
              <button className="humas-tambah-btn" onClick={handleBukaTambah}>
                <Plus size={15} /> Tambah Akun
              </button>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="filter-bar">
          <div className="search-wrap" style={{ flex: 1 }}>
            <Search size={15} className="search-icon" />
            <input
              className="search-input"
              placeholder="Cari nama, email, atau NIM..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <Select className="filter-select" value={filterRole} onChange={e => setFilterRole(e.target.value)}>
            <option value="">Semua role</option>
            {roleOptions.map(r => <option key={r}>{r}</option>)}
          </Select>
        </div>

        {/* Table */}
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>Nama Pengguna</th>
                <th>Email / NIM</th>
                <th>Role</th>
                <th>Status Akun</th>
                <th>Tindakan</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={5} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Tidak ada pengguna ditemukan.</div></div></td>
                </tr>
              )}
              {pg_filtered.map(p => (
                <tr key={p.id}>
                  <td>
                    {/* Akun mitra = akun instansi; nama orangnya adalah penanggung jawab */}
                    {p.roleCode === 'mitra' ? (
                      <>
                        <span className="table-name-bold">{p.instansi || p.nama}</span>
                        <div className="ui-cell-muted">PJ: {p.penanggungJawab || p.nama}</div>
                      </>
                    ) : <span className="table-name-bold">{p.nama}</span>}
                  </td>
                  <td style={{ color: 'var(--gray-500)', fontSize: '13px' }}>
                    {p.roleCode === 'peserta'
                      ? <><span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--gray-700)', fontWeight: 600 }}>NIM {p.nim || '—'}</span>{p.prodi && <div className="ui-cell-muted">{p.prodi}</div>}</>
                      : p.email}
                  </td>
                  <td>
                    {p.role}
                    {p.roleCode === 'mitra' && !p.instansi && (
                      <div className="ui-cell-muted pengguna-instansi is-missing">
                        <Building2 size={12} aria-hidden="true" /> Belum terhubung ke instansi
                      </div>
                    )}
                  </td>
                  <td>
                    <span className={p.status === 'Aktif'
                      ? 'humas-badge humas-badge-publik'
                      : 'humas-badge humas-badge-selesai'
                    }>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    {/* Akun Humas (administrator) tidak dapat diubah dari sini — kelola lewat menu Profil */}
                    {p.roleCode === 'humas' ? (
                      <span className="ui-cell-muted" title="Akun administrator dikelola lewat menu Profil">—</span>
                    ) : (
                      <div className="ui-row-actions">
                        <IconAction icon={Pencil} label="Edit" onClick={() => handleBukaEdit(p)} />
                        <IconAction icon={KeyRound} label="Reset kata sandi" onClick={() => handleResetSandi(p)} />
                        <IconAction icon={p.status === 'Aktif' ? UserX : UserCheck} label={p.status === 'Aktif' ? 'Nonaktifkan akun' : 'Aktifkan akun'} tone={p.status === 'Aktif' ? 'danger' : 'default'} onClick={() => handleToggleStatus(p.id)} />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pager_filtered}
        </div>
      </div>

      {/* ── Modal Edit Akun (Sesuai Gambar 2) ── */}
      {editPengguna && (
        <div className="modal-overlay" onClick={() => setEditPengguna(null)}>
          <div className="modal-box" style={{ maxWidth: 540 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">Edit Akun</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setEditPengguna(null)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ gap: 14 }}>
              {editMitra ? (
                <>
                  <div className="pengguna-mitra-ringkas">
                    <div><span>Akun instansi</span><strong>{editPengguna.instansi || '—'}</strong></div>
                    <div><span>Penanggung jawab</span><strong>{editPengguna.penanggungJawab || editPengguna.nama}</strong></div>
                    {editPengguna.emailPenanggungJawab && <div><span>Email penanggung jawab</span><strong>{editPengguna.emailPenanggungJawab}</strong></div>}
                    <div><span>Email login</span><strong>{editPengguna.email}</strong></div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Status akun <span className="req">*</span></label>
                    <Select className="form-input form-select" value={form.status} onChange={e => set('status', e.target.value)}>
                      <option value="Aktif">Aktif</option>
                      <option value="Nonaktif">Nonaktif</option>
                    </Select>
                    <span className="form-hint">Nama instansi, penanggung jawab, dan email akun mitra diubah di menu <b>Mitra</b>.</span>
                  </div>
                </>
              ) : (<>
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Nama pengguna <span className="req">*</span></label>
                  <input
                    className="form-input"
                    value={form.nama}
                    onChange={e => set('nama', e.target.value)}
                  />
                </div>
                {isianIdentitas}
              </div>
              {isianPeserta}
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Role <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.role}
                    onChange={e => set('role', e.target.value)}
                  >
                    <option value="">Pilih role</option>
                    {roleInputOptions.map(r => <option key={r} value={r}>{r}</option>)}
                  </Select>
                  <small className="ui-cell-muted" style={{ fontSize: 11.5, marginTop: 4, display: 'block' }}>Akun mitra dibuat dari menu <b>Mitra</b> (memakai email instansi).</small>
                </div>
                <div className="form-group">
                  <label className="form-label">Status akun <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.status}
                    onChange={e => set('status', e.target.value)}
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </Select>
                </div>
              </div>
              </>)}
            </div>

            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="modal-btn modal-btn-batal"
                onClick={() => setEditPengguna(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="modal-btn modal-btn-publish"
                onClick={handleSimpanEdit}
                disabled={!editMitra && !formValid}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal Tambah Akun ── */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-box" style={{ maxWidth: 540 }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">Tambah Akun</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setShowModal(false)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ gap: 14 }}>
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Nama pengguna <span className="req">*</span></label>
                  <input
                    className="form-input"
                    value={form.nama}
                    onChange={e => set('nama', e.target.value)}
                    placeholder="Nama lengkap..."
                  />
                </div>
                {isianIdentitas}
              </div>
              {isianPeserta}
              <div className="modal-grid-2">
                <div className="form-group">
                  <label className="form-label">Role <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.role}
                    onChange={e => set('role', e.target.value)}
                    disabled={form.role === 'Humas'}
                  >
                    {(form.role === 'Humas' ? ['Humas'] : form.role === 'Mitra' ? ['Mitra', ...roleInputOptions] : roleInputOptions).map(r => <option key={r} value={r}>{r}</option>)}
                  </Select>
                </div>
                <div className="form-group">
                  <label className="form-label">Status akun <span className="req">*</span></label>
                  <Select
                    className="form-input form-select"
                    value={form.status}
                    onChange={e => set('status', e.target.value)}
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </Select>
                </div>
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="modal-btn modal-btn-batal"
                onClick={() => setShowModal(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="modal-btn modal-btn-publish"
                onClick={handleSimpanTambah}
                disabled={!formValid}
              >
                Simpan Akun
              </button>
            </div>
          </div>
        </div>
      )}

      {showImpor && <ImporPenggunaModal onClose={() => setShowImpor(false)} onDone={reload} />}
    </>
  );
}
