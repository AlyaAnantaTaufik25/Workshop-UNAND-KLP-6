/**
 * Kegiatan dapat memiliki 1 atau 2 mitra (workshops.partner_id & workshops.partner2_id).
 * Kedua mitra punya hak yang sama atas kegiatan tersebut.
 */

/** Daftar id mitra sebuah baris kegiatan (urut: mitra 1, mitra 2) */
const partnersOf = (row) => [row?.partner_id, row?.partner2_id].filter(Boolean);

/** Instansi pengguna mitra termasuk penyelenggara kegiatan ini? */
const isPartnerOf = (row, partnerId) => !!partnerId && partnersOf(row).includes(partnerId);

/** Posisi mitra pada kegiatan: 1, 2, atau 0 bila bukan mitranya */
const partnerSlot = (row, partnerId) => {
  if (!partnerId) return 0;
  if (row?.partner_id === partnerId) return 1;
  if (row?.partner2_id === partnerId) return 2;
  return 0;
};

/** Potongan SQL "kegiatan milik mitra ?" — pakai bersama partnerParams() */
const partnerSql = (alias = 'w') => `(${alias}.partner_id = ? OR ${alias}.partner2_id = ?)`;
const partnerParams = (partnerId) => [partnerId, partnerId];

/** Status kegiatan yang belum boleh terlihat oleh peserta / publik */
const STATUS_BELUM_PUBLIK = ['draft', 'diajukan', 'ditolak'];

/**
 * Siapa yang membuka/menutup absensi (dan membuat QR presensi):
 *  - kegiatan UNAND saja            → Humas
 *  - mitra + UNAND                  → Humas atau mitra tersebut
 *  - kolaborasi dua mitra           → hanya mitra pengusul (penyelenggara pertama)
 */
function bolehKelolaAbsensi(row, user) {
  if (!row || !user) return false;
  if (user.role === 'humas') return !row.partner2_id;
  if (user.role === 'mitra') return row.partner2_id ? user.partnerId === row.partner_id : isPartnerOf(row, user.partnerId);
  return false;
}
const ALASAN_KELOLA_ABSENSI = 'Absensi kegiatan kolaborasi dua mitra dibuka dan ditutup oleh mitra pengusul kegiatan.';

module.exports = { partnersOf, isPartnerOf, partnerSlot, partnerSql, partnerParams, STATUS_BELUM_PUBLIK, bolehKelolaAbsensi, ALASAN_KELOLA_ABSENSI };
