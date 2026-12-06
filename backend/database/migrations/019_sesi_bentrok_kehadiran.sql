-- ========================================================
-- 019 — Kegiatan multi-sesi & syarat kehadiran sertifikat
--  jadwal_sesi          : JSON [{ tanggal, mulai, selesai, judul }] — jam & judul per sesi (per hari).
--                         Hari tanpa entri memakai waktu_mulai / waktu_selesai kegiatan.
--  min_kehadiran_persen : sertifikat hanya untuk peserta yang hadir valid >= X% sesi.
--                         NULL = cukup hadir 1 sesi (perilaku lama).
--  Bentrok ruangan dicek di aplikasi memakai jadwal per sesi ini.
-- ========================================================

ALTER TABLE `workshops`
  ADD COLUMN `jadwal_sesi` JSON NULL COMMENT 'Jam & judul per sesi (per hari)' AFTER `tanggal_list`,
  ADD COLUMN `min_kehadiran_persen` TINYINT UNSIGNED NULL COMMENT 'Minimal % sesi hadir untuk sertifikat' AFTER `jadwal_sesi`;

CREATE INDEX `idx_workshops_location_tanggal` ON `workshops` (`location_id`, `tanggal_mulai`, `tanggal_selesai`);
