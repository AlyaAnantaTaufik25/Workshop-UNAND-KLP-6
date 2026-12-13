import { toast } from '../components/Dialog';
import { certificatesApi } from '../api';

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
