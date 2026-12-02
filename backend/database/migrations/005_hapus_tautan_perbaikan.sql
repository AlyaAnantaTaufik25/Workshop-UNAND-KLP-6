-- Fitur perbaikan sertifikat & dokumen pengganti sudah dihapus.
-- Arahkan tautan notifikasi lama ke halaman yang masih ada.
UPDATE notifications SET link = '/humas/kelola-kegiatan' WHERE link LIKE '/humas/perbaikan-sertifikat%';
UPDATE notifications SET link = '/mitra/tanda-tangan' WHERE link LIKE '/mitra/perbaikan-sertifikat%' OR link LIKE '/mitra/dokumen-pengganti%';
UPDATE notifications SET link = '/sekretariat/sertifikat' WHERE link LIKE '/sekretariat/sertifikat-perbaikan%' OR link LIKE '/sekretariat/dokumen-pengganti%';
UPDATE notifications SET link = '/rektor/pengajuan' WHERE link LIKE '/rektor/sertifikat-perbaikan%' OR link LIKE '/rektor/dokumen-pengganti%';
UPDATE notifications SET link = '/peserta/sertifikat' WHERE link LIKE '/peserta/sertifikat/perbaikan%' OR link LIKE '/peserta/sertifikat/notifikasi%' OR link LIKE '/peserta/sertifikat/%/perbaikan';
