export const hariIniWIB = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);

export function bolehPresensiManual(kegiatan, tanggal) {
  if (!kegiatan || !tanggal || kegiatan.status === 'dibatalkan') return false;
  if (kegiatan.mode === 'online') return false;
  const absensiDibuka = kegiatan.statusPresensi === 'dibuka';
  if (!absensiDibuka && !['berlangsung', 'selesai'].includes(kegiatan.status)) return false;
  return tanggal <= hariIniWIB() || (absensiDibuka && tanggal === kegiatan.attendanceDate);
}

export async function mintaAlasanManual(dialog, nama, tanggalLabel, status = 'hadir') {
  const hadir = status === 'hadir';
  const alasan = await dialog.prompt({
    title: hadir ? 'Catat kehadiran manual' : 'Batalkan kehadiran',
    message: hadir
      ? `${nama} akan dicatat HADIR${tanggalLabel ? ` pada ${tanggalLabel}` : ''}. Gunakan bila peserta benar hadir di lokasi tetapi tidak bisa presensi sendiri (HP hilang, rusak, baterai habis, atau tidak punya HP).`
      : `Kehadiran ${nama}${tanggalLabel ? ` pada ${tanggalLabel}` : ''} akan dibatalkan (tidak hadir).`,
    label: 'Alasan',
    placeholder: hadir ? 'Contoh: HP peserta baterai habis / hilang / rusak / tidak punya HP; hadir dan dicek langsung panitia.' : 'Contoh: salah input.',
    confirmText: hadir ? 'Catat Hadir' : 'Batalkan Kehadiran',
    required: true,
  });
  if (alasan === null || alasan === undefined) return null;
  if (String(alasan).trim().length < 5) {
    dialog.alert({ title: 'Alasan terlalu singkat', message: 'Tuliskan alasan minimal 5 karakter.', tone: 'warning' });
    return null;
  }
  return String(alasan).trim();
}

const URUTAN_STATUS = { 'belum-hadir': 0, 'tidak-hadir': 0, 'menunggu-verifikasi': 1, ditolak: 2, 'hadir-valid': 3 };
export const urutanPresensi = status => URUTAN_STATUS[status] ?? 0;
