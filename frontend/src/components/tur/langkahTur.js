/**
 * Langkah tur pengenalan SERTA per peran.
 * target = selector CSS elemen yang disorot (null = kartu di tengah layar).
 * Bila target tidak terlihat (mis. sidebar tersembunyi di layar kecil), kartu tampil di tengah.
 */
/** Ulangi tur dari mana saja (mis. menu logo SERTA): window.dispatchEvent(new Event(EVENT_TUR)) */
export const EVENT_TUR = 'serta:mulai-tur';

// Sidebar dulu; bila tersembunyi (layar kecil) pakai tautan navigasi lain yang terlihat, mis. navigasi bawah
const menu = href => `.ui-sb a[href="${href}"], a[href="${href}"]`;
const PROFIL = '.user-profile-btn, .mitra-profile-btn, .peserta-profile-link';

const awal = nama => ({
  judul: `Selamat datang di SERTA${nama ? `, ${nama.split(' ')[0]}` : ''}!`,
  isi: 'Tur singkat ini menunjukkan bagian-bagian penting sesuai peran Anda. Hanya butuh kurang dari satu menit.',
});
const logo = {
  target: '.sm-pemicu',
  judul: 'Logo SERTA',
  isi: 'Arahkan kursor (atau ketuk) logo ini untuk melihat info sistem dan status server. Tur ini juga bisa diulang dari sini.',
};
const lonceng = {
  target: '.nmu-bell',
  judul: 'Notifikasi',
  isi: 'Kabar penting muncul di sini: pendaftaran, jadwal berubah, presensi dibuka, hingga sertifikat terbit. Klik "Lihat Detail" untuk langsung ke halamannya.',
};
const profil = (tambahan = '') => ({
  target: PROFIL,
  judul: 'Profil akun',
  isi: `Perbarui data diri, foto, dan kata sandi di sini.${tambahan}`,
});
const akhir = {
  judul: 'Siap digunakan!',
  isi: 'Setiap tindakan yang berhasil atau gagal akan muncul sebagai pemberitahuan di kanan bawah. Selamat memakai SERTA.',
};

export const LANGKAH_TUR = {
  peserta: nama => [
    awal(nama), logo,
    { target: menu('/peserta/beranda'), judul: 'Dashboard', isi: 'Ringkasan kegiatan Anda: agenda terdekat, presensi yang sedang dibuka, dan sertifikat yang siap diunduh.' },
    { target: menu('/peserta/cari-workshop'), judul: 'Cari Workshop', isi: 'Temukan seminar, workshop, dan pelatihan. Buka detailnya lalu klik Daftar — bisa juga mendaftarkan rombongan.' },
    { target: menu('/peserta/workshop-saya'), judul: 'Workshop Saya', isi: 'Kegiatan yang Anda ikuti. Isi presensi di sini saat acara: pindai QR panitia (offline) atau masukkan kode (online).' },
    { target: menu('/peserta/sertifikat'), judul: 'Sertifikat', isi: 'Sertifikat elektronik terbit di sini setelah kegiatan selesai. Unduh PDF-nya — setiap sertifikat punya QR untuk cek keaslian.' },
    lonceng, profil(), akhir,
  ],
  humas: nama => [
    awal(nama), logo,
    { target: menu('/humas/ringkasan'), judul: 'Dashboard', isi: 'Pusat kendali: statistik pendaftar & kehadiran, serta daftar hal yang perlu tindakan Anda.' },
    { target: menu('/humas/kelola-kegiatan'), judul: 'Kegiatan', isi: 'Buat, publikasikan, dan kelola kegiatan. Buka presensi, pantau kehadiran, kirim pengumuman, dan unduh LPJ dari detail kegiatan. Tampilan Kalender membantu menghindari bentrok ruangan.' },
    { target: menu('/humas/kelola-mitra'), judul: 'Mitra', isi: 'Tambah instansi mitra dengan email instansi — akun login mitra dibuat otomatis.' },
    { target: menu('/humas/kelola-gedung'), judul: 'Gedung & Ruangan', isi: 'Daftar gedung beserta titik & radius area presensi (geofence) di peta.' },
    { target: menu('/humas/kelola-pengguna'), judul: 'Pengguna', isi: 'Kelola akun peserta, Sekretariat Rektor, dan Rektor — bisa diimpor sekaligus dari Excel.' },
    { target: menu('/humas/template-sertifikat'), judul: 'Kelola Template', isi: 'Unggah desain sertifikat lalu klik "Pakai untuk kegiatan" setelah kegiatan selesai. Satu template bisa dipakai banyak kegiatan.' },
    { target: menu('/humas/laporan'), judul: 'Laporan', isi: 'Rekap seluruh kegiatan yang bisa diekspor ke PDF & Excel.' },
    lonceng, profil(), akhir,
  ],
  mitra: nama => [
    awal(nama), logo,
    { target: menu('/mitra/dashboard'), judul: 'Dashboard', isi: 'Ringkasan instansi Anda: kegiatan kerja sama, pendaftar & kehadiran, serta daftar hal yang perlu tindakan (tanda tangan, persetujuan kegiatan).' },
    { target: menu('/mitra/kegiatan-kerja-sama'), judul: 'Kegiatan Kerja Sama', isi: 'Ajukan kegiatan bersama UNAND atau mitra lain, lalu pantau pendaftar, kehadiran, ulasan, dan dokumentasinya.' },
    { target: menu('/mitra/template-sertifikat'), judul: 'Kelola Template', isi: 'Unggah template sertifikat instansi Anda dan pakai untuk kegiatan yang sudah selesai.' },
    { target: menu('/mitra/tanda-tangan'), judul: 'Tanda Tangan', isi: 'Sertifikat yang menunggu tanda tangan pimpinan. Periksa pratinjau, atur posisi tanda tangan & stempel, lalu konfirmasi dengan PIN.' },
    { target: menu('/mitra/laporan'), judul: 'Laporan', isi: 'Ringkasan dampak dan rekap kegiatan instansi Anda.' },
    lonceng, profil(' PIN tanda tangan elektronik juga diatur di sini.'), akhir,
  ],
  sekretariat: nama => [
    awal(nama), logo,
    { target: menu('/sekretariat/dashboard'), judul: 'Dashboard', isi: 'Ringkasan pengajuan sertifikat yang perlu diperiksa dan yang siap dikirim.' },
    { target: menu('/sekretariat/kegiatan'), judul: 'Kegiatan', isi: 'Kalender dan daftar seluruh kegiatan beserta rekap kehadirannya.' },
    { target: menu('/sekretariat/sertifikat'), judul: 'Sertifikat', isi: 'Periksa pengajuan, isi nomor sertifikat (pakai {n} untuk nomor urut), teruskan ke Rektor atau tolak dengan catatan, lalu kirim ke peserta setelah ditandatangani.' },
    lonceng, profil(), akhir,
  ],
  rektor: nama => [
    awal(nama), logo,
    { target: menu('/rektor/dashboard'), judul: 'Dashboard', isi: 'Ringkasan tugas Anda: berapa pengajuan menunggu tanda tangan, mana yang sudah lama menunggu, dan riwayat tanda tangan terbaru.' },
    { target: menu('/rektor/pengajuan'), judul: 'Pengajuan', isi: 'Sertifikat yang menunggu tanda tangan Anda. Periksa pratinjau, lalu tandatangani dengan PIN — bisa juga sekaligus untuk banyak pengajuan.' },
    { target: menu('/rektor/riwayat'), judul: 'Riwayat', isi: 'Semua sertifikat yang sudah Anda tandatangani.' },
    lonceng, profil(' PIN tanda tangan elektronik juga diatur di sini.'), akhir,
  ],
};
