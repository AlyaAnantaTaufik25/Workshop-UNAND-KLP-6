import { dialog, toast } from '../components/Dialog';
import { workshopsApi } from '../api';

/** Status pengajuan sertifikat yang berarti sertifikat sudah terbit → kegiatan tidak boleh dihapus */
const SERT_TERBIT = ['siap-dikirim', 'diterbitkan'];

export const bisaDihapus = k => !SERT_TERBIT.includes(k?.statusSertifikat);
export const ALASAN_TIDAK_BISA_HAPUS = 'Sertifikat sudah diterbitkan — kegiatan tidak dapat dihapus';

/**
 * Konfirmasi lalu hapus kegiatan secara permanen (Humas & Mitra).
 * Galat dari server (mis. sertifikat sudah terbit) tampil sebagai popup.
 */
export async function hapusKegiatan(k, { onSelesai } = {}) {
  const peserta = Number(k.pendaftar || 0);
  const ok = await dialog.confirm({
    title: 'Hapus kegiatan?',
    message: `"${k.nama}" beserta seluruh data pendaftaran, presensi, dokumentasi, dan pengajuan sertifikatnya akan dihapus permanen dan tidak dapat dikembalikan.`
      + (peserta ? ` ${peserta} peserta terdaftar akan diberi tahu.` : ''),
    confirmText: 'Hapus Kegiatan',
    cancelText: 'Batal',
    tone: 'danger',
  });
  if (!ok) return false;
  try {
    await workshopsApi.remove(k.id);
    toast(`Kegiatan "${k.nama}" dihapus.`);
    await onSelesai?.();
    return true;
  } catch (err) {
    toast(err.message || 'Kegiatan gagal dihapus.', { tone: 'error' });
    return false;
  }
}
