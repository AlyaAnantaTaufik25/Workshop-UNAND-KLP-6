-- ========================================================
-- 013 — Kegiatan dibuat Mitra & ditolak Humas
--
-- Mitra dapat membuat kegiatan sendiri:
--   - kolaborasi dengan mitra lain → draft (mitra pembuat sudah setuju) → mitra kedua meninjau,
--     mengedit, lalu klik "Buat Kegiatan" → diajukan ke Humas
--   - kolaborasi dengan UNAND → langsung diajukan ke Humas
-- Humas menerima (publik, tampil ke peserta) atau menolak → status 'ditolak':
-- kegiatan tidak dipublikasikan & tidak tampil ke peserta (catatan penolakan tetap tersimpan).
-- Migrasi bertahap: data yang sudah ada tidak berubah.
-- ========================================================

ALTER TABLE `workshops`
  MODIFY `status` ENUM('draft', 'diajukan', 'publik', 'berlangsung', 'selesai', 'dibatalkan', 'ditolak') NOT NULL DEFAULT 'draft',
  ADD COLUMN `ditolak_at` DATETIME NULL COMMENT 'Humas menolak pengajuan kegiatan' AFTER `catatan_revisi`;
