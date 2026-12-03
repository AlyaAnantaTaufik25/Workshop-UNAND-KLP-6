// Lencana status kegiatan Humas — setiap status punya warna sendiri agar mudah dibedakan.
// Warna selaras dengan lencana status di portal Mitra (pages/mitra/statusPelaksanaan.js).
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
