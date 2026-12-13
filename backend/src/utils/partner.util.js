const partnersOf = (row) => [row?.partner_id, row?.partner2_id].filter(Boolean);

const isPartnerOf = (row, partnerId) => !!partnerId && partnersOf(row).includes(partnerId);

const partnerSlot = (row, partnerId) => {
  if (!partnerId) return 0;
  if (row?.partner_id === partnerId) return 1;
  if (row?.partner2_id === partnerId) return 2;
  return 0;
};

const partnerSql = (alias = 'w') => `(${alias}.partner_id = ? OR ${alias}.partner2_id = ?)`;
const partnerParams = (partnerId) => [partnerId, partnerId];

const STATUS_BELUM_PUBLIK = ['draft', 'diajukan', 'ditolak'];

function bolehKelolaAbsensi(row, user) {
  if (!row || !user) return false;
  if (user.role === 'humas') return !row.partner2_id;
  if (user.role === 'mitra') return row.partner2_id ? user.partnerId === row.partner_id : isPartnerOf(row, user.partnerId);
  return false;
}
const ALASAN_KELOLA_ABSENSI = 'Absensi kegiatan kolaborasi dua mitra dibuka dan ditutup oleh mitra pengusul kegiatan.';

module.exports = { partnersOf, isPartnerOf, partnerSlot, partnerSql, partnerParams, STATUS_BELUM_PUBLIK, bolehKelolaAbsensi, ALASAN_KELOLA_ABSENSI };
