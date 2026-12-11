import { toast } from '../components/Dialog';
import { certificatesApi } from '../api';

/**
 * Setelah template baru tersimpan: bila kegiatan sudah dipilih di form, langsung pakai template
 * untuk kegiatan itu (sama dengan tombol "Pakai untuk kegiatan"). Template tetap tersimpan
 * walau pemakaiannya gagal — dapat dipakai ulang dari daftar template.
 */
export async function pakaiSetelahDibuat(template, workshopId) {
  if (!workshopId || !template?.id) {
    toast('Template sertifikat berhasil ditambahkan.');
    return;
  }
  try {
    const res = await certificatesApi.pakaiTemplate(template.id, [workshopId]);
    const hasil = res?.results?.[0];
    if (hasil?.ok) toast(`Template ditambahkan dan dipakai untuk "${hasil.nama}".`, { tone: 'success' });
    else toast(`Template tersimpan, tetapi belum dapat dipakai: ${hasil?.message || 'coba lagi dari daftar template'}.`, { tone: 'warning' });
  } catch (err) {
    toast(`Template tersimpan, tetapi belum dapat dipakai: ${err.message}`, { tone: 'warning' });
  }
}
