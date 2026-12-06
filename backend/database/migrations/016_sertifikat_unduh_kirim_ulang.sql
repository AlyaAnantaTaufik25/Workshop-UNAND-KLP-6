-- ========================================================
-- 016 — Sertifikat: pelacakan unduhan & kirim ulang
--  - diunduh_at      : pertama kali peserta mengunduh sertifikatnya sendiri
--  - dikirim_ulang_at: terakhir kali panitia mengirim ulang pemberitahuan sertifikat ke peserta
-- ========================================================

ALTER TABLE `certificates`
  ADD COLUMN `diunduh_at` DATETIME NULL COMMENT 'Pertama kali diunduh peserta pemilik' AFTER `issued_at`,
  ADD COLUMN `dikirim_ulang_at` DATETIME NULL COMMENT 'Terakhir dikirim ulang oleh panitia' AFTER `diunduh_at`;
