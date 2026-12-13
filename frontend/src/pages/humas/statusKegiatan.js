const kelas = s => `humas-badge humas-status humas-status--${s}`;

export const STATUS_KEGIATAN = {
  draft:       { label: 'Draft',                className: kelas('draft') },
  diajukan:    { label: 'Menunggu Persetujuan', className: kelas('diajukan') },
  publik:      { label: 'Publik',               className: kelas('publik') },
  berlangsung: { label: 'Berlangsung',          className: kelas('berlangsung') },
  selesai:     { label: 'Selesai',              className: kelas('selesai') },
  dibatalkan:  { label: 'Dibatalkan',           className: kelas('dibatalkan') },
  ditolak:     { label: 'Ditolak',              className: kelas('ditolak') },
};

export const STATUS_INFO = {
  draft: 'Belum dipublikasikan — belum tampil untuk peserta',
  diajukan: 'Diajukan mitra — menunggu persetujuan Humas',
  publik: 'Sudah dipublikasikan dan tampil untuk peserta',
  berlangsung: 'Otomatis saat jam mulai kegiatan tiba',
  selesai: 'Otomatis saat jam selesai kegiatan sudah lewat',
  dibatalkan: 'Dibatalkan lewat tombol "Batalkan Kegiatan" di form edit',
  ditolak: 'Pengajuan mitra ditolak Humas — tidak dipublikasikan',
};
