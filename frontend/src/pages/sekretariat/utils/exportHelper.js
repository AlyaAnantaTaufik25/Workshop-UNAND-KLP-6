// Unduh rekap peserta & kehadiran satu kegiatan (Sekretariat Rektor) sebagai Excel (.xlsx) yang rapi
import { exportExcel } from '../../../utils/excel';

const STATUS_LABEL = {
  'hadir-valid': 'Hadir', hadir: 'Hadir', 'Hadir valid': 'Hadir',
  'menunggu-verifikasi': 'Menunggu verifikasi',
  ditolak: 'Ditolak',
  'tidak-hadir': 'Tidak hadir',
  'belum-hadir': 'Belum hadir',
};
const statusLabel = p => {
  const s = p.statusKehadiran || p.status || '';
  return STATUS_LABEL[s] || s || 'Belum hadir';
};
/** Rekap satu kegiatan: ringkasan kehadiran + data seluruh peserta (satu berkas Excel) */
export function downloadRekapKegiatan(w, dataPeserta) {
  const hadir = dataPeserta.filter(p => statusLabel(p) === 'Hadir').length;
  const total = dataPeserta.length;
  return exportExcel({
    fileName: `Rekap_Peserta_${w.nama}`,
    title: 'Rekap Peserta & Kehadiran Kegiatan',
    subtitle: 'Sekretariat Rektor · SERTA UNAND',
    info: [
      ['Kegiatan', w.nama],
      ['Jenis', w.jenis || '-'],
      ['Tanggal', w.tanggal || '-'],
      ['Lokasi', w.lokasi || '-'],
      ['Penyelenggara', w.penyelenggara || w.mitra || '-'],
      ['Kehadiran', `${hadir} dari ${total} peserta hadir (${total ? Math.round((hadir / total) * 100) : 0}%)`],
    ],
    sheets: [{
      name: 'Peserta',
      numbered: true,
      columns: [
        { header: 'Nama Peserta', key: 'nama', value: p => p.namaPeserta || p.nama },
        { header: 'NIM', key: 'nim', value: p => p.nim || '-' },
        { header: 'Program Studi', key: 'prodi', value: p => p.prodi || '-' },
        { header: 'Status Pendaftaran', key: 'statusPendaftaran', value: p => p.statusPendaftaran || 'Terdaftar' },
        { header: 'Waktu Presensi', key: 'waktu', value: p => p.waktuPresensi || p.waktu || '-' },
        { header: 'Status Kehadiran', key: 'status', value: statusLabel },
      ],
      rows: dataPeserta,
    }],
  });
}
