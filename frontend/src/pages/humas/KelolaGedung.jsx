import { useState } from 'react';
import { Search, Plus, X, Eye, Pencil, Trash2, MapPin, Inbox, CalendarDays, List, Building, DoorOpen } from 'lucide-react';
import useCrud from '../../hooks/useCrud';
import { locationsApi } from '../../api';
import { PageLoader, ErrorNotice } from '../../components/RequireRole';
import { usePagination, IconAction } from '../../components/Pagination';
import { dialog, toast } from '../../components/Dialog';
import BackButton from '../../components/BackButton';
import useUrlState from '../../hooks/useUrlState';
import MapPicker from '../../components/MapPicker';
import { Chip, SelNama } from '../../components/SelTabel';
import KalenderRuangan from './components/KalenderRuangan';

const defaultForm = {
  gedung: '',
  ruangan: '',
  lokasi: '',
  lat: '',
  lng: '',
  radius: '',
};

/**
 * Isian koordinat: menerima koma desimal ("-0,914488") dan tempelan pasangan "lat, lng"
 * dari Google Maps ("-0.914488, 100.466542") — pasangan otomatis dipecah ke dua kolom.
 */
function ubahKoordinat(setForm, key, raw) {
  const teks = String(raw).trim();
  // Pasangan: dipisah "; " / spasi, atau "a.b, c.d" (titik desimal + koma pemisah)
  const pasangan = teks.match(/^(-?\d+(?:[.,]\d+)?)\s*(?:;|\s)\s*(-?\d+(?:[.,]\d+)?)$/) || teks.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
  if (pasangan && /[.;\s]/.test(teks)) {
    setForm(prev => ({ ...prev, lat: pasangan[1].replace(',', '.'), lng: pasangan[2].replace(',', '.') }));
    return;
  }
  setForm(prev => ({ ...prev, [key]: teks.replace(',', '.').replace(/[^\d.-]/g, '') }));
}

/** Isian wajib (bertanda *) yang belum benar → { kolom: pesan } */
function validasiLokasi(f) {
  const g = {};
  const kosong = v => !String(v ?? '').trim();
  if (kosong(f.gedung)) g.gedung = 'Nama gedung wajib diisi.';
  if (kosong(f.ruangan)) g.ruangan = 'Nama ruangan wajib diisi.';
  if (kosong(f.lokasi)) g.lokasi = 'Lokasi wajib diisi.';
  const lat = Number(String(f.lat ?? '').replace(',', '.'));
  const lng = Number(String(f.lng ?? '').replace(',', '.'));
  if (kosong(f.lat)) g.lat = 'Latitude wajib diisi.';
  else if (!Number.isFinite(lat) || lat < -90 || lat > 90) g.lat = 'Latitude harus angka antara -90 dan 90.';
  if (kosong(f.lng)) g.lng = 'Longitude wajib diisi.';
  else if (!Number.isFinite(lng) || lng < -180 || lng > 180) g.lng = 'Longitude harus angka antara -180 dan 180.';
  if (kosong(f.radius)) g.radius = 'Radius wajib diisi.';
  else if (!(Number(f.radius) > 0)) g.radius = 'Radius harus lebih dari 0 meter.';
  return g;
}

const LABEL_GALAT = { gedung: 'nama gedung', ruangan: 'nama ruangan', lokasi: 'lokasi', lat: 'latitude', lng: 'longitude', radius: 'radius' };
const pesanRingkas = g => `Lengkapi dulu: ${Object.keys(g).map(k => LABEL_GALAT[k]).join(', ')}.`;

export default function KelolaGedung() {
  const { items, loading, error, reload, actionError, setActionError, create, update, remove } = useCrud(locationsApi);
  const gedung = items;
  const [search, setSearch] = useUrlState('q');
  // Tab: daftar ruangan | kalender ketersediaan
  const [tab, setTab] = useUrlState('tab', 'daftar');

  // Modals state
  const [showTambah, setShowTambah] = useState(false);
  const [tambahForm, setTambahForm] = useState(defaultForm);
  // Peta pemilih titik: 'tambah' | 'edit' | null
  const [mapTarget, setMapTarget] = useState(null);

  const [detailData, setDetailData] = useState(null);

  const [editData, setEditData] = useState(null);
  const [editForm, setEditForm] = useState(defaultForm);

  // Pesan galat per kolom muncul setelah tombol simpan ditekan, lalu hilang sendiri saat diperbaiki
  const [cobaTambah, setCobaTambah] = useState(false);
  const [cobaEdit, setCobaEdit] = useState(false);
  const galatTambah = cobaTambah ? validasiLokasi(tambahForm) : {};
  const galatEdit = cobaEdit ? validasiLokasi(editForm) : {};

  const filtered = gedung.filter(
    g =>
      g.gedung.toLowerCase().includes(search.toLowerCase()) ||
      g.ruangan.toLowerCase().includes(search.toLowerCase()) ||
      g.lokasi.toLowerCase().includes(search.toLowerCase())
  );
  // Paginasi tabel
  const { pageItems: pg_filtered, pager: pager_filtered } = usePagination(filtered, 10);

  // ── Handlers Tambah ──
  const handleSimpanTambah = async () => {
    setCobaTambah(true);
    const g = validasiLokasi(tambahForm);
    if (Object.keys(g).length) { toast(pesanRingkas(g), { tone: 'error' }); return; }
    if (await create({ ...tambahForm, radius: Number(tambahForm.radius) || 100 })) {
      setTambahForm(defaultForm);
      setCobaTambah(false);
      setShowTambah(false);
    }
  };

  // ── Handlers Edit ──
  const handleOpenEdit = g => {
    setDetailData(null);
    setActionError('');
    setCobaEdit(false);
    setEditData(g);
    setEditForm({
      gedung: g.gedung,
      ruangan: g.ruangan,
      lokasi: g.lokasi,
      lat: g.lat,
      lng: g.lng,
      radius: g.radius,
    });
  };

  const handleSimpanEdit = async () => {
    setCobaEdit(true);
    const g = validasiLokasi(editForm);
    if (Object.keys(g).length) { toast(pesanRingkas(g), { tone: 'error' }); return; }
    if (await update(editData.id, { ...editForm, radius: Number(editForm.radius) || editData.radius })) setEditData(null);
  };

  // ── Handlers Hapus ──
  // Ruangan yang masih dipakai kegiatan tidak dapat dihapus (sesuai A3); server juga menolaknya
  const handleHapus = async g => {
    if (g.jumlahKegiatan > 0) {
      await dialog.alert({
        title: 'Ruangan tidak dapat dihapus',
        message: `${g.gedung} · ${g.ruangan} masih dipakai oleh ${g.jumlahKegiatan} kegiatan. Pindahkan kegiatan tersebut ke ruangan lain terlebih dahulu, atau ubah data ruangan ini bila hanya namanya yang berubah.`,
      });
      return;
    }
    if (!await dialog.confirm({ title: 'Hapus gedung & ruangan?', message: `${g.gedung} · ${g.ruangan} akan dihapus permanen.`, confirmText: 'Hapus', tone: 'danger' })) return;
    if (!await remove(g.id)) await reload();
  };

  return (
    <>
      <div className="humas-list-page">
        <ErrorNotice error={error} onRetry={reload} />
        {actionError && <ErrorNotice error={{ message: actionError }} />}
        {loading && !items.length && <PageLoader />}
        {/* Top Header Row */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: 20,
          }}
        >
          <div>
            <h2 className="humas-section-title">Kelola Gedung & Ruangan</h2>
            <p className="humas-section-sub">
              Master lokasi geofencing yang digunakan kembali. Peminjaman tetap melalui SIPRAS; kalender menampilkan pemakaian ruangan oleh kegiatan & jadwal yang bentrok.
            </p>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <button
              className="humas-tambah-btn"
              style={{
                background: '#14532d',
                color: '#ffffff',
                border: 'none',
                fontWeight: 600,
                borderRadius: 6,
                padding: '8px 16px',
                cursor: 'pointer',
              }}
              onClick={() => {
                setTambahForm({
                  gedung: '',
                  ruangan: '',
                  lokasi: 'Kampus Limau Manis, Padang',
                  lat: '-0.914488',
                  lng: '100.466542',
                  radius: 50,
                });
                setCobaTambah(false);
                setActionError('');
                setShowTambah(true);
              }}
            >
              <Plus size={15} /> Tambah Gedung / Ruangan
            </button>
          </div>
        </div>

        <div className="gedung-tabs" role="tablist" aria-label="Tampilan">
          <button type="button" role="tab" aria-selected={tab !== 'kalender'} onClick={() => setTab('daftar')}><List size={15} /> Daftar Ruangan</button>
          <button type="button" role="tab" aria-selected={tab === 'kalender'} onClick={() => setTab('kalender')}><CalendarDays size={15} /> Kalender Ketersediaan</button>
        </div>

        {tab === 'kalender' ? <KalenderRuangan /> : (<>
        {/* Search Bar Full Width */}
        <div className="filter-bar" style={{ marginBottom: 16 }}>
          <div className="search-wrap" style={{ flex: 1, width: '100%' }}>
            <Search size={15} className="search-icon" />
            <input
              className="search-input"
              placeholder="Cari data..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{ width: '100%' }}
            />
          </div>
        </div>

        {/* Table */}
        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th>NAMA GEDUNG</th>
                <th>NAMA RUANGAN</th>
                <th>LOKASI</th>
                <th>RADIUS GEOFENCING (METER)</th>
                <th>TINDAKAN</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="ui-empty-cell"><div className="ui-empty"><Inbox size={30} aria-hidden="true" /><div className="ui-empty-text">Belum ada data gedung & ruangan.</div></div></td>
                </tr>
              ) : (
                pg_filtered.map(g => (
                  <tr key={g.id}>
                    <td><SelNama nama={g.gedung} ikon={Building} onClick={() => setDetailData(g)} /></td>
                    <td><Chip tone="teal" ikon={DoorOpen}>{g.ruangan}</Chip></td>
                    <td className="ui-cell-muted"><span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><MapPin size={14} aria-hidden="true" />{g.lokasi}</span></td>
                    <td style={{ textAlign: 'center' }}><span className="tr-angka">{g.radius}<small>m</small></span></td>
                    <td>
                      <div className="ui-row-actions">
                        <IconAction icon={Eye} label="Lihat detail" onClick={() => setDetailData(g)} />
                        <IconAction icon={Pencil} label="Edit" onClick={() => handleOpenEdit(g)} />
                        <IconAction icon={Trash2} label="Hapus" tone="danger" onClick={() => handleHapus(g)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {pager_filtered}
        </div>
        </>)}
      </div>

      {/* ────────────────────────────────────────────────────────── */}
      {/* 1. MODAL TAMBAH GEDUNG / RUANGAN                          */}
      {/* ────────────────────────────────────────────────────────── */}
      {showTambah && (
        <div className="modal-overlay" onClick={() => setShowTambah(false)}>
          <div
            className="modal-box"
            style={{ maxWidth: 540, width: '100%', borderRadius: 8 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: 12 }}>
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">Tambah Gedung / Ruangan</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setShowTambah(false)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 16 }}>
              {actionError && <div className="gedung-galat-server" role="alert">{actionError}</div>}
              {/* Row 1 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Nama gedung <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.gedung ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.gedung)}
                    value={tambahForm.gedung}
                    onChange={e => setTambahForm(prev => ({ ...prev, gedung: e.target.value }))}
                  />
                  {galatTambah.gedung && <small className="gedung-galat" role="alert">{galatTambah.gedung}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Nama ruangan <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.ruangan ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.ruangan)}
                    value={tambahForm.ruangan}
                    onChange={e => setTambahForm(prev => ({ ...prev, ruangan: e.target.value }))}
                  />
                  {galatTambah.ruangan && <small className="gedung-galat" role="alert">{galatTambah.ruangan}</small>}
                </div>
              </div>

              {/* Row 2 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Lokasi <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.lokasi ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.lokasi)}
                    value={tambahForm.lokasi}
                    onChange={e => setTambahForm(prev => ({ ...prev, lokasi: e.target.value }))}
                  />
                  {galatTambah.lokasi && <small className="gedung-galat" role="alert">{galatTambah.lokasi}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Latitude <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.lat ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.lat)}
                    value={tambahForm.lat}
                    onChange={e => ubahKoordinat(setTambahForm, 'lat', e.target.value)} inputMode="decimal" placeholder="-0.914488"
                  />
                  {galatTambah.lat && <small className="gedung-galat" role="alert">{galatTambah.lat}</small>}
                </div>
              </div>

              {/* Row 3 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Longitude <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.lng ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.lng)}
                    value={tambahForm.lng}
                    onChange={e => ubahKoordinat(setTambahForm, 'lng', e.target.value)} inputMode="decimal" placeholder="100.466542"
                  />
                  {galatTambah.lng && <small className="gedung-galat" role="alert">{galatTambah.lng}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Radius geofencing (meter) <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatTambah.radius ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatTambah.radius)}
                    type="number"
                    value={tambahForm.radius}
                    onChange={e => setTambahForm(prev => ({ ...prev, radius: e.target.value }))}
                  />
                  {galatTambah.radius && <small className="gedung-galat" role="alert">{galatTambah.radius}</small>}
                </div>
              </div>

              {/* Opsi Pilih Lewat Peta */}
              <div style={{ marginTop: 4 }}>
                <button
                  type="button"
                  onClick={() => setMapTarget('tambah')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 14px',
                    borderRadius: 6,
                    border: '1.5px solid #15803d',
                    background: '#f0fdf4',
                    color: '#15803d',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <MapPin size={15} />
                  <span>Tentukan Titik & Radius pada Peta</span>
                </button>
                {tambahForm.lat && tambahForm.lng && (
                  <span style={{ marginLeft: 10, fontSize: '12px', color: '#6b7280' }}>
                    Terpilih: {tambahForm.lat}, {tambahForm.lng} ({tambahForm.radius || 50}m)
                  </span>
                )}
              </div>
            </div>

            <div
              className="modal-footer"
              style={{
                borderTop: '1px solid #f1f5f9',
                paddingTop: 14,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="modal-btn modal-btn-batal"
                style={{
                  padding: '8px 20px',
                  borderRadius: 6,
                  border: '1px solid #d1d5db',
                  background: '#ffffff',
                  color: '#374151',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={() => setShowTambah(false)}
              >
                Batal
              </button>
              <button
                type="button"
                className="modal-btn modal-btn-publish"
                style={{
                  background: '#14532d',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  padding: '8px 20px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={handleSimpanTambah}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* 1.1 MODAL TITIK PUSAT & RADIUS GEOFENCE (LEAFLET MAP)    */}
      {/* ────────────────────────────────────────────────────────── */}
      {mapTarget && (
        <MapPicker
          title={mapTarget === 'edit' ? 'Ubah titik & radius geofence' : 'Tentukan titik & radius geofence'}
          value={mapTarget === 'edit' ? editForm : tambahForm}
          onClose={() => setMapTarget(null)}
          onApply={v => { (mapTarget === 'edit' ? setEditForm : setTambahForm)(prev => ({ ...prev, ...v })); setMapTarget(null); }}
        />
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* 2. MODAL DETAIL DATA                                       */}
      {/* ────────────────────────────────────────────────────────── */}
      {detailData && (
        <div className="modal-overlay" onClick={() => setDetailData(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 520, width: '100%', borderRadius: 8 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: 12 }}>
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">Detail Data</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setDetailData(null)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', fontSize: '13px', paddingTop: 16 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ color: '#4b5563' }}>Nama gedung</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.gedung}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ color: '#4b5563' }}>Nama ruangan</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.ruangan}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ color: '#4b5563' }}>Lokasi</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.lokasi}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ color: '#4b5563' }}>Latitude</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.lat}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                  borderBottom: '1px solid #f1f5f9',
                }}
              >
                <span style={{ color: '#4b5563' }}>Longitude</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.lng}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 0',
                }}
              >
                <span style={{ color: '#4b5563' }}>Radius geofencing (meter)</span>
                <span style={{ color: '#111827', fontWeight: 500 }}>{detailData.radius}</span>
              </div>
            </div>

            <div
              className="modal-footer"
              style={{
                borderTop: '1px solid #f1f5f9',
                paddingTop: 14,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <BackButton onClick={() => setDetailData(null)} label="Kembali ke Daftar" />
              <button
                type="button"
                className="modal-btn modal-btn-publish"
                style={{
                  background: '#14532d',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  padding: '8px 20px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={() => handleOpenEdit(detailData)}
              >
                Edit Data
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────── */}
      {/* 3. MODAL EDIT LOKASI                                      */}
      {/* ────────────────────────────────────────────────────────── */}
      {editData && (
        <div className="modal-overlay" onClick={() => setEditData(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 540, width: '100%', borderRadius: 8 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="modal-header" style={{ borderBottom: '1px solid #f1f5f9', paddingBottom: 12 }}>
              <div>
                <p className="modal-header-crumb">WORKSHOP UNAND</p>
                <h2 className="modal-header-title">Edit Lokasi</h2>
              </div>
              <button className="modal-close-btn" onClick={() => setEditData(null)} aria-label="Tutup">
                <X size={16} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 16 }}>
              {actionError && <div className="gedung-galat-server" role="alert">{actionError}</div>}
              {/* Row 1 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Nama gedung <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.gedung ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.gedung)}
                    value={editForm.gedung}
                    onChange={e => setEditForm(prev => ({ ...prev, gedung: e.target.value }))}
                  />
                  {galatEdit.gedung && <small className="gedung-galat" role="alert">{galatEdit.gedung}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Nama ruangan <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.ruangan ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.ruangan)}
                    value={editForm.ruangan}
                    onChange={e => setEditForm(prev => ({ ...prev, ruangan: e.target.value }))}
                  />
                  {galatEdit.ruangan && <small className="gedung-galat" role="alert">{galatEdit.ruangan}</small>}
                </div>
              </div>

              {/* Row 2 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Lokasi <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.lokasi ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.lokasi)}
                    value={editForm.lokasi}
                    onChange={e => setEditForm(prev => ({ ...prev, lokasi: e.target.value }))}
                  />
                  {galatEdit.lokasi && <small className="gedung-galat" role="alert">{galatEdit.lokasi}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Latitude <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.lat ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.lat)}
                    value={editForm.lat}
                    onChange={e => ubahKoordinat(setEditForm, 'lat', e.target.value)} inputMode="decimal" placeholder="-0.914488"
                  />
                  {galatEdit.lat && <small className="gedung-galat" role="alert">{galatEdit.lat}</small>}
                </div>
              </div>

              {/* Row 3 */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div className="form-group">
                  <label className="form-label">
                    Longitude <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.lng ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.lng)}
                    value={editForm.lng}
                    onChange={e => ubahKoordinat(setEditForm, 'lng', e.target.value)} inputMode="decimal" placeholder="100.466542"
                  />
                  {galatEdit.lng && <small className="gedung-galat" role="alert">{galatEdit.lng}</small>}
                </div>
                <div className="form-group">
                  <label className="form-label">
                    Radius geofencing (meter) <span className="req">*</span>
                  </label>
                  <input
                    className={`form-input${galatEdit.radius ? " is-invalid" : ""}`}
                    aria-invalid={Boolean(galatEdit.radius)}
                    type="number"
                    value={editForm.radius}
                    onChange={e => setEditForm(prev => ({ ...prev, radius: e.target.value }))}
                  />
                  {galatEdit.radius && <small className="gedung-galat" role="alert">{galatEdit.radius}</small>}
                </div>
              </div>
            </div>

            <div className="gedung-map-row">
              <button type="button" className="ui-btn" onClick={() => setMapTarget('edit')}>
                <MapPin size={15} /> Ubah titik & radius di peta
              </button>
              {editForm.lat && editForm.lng && <span>Titik: {editForm.lat}, {editForm.lng} · radius {editForm.radius || 100} m</span>}
            </div>

            <div
              className="modal-footer"
              style={{
                borderTop: '1px solid #f1f5f9',
                paddingTop: 14,
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 10,
              }}
            >
              <button
                type="button"
                className="modal-btn modal-btn-batal"
                style={{
                  padding: '8px 20px',
                  borderRadius: 6,
                  border: '1px solid #d1d5db',
                  background: '#ffffff',
                  color: '#374151',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={() => setEditData(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="modal-btn modal-btn-publish"
                style={{
                  background: '#14532d',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  padding: '8px 20px',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
                onClick={handleSimpanEdit}
              >
                Simpan Perubahan
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
