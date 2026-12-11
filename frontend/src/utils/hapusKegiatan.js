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

/** Arsip hanya untuk kegiatan yang sudah selesai atau dibatalkan */
export const bisaDiarsipkan = k => ['selesai', 'dibatalkan'].includes(k?.status);

/**
 * Arsipkan kegiatan: disembunyikan dari daftar & katalog, tetapi data pendaftaran
 * dan sertifikat peserta tetap utuh dan tetap dapat diverifikasi.
 */
export async function arsipkanKegiatan(k, { onSelesai } = {}) {
  const ok = await dialog.confirm({
    title: 'Arsipkan kegiatan?',
    message: `"${k.nama}" akan disembunyikan dari daftar kegiatan dan katalog peserta. Data peserta, presensi, dan sertifikat tetap tersimpan dan sertifikat tetap dapat diverifikasi. Kegiatan dapat dipulihkan kapan saja dari menu Arsip.`,
    confirmText: 'Arsipkan',
    cancelText: 'Batal',
  });
  if (!ok) return false;
  try {
    await workshopsApi.arsipkan(k.id);
    toast(`Kegiatan "${k.nama}" diarsipkan.`);
    await onSelesai?.();
    return true;
  } catch (err) {
    toast(err.message || 'Kegiatan gagal diarsipkan.', { tone: 'error' });
    return false;
  }
}
