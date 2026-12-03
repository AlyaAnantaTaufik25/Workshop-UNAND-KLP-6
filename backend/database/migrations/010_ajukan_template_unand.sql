-- ========================================================
-- 010 — Pengajuan template sertifikat kegiatan UNAND oleh Humas
--
-- Kegiatan UNAND saja (tanpa mitra) hanya ditandatangani Rektor:
--   draf (template belum diajukan Humas)
--     → menunggu-sekretariat (Humas klik "Ajukan")
--     → ditolak-sekretariat (Sekretariat menolak + catatan; Humas perbaiki & ajukan ulang)
--     → menunggu-rektor (Sekretariat menerima) → siap-dikirim → diterbitkan
-- Kegiatan bersama mitra tetap: menunggu-mitra → menunggu-sekretariat → ...
-- Migrasi bertahap: data yang sudah ada tidak berubah.
-- ========================================================

ALTER TABLE `certificate_submissions`
  MODIFY `status` ENUM('draf', 'menunggu-mitra', 'menunggu-sekretariat', 'ditolak-sekretariat', 'menunggu-rektor', 'siap-dikirim', 'diterbitkan') NOT NULL DEFAULT 'menunggu-sekretariat',
  ADD COLUMN `diajukan_at` DATETIME NULL COMMENT 'Humas mengajukan template ke Sekretariat' AFTER `diajukan_oleh`,
  ADD COLUMN `catatan_tolak` VARCHAR(500) NULL COMMENT 'Catatan penolakan Sekretariat untuk Humas',
  ADD COLUMN `ditolak_at` DATETIME NULL,
  ADD COLUMN `ditolak_by` INT NULL;
