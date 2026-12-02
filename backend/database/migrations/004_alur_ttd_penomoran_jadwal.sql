-- ========================================================
-- 004 — Alur TTE baru, penomoran sertifikat, stempel,
--       reset kata sandi oleh Humas, jadwal tidak berurutan,
--       akun Humas institusional.
-- Migrasi bertahap: TIDAK menghapus data yang sudah ada.
-- ========================================================

-- Alur sertifikat:
--   (Mitra) menunggu-mitra → menunggu-sekretariat → menunggu-rektor → siap-dikirim → diterbitkan
--   (UNAND)                  menunggu-sekretariat → menunggu-rektor → siap-dikirim → diterbitkan
ALTER TABLE `certificate_submissions`
  MODIFY `status` ENUM('menunggu-mitra', 'menunggu-sekretariat', 'menunggu-rektor', 'siap-dikirim', 'diterbitkan') NOT NULL DEFAULT 'menunggu-sekretariat',
  ADD COLUMN `nomor_mode` ENUM('urut', 'sama') NOT NULL DEFAULT 'urut' AFTER `nomor_sk`,
  ADD COLUMN `nomor_format` VARCHAR(120) NULL AFTER `nomor_mode`,
  ADD COLUMN `nomor_awal` INT NOT NULL DEFAULT 1 AFTER `nomor_format`,
  ADD COLUMN `mitra_stamp` VARCHAR(255) NULL AFTER `mitra_signature`,
  ADD COLUMN `rektor_stamp` VARCHAR(255) NULL AFTER `rektor_signature`,
  ADD COLUMN `diteruskan_at` DATETIME NULL COMMENT 'Sekretariat meneruskan ke Rektor',
  ADD COLUMN `diteruskan_by` INT NULL,
  ADD COLUMN `dikirim_at` DATETIME NULL COMMENT 'Sekretariat mengirim sertifikat ke peserta',
  ADD COLUMN `dikirim_by` INT NULL,
  ADD COLUMN `otomatis` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Dibuat otomatis saat kegiatan selesai';

-- Penomoran bawaan dari template (Humas / Mitra)
ALTER TABLE `certificate_templates`
  ADD COLUMN `nomor_mode` ENUM('urut', 'sama') NOT NULL DEFAULT 'urut',
  ADD COLUMN `nomor_format` VARCHAR(120) NULL,
  ADD COLUMN `nomor_awal` INT NOT NULL DEFAULT 1;

-- Satu nomor boleh dipakai seluruh peserta (opsi "satu nomor untuk semua"); keaslian memakai kode unik
ALTER TABLE `certificates`
  DROP INDEX `nomor`,
  ADD INDEX `idx_cert_nomor` (`nomor`);

-- Reset kata sandi oleh Humas: pengguna wajib mengganti setelah masuk
ALTER TABLE `users`
  ADD COLUMN `must_change_password` TINYINT(1) NOT NULL DEFAULT 0 AFTER `last_login_at`;

-- Kegiatan dengan tanggal tidak berurutan (mis. 3, 5, dan 10 Juni)
ALTER TABLE `workshops`
  ADD COLUMN `tanggal_list` JSON NULL COMMENT 'Daftar tanggal pelaksanaan bila tidak berurutan' AFTER `tanggal_selesai`;

-- Akun Humas adalah akun institusi, bukan data pribadi
UPDATE `users` u JOIN `roles` r ON r.id = u.role_id
SET u.nama = 'Humas UNAND', u.jabatan = 'Hubungan Masyarakat Universitas Andalas'
WHERE r.code = 'humas';
