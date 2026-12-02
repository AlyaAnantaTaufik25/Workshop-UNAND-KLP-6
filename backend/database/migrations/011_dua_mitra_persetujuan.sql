-- ========================================================
-- 011 — Kegiatan dengan 1 atau 2 mitra + persetujuan publikasi
--
-- Kegiatan bermitra (Internal mis. fakultas, atau Eksternal mis. perusahaan):
--   draft (dibuat Humas) → kedua mitra mengedit & menyetujui
--     → diajukan (menunggu persetujuan Humas)
--     → publik (disetujui Humas) | kembali ke draft + catatan revisi (ditolak Humas)
-- Mitra mengelola presensi, template, dan menerbitkan sertifikat sendiri
-- (tanda tangan pimpinan kedua mitra, tanpa Sekretariat/Rektor).
-- Migrasi bertahap: data yang sudah ada tidak berubah.
-- ========================================================

ALTER TABLE `workshops`
  ADD COLUMN `partner2_id` INT NULL COMMENT 'Mitra kedua (opsional)' AFTER `partner_id`,
  MODIFY `status` ENUM('draft', 'diajukan', 'publik', 'berlangsung', 'selesai', 'dibatalkan') NOT NULL DEFAULT 'draft',
  ADD COLUMN `setuju_mitra1_at` DATETIME NULL COMMENT 'Mitra pertama menyetujui draf',
  ADD COLUMN `setuju_mitra1_by` INT NULL,
  ADD COLUMN `setuju_mitra2_at` DATETIME NULL COMMENT 'Mitra kedua menyetujui draf',
  ADD COLUMN `setuju_mitra2_by` INT NULL,
  ADD COLUMN `diajukan_humas_at` DATETIME NULL COMMENT 'Semua mitra setuju → diajukan ke Humas',
  ADD COLUMN `catatan_revisi` VARCHAR(500) NULL COMMENT 'Catatan penolakan Humas untuk mitra',
  ADD CONSTRAINT `fk_workshops_partner2` FOREIGN KEY (`partner2_id`) REFERENCES `partners` (`id`) ON DELETE SET NULL;

ALTER TABLE `certificate_submissions`
  ADD COLUMN `mitra2_signed_at` DATETIME NULL AFTER `mitra_stamp`,
  ADD COLUMN `mitra2_signed_by` INT NULL AFTER `mitra2_signed_at`,
  ADD COLUMN `mitra2_signature` LONGTEXT NULL AFTER `mitra2_signed_by`,
  ADD COLUMN `mitra2_stamp` VARCHAR(255) NULL AFTER `mitra2_signature`;
