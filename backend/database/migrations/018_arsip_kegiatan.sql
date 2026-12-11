-- ========================================================
-- 018 — Arsip kegiatan
--  Kegiatan yang sudah selesai/dibatalkan (termasuk yang sertifikatnya sudah terbit dan
--  karena itu tidak boleh dihapus) dapat diarsipkan: disembunyikan dari daftar kegiatan
--  & katalog, tetapi data, pendaftaran, dan sertifikat peserta tetap utuh & dapat diverifikasi.
-- ========================================================

ALTER TABLE `workshops`
  ADD COLUMN `diarsipkan_at` DATETIME NULL COMMENT 'Waktu kegiatan diarsipkan (NULL = aktif)' AFTER `ditolak_at`,
  ADD COLUMN `diarsipkan_by` INT NULL COMMENT 'Pengguna yang mengarsipkan' AFTER `diarsipkan_at`;
