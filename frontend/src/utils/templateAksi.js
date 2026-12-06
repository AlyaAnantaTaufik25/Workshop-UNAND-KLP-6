/** Aturan aksi baris template (sama untuk Humas & Mitra) */
export const aksiTemplate = t => {
  const terbit = (t.pemakaian || []).some(p => p.status === 'diterbitkan');
  const diproses = (t.pemakaian || []).some(p => !['draf', 'ditolak-sekretariat'].includes(p.status));
  const bisaEdit = !t.sudahDitandatangani && t.status !== 'diterbitkan';
  return {
    bisaEdit,
    bisaHapus: t.status === 'dapat-dipakai' && !diproses,
    bisaAturPosisi: !bisaEdit && !terbit && (t.pemakaian || []).length > 0,
  };
};
