/**
 * Isi halaman Tata Cara Pemakaian SERTA per peran.
 * alur  = ringkasan langkah utama (ditampilkan sebagai garis waktu)
 * bagian = langkah rinci per topik
 * faq   = pertanyaan yang sering muncul
 */
export const KONTAK_HUMAS = 'humas@unand.ac.id';

export const PERAN = [
  { key: 'peserta', label: 'Peserta', ringkas: 'Mahasiswa, dosen, dan umum yang mengikuti kegiatan' },
  { key: 'humas', label: 'Humas', ringkas: 'Pengelola kegiatan, mitra, gedung, pengguna, dan template' },
  { key: 'mitra', label: 'Mitra', ringkas: 'Instansi rekan penyelenggara kegiatan kerja sama' },
  { key: 'sekretariat', label: 'Sekretariat Rektor', ringkas: 'Pemeriksa & penomor sertifikat sebelum ke Rektor' },
  { key: 'rektor', label: 'Rektor', ringkas: 'Penanda tangan elektronik sertifikat UNAND' },
];

export const PANDUAN = {
  peserta: {
    alur: ['Masuk akun', 'Cari & daftar kegiatan', 'Presensi saat acara', 'Beri ulasan', 'Unduh sertifikat'],
    bagian: [
      {
        judul: 'Masuk ke akun',
        langkah: [
          'Akun peserta dibuat oleh Humas UNAND. Masuk memakai email terdaftar dan kata sandi awal yang diberikan.',
          'Saat pertama masuk, Anda wajib mengganti kata sandi.',
          'Lengkapi profil (jenis peserta, NIM & program studi untuk mahasiswa) di menu Profil — data ini dipakai untuk pendaftaran dan sertifikat.',
        ],
      },
      {
        judul: 'Mencari & mendaftar kegiatan',
        langkah: [
          'Buka menu Cari Workshop. Saring berdasarkan jenis kegiatan atau mode (online/offline), atau ketik nama kegiatan.',
          'Klik kegiatan untuk melihat detail: jadwal, lokasi, pemateri, kuota, dan syarat.',
          'Klik Daftar. Bila panitia membuat formulir pendaftaran, isi semua pertanyaan wajib (mis. unggah KTM).',
          'Ingin mendaftarkan teman sekaligus? Gunakan Daftar Rombongan dan masukkan email anggota.',
          'Bila kuota sudah penuh, pendaftaran ditutup.',
        ],
      },
      {
        judul: 'Sebelum acara dimulai',
        langkah: [
          'Lihat kegiatan yang Anda ikuti di menu Workshop Saya.',
          'Klik Kalender untuk menyimpan jadwal ke Google Calendar, Outlook, atau ponsel.',
          'Anda menerima pengingat H-1 lewat notifikasi dan email.',
          'Kegiatan online: tautan pertemuan muncul di halaman detail kegiatan mulai H-1.',
          'Tidak jadi ikut? Batalkan pendaftaran sebelum batas pembatalan agar kursi bisa dipakai peserta lain.',
        ],
      },
      {
        judul: 'Presensi saat acara',
        langkah: [
          'Presensi hanya bisa diisi setelah panitia membukanya; Anda mendapat notifikasi "Absensi sudah dibuka".',
          'Kegiatan offline: pindai QR presensi yang ditampilkan panitia di lokasi, lalu izinkan akses lokasi — posisi Anda harus berada di area gedung kegiatan.',
          'Kegiatan online: masukkan kode presensi yang diberikan panitia.',
          'Kegiatan beberapa hari/sesi: isi presensi di setiap sesi.',
          'Presensi ditutup otomatis saat jam kegiatan berakhir.',
        ],
      },
      {
        judul: 'Ulasan & sertifikat',
        langkah: [
          'Setelah kegiatan selesai, beri penilaian dan komentar (opsional) untuk membantu panitia memperbaiki kegiatan berikutnya.',
          'Sertifikat terbit setelah kegiatan selesai dan ditandatangani pejabat berwenang. Anda mendapat notifikasi "Sertifikat sudah bisa diunduh".',
          'Buka menu Sertifikat untuk melihat dan mengunduh PDF. Setiap sertifikat memiliki QR untuk cek keaslian.',
        ],
      },
    ],
    faq: [
      ['Presensi saya ditolak karena lokasi, kenapa?', 'Posisi ponsel berada di luar area gedung kegiatan, atau izin lokasi tidak diberikan. Aktifkan GPS, izinkan akses lokasi di browser, lalu coba lagi dari dalam gedung. Bila tetap gagal, minta panitia mencatat kehadiran Anda secara manual.'],
      ['Sertifikat saya belum muncul.', 'Sertifikat terbit setelah kegiatan selesai, kehadiran Anda tervalidasi, dan sertifikat ditandatangani. Proses tanda tangan bisa memerlukan beberapa hari. Anda akan diberi notifikasi saat sertifikat terbit.'],
      ['Nama di sertifikat salah.', 'Nama diambil dari profil akun Anda. Perbaiki profil sebelum sertifikat terbit, atau hubungi panitia penyelenggara bila sertifikat sudah terbit.'],
      ['Saya lupa kata sandi.', 'Klik "Lupa kata sandi?" di halaman masuk untuk mengirim permintaan reset ke Humas UNAND.'],
      ['Akun saya nonaktif.', 'Saat masuk, kirim permintaan aktivasi beserta alasannya. Humas akan meninjau akun Anda.'],
    ],
  },

  humas: {
    alur: ['Siapkan data dasar', 'Buat & publikasikan kegiatan', 'Kelola presensi', 'Pakai template sertifikat', 'Unduh laporan & LPJ'],
    bagian: [
      {
        judul: 'Menyiapkan data dasar',
        langkah: [
          'Gedung & Ruangan: tambah gedung dan ruangan, lalu tentukan titik pusat dan radius geofence di peta (area presensi offline yang diizinkan).',
          'Mitra: tambah instansi mitra dengan email instansi. Akun login mitra dibuat otomatis memakai email tersebut (kata sandi awal password123, wajib diganti).',
          'Pengguna: tambah akun Peserta, Sekretariat Rektor, atau Rektor satu per satu, atau impor banyak akun sekaligus dari Excel. Hanya boleh ada satu Rektor aktif.',
        ],
      },
      {
        judul: 'Membuat kegiatan',
        langkah: [
          'Buka Kegiatan → Tambah Kegiatan. Isi jenis, judul, deskripsi, pemateri, poster, dan kuota.',
          'Atur jadwal (satu hari, beberapa hari, atau sesi khusus per tanggal) dan mode: offline (pilih gedung/ruangan) atau online (tautan pertemuan).',
          'Gunakan tampilan Kalender untuk memastikan ruangan tidak bentrok dengan kegiatan lain.',
          'Bila perlu data tambahan dari peserta, buat formulir pendaftaran (teks, pilihan, unggah berkas).',
          'Mode uji lokasi dapat diaktifkan untuk uji coba presensi tanpa harus berada di lokasi.',
          'Simpan sebagai draf atau publikasikan agar tampil untuk peserta.',
        ],
      },
      {
        judul: 'Kegiatan dari mitra & perubahan',
        langkah: [
          'Kegiatan yang diajukan mitra masuk ke daftar Kegiatan dengan status menunggu persetujuan — setujui atau tolak dengan alasan.',
          'Perubahan jadwal, lokasi, atau pemateri otomatis diberitahukan ke peserta yang sudah mendaftar.',
          'Kegiatan berstatus selesai tidak dapat diedit atau dihapus.',
        ],
      },
      {
        judul: 'Selama kegiatan berlangsung',
        langkah: [
          'Buka detail kegiatan → tab Presensi untuk membuka presensi. Tampilkan QR dinamis (offline) atau bagikan kode presensi (online).',
          'Pantau kehadiran secara langsung; catat hadir manual bagi peserta yang terkendala, disertai alasan.',
          'Kirim pengumuman mendadak (mis. ruangan pindah) dari tab Pengumuman & Ulasan.',
        ],
      },
      {
        judul: 'Sertifikat (setelah kegiatan selesai)',
        langkah: [
          'Buka Kelola Template → Tambah Template. Unggah desain (PDF/PNG/JPG), lalu atur posisi nama, nomor, tanda tangan, dan QR.',
          'Satu template bisa dipakai untuk banyak kegiatan. Klik Pakai untuk kegiatan, lalu pilih kegiatan yang sudah selesai.',
          'Kegiatan UNAND langsung diajukan ke Sekretariat Rektor; kegiatan bermitra dikirim ke mitra untuk ditandatangani pimpinannya.',
          'Bila Sekretariat menolak, baca catatannya, perbaiki template, lalu pakai ulang untuk kegiatan tersebut.',
        ],
      },
      {
        judul: 'Laporan',
        langkah: [
          'Di detail kegiatan, unggah dokumentasi lalu klik Unduh LPJ (PDF) untuk laporan pertanggungjawaban.',
          'Menu Laporan berisi rekap seluruh kegiatan yang dapat diekspor ke PDF/Excel.',
        ],
      },
    ],
    faq: [
      ['Kenapa mitra tidak bisa dipilih sebagai penyelenggara?', 'Mitra harus memiliki akun aktif. Pastikan instansi sudah ditambahkan di menu Mitra dan akunnya berstatus aktif.'],
      ['Template tidak bisa diedit.', 'Template yang sudah ditandatangani atau diterbitkan dikunci karena sertifikat yang terbit memakai desain tersebut. Template tetap bisa dipakai untuk kegiatan lain; buat template baru bila desain perlu diubah.'],
      ['Peserta tidak bisa presensi offline.', 'Periksa titik & radius geofence gedung di menu Gedung & Ruangan. Untuk uji coba, aktifkan mode uji lokasi pada kegiatan.'],
      ['Bagaimana menambah akun mitra?', 'Akun mitra dibuat dari menu Mitra saat menambah instansi (memakai email instansi), bukan dari menu Pengguna.'],
    ],
  },

  mitra: {
    alur: ['Masuk dengan email instansi', 'Ajukan kegiatan', 'Pantau peserta', 'Pakai template', 'Tanda tangani sertifikat'],
    bagian: [
      {
        judul: 'Masuk ke akun instansi',
        langkah: [
          'Akun mitra memakai email instansi yang didaftarkan Humas. Akun ini melekat pada instansi, sehingga tetap bisa dipakai walau penanggung jawab berganti.',
          'Ganti kata sandi awal saat pertama masuk, dan atur PIN tanda tangan elektronik (6 digit) di menu Profil.',
        ],
      },
      {
        judul: 'Mengajukan kegiatan kerja sama',
        langkah: [
          'Buka Kegiatan Kerja Sama → Tambah Kegiatan, lalu isi detail kegiatan.',
          'Kolaborasi dengan UNAND: kegiatan diajukan ke Humas untuk disetujui sebelum tampil ke peserta.',
          'Kolaborasi dengan mitra lain: kedua mitra perlu menyetujui sebelum diajukan.',
          'Draf kegiatan yang dibuat Humas untuk instansi Anda dapat dilengkapi lalu disetujui.',
        ],
      },
      {
        judul: 'Selama & setelah kegiatan',
        langkah: [
          'Pantau pendaftar dan rekap kehadiran di detail kegiatan.',
          'Kirim pengumuman ke peserta, baca ulasan, dan unggah dokumentasi kegiatan.',
        ],
      },
      {
        judul: 'Template & tanda tangan sertifikat',
        langkah: [
          'Setelah kegiatan selesai, buka Kelola Template. Unggah template instansi atau pakai template yang sudah ada, lalu klik Pakai untuk kegiatan.',
          'Buka menu Tanda Tangan untuk sertifikat yang menunggu tanda tangan pimpinan Anda.',
          'Periksa pratinjau sertifikat. Untuk sertifikat yang diterbitkan mitra, Anda dapat mengatur nama yang dicetak untuk tiap penerima (mis. menambah gelar).',
          'Gambar atau unggah tanda tangan, pilih stempel, atur posisinya pada pratinjau, lalu masukkan PIN.',
          'Kegiatan dua mitra: setelah kedua pimpinan menandatangani, sertifikat diterbitkan langsung oleh mitra. Kegiatan bersama UNAND diteruskan ke Sekretariat Rektor.',
        ],
      },
    ],
    faq: [
      ['Saya tidak bisa mengedit template.', 'Template yang diunggah mitra lain atau dibuat Humas hanya bisa dilihat; instansi Anda cukup menandatanganinya.'],
      ['PIN saya terkunci.', 'PIN terkunci sementara setelah beberapa kali salah. Tunggu sesaat lalu coba lagi, atau ubah PIN di menu Profil.'],
      ['Penanggung jawab instansi berganti.', 'Tidak perlu akun baru — akun memakai email instansi. Cukup serahkan akses dan ganti kata sandi.'],
    ],
  },

  sekretariat: {
    alur: ['Terima pengajuan', 'Periksa template', 'Isi nomor sertifikat', 'Teruskan ke Rektor', 'Kirim ke peserta'],
    bagian: [
      {
        judul: 'Memeriksa pengajuan sertifikat',
        langkah: [
          'Pengajuan baru masuk ke menu Sertifikat dan diberitahukan lewat notifikasi.',
          'Buka pengajuan untuk melihat pratinjau sertifikat, template, dan daftar penerima.',
          'Tolak dengan catatan yang jelas bila ada kesalahan — pengajuan kembali ke Humas untuk diperbaiki.',
        ],
      },
      {
        judul: 'Nomor sertifikat',
        langkah: [
          'Pilih Urut otomatis (nomor berbeda tiap peserta) atau Satu nomor untuk semua.',
          'Untuk nomor urut, tulis {n} di posisi nomor urut, mis. {n}/UN16/WS/XII/2026. Tanpa {n}, pengajuan tidak dapat diteruskan.',
          'Setelah nomor terisi, klik Teruskan ke Rektor.',
        ],
      },
      {
        judul: 'Tanda tangan & pengiriman',
        langkah: [
          'Bila Rektor berhalangan dan memberi mandat, Sekretariat dapat membubuhkan tanda tangan atas nama Rektor (unggah tanda tangan, isi dasar mandat, konfirmasi kata sandi).',
          'Setelah ditandatangani, klik Kirim ke Peserta. Peserta langsung menerima notifikasi dan dapat mengunduh sertifikat.',
          'Gunakan Kirim ulang untuk mengingatkan peserta yang belum mengunduh.',
        ],
      },
    ],
    faq: [
      ['Template tidak bisa diganti dari halaman Sekretariat.', 'Template mengikuti pilihan Humas/mitra untuk kegiatan tersebut. Bila salah, tolak pengajuan dengan catatan agar diperbaiki.'],
      ['Kenapa ada peringatan format nomor?', 'Mode nomor urut membutuhkan {n} pada format agar setiap peserta mendapat nomor berbeda.'],
    ],
  },

  rektor: {
    alur: ['Terima notifikasi', 'Periksa sertifikat', 'Tanda tangani dengan PIN', 'Lihat riwayat'],
    bagian: [
      {
        judul: 'Memeriksa pengajuan',
        langkah: [
          'Pengajuan yang sudah diperiksa Sekretariat muncul di menu Pengajuan dan diberitahukan lewat notifikasi.',
          'Buka pengajuan untuk melihat pratinjau PDF, nomor sertifikat, dan daftar penerima.',
        ],
      },
      {
        judul: 'Menandatangani',
        langkah: [
          'Klik Konfirmasi dan Tanda Tangani. Gambar tanda tangan pada kanvas atau unggah gambar tanda tangan.',
          'Pilih stempel bila diperlukan, lalu atur posisi tanda tangan & stempel pada pratinjau.',
          'Masukkan PIN 6 digit, lalu simpan. Sekretariat akan mengirim sertifikat ke peserta.',
          'Banyak pengajuan sekaligus? Centang beberapa pengajuan di daftar, lalu gunakan tanda tangan massal (satu tanda tangan & satu kali PIN).',
        ],
      },
      {
        judul: 'Riwayat',
        langkah: ['Menu Riwayat berisi seluruh sertifikat yang telah Anda tandatangani, termasuk yang dibubuhkan Sekretariat atas mandat Anda.'],
      },
    ],
    faq: [
      ['Bagaimana mengganti PIN?', 'Buka menu Profil → kartu PIN tanda tangan elektronik.'],
      ['Apakah tanda tangan bisa dibatalkan?', 'Tanda tangan yang sudah dibubuhkan tercatat permanen demi keabsahan dokumen. Hubungi Sekretariat bila ada kekeliruan sebelum sertifikat dikirim.'],
    ],
  },
};
