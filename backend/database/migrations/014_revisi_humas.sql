-- ========================================================
-- 014 — Revisi Humas
--  - Template sertifikat Humas untuk kegiatan bermitra dikirim eksplisit ke mitra terkait
--    (permintaan tanda tangan masuk ke akun mitra); waktunya dicatat.
--  - Notifikasi lama "Pengajuan Perbaikan Sertifikat" dihapus (fitur perbaikan sudah tidak ada).
--  - Akun Humas berperan sebagai administrator: jabatan baku "Administrator" & selalu aktif.
-- ========================================================

ALTER TABLE `certificate_templates`
  ADD COLUMN `dikirim_mitra_at` DATETIME NULL COMMENT 'Humas mengirim template ke mitra penyelenggara untuk ditandatangani' AFTER `status`;

DELETE FROM `notifications`
 WHERE `judul` LIKE '%Perbaikan Sertifikat%' OR `deskripsi` LIKE '%perbaikan sertifikat%';

UPDATE `users` u JOIN `roles` r ON r.id = u.role_id
   SET u.jabatan = 'Administrator', u.status = 'Aktif'
 WHERE r.code = 'humas';
