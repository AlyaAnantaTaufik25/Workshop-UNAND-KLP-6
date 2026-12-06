-- Form pendaftaran kustom per kegiatan & pendaftaran rombongan

-- Daftar pertanyaan tambahan (JSON): [{ id, label, tipe, wajib, opsi[], petunjuk, terima[] }]
-- tipe: teks | paragraf | pilihan | centang | ya-tidak | angka | berkas
ALTER TABLE `workshops`
  ADD COLUMN `form_pendaftaran` JSON NULL COMMENT 'Pertanyaan tambahan form pendaftaran' AFTER `min_kehadiran_persen`,
  ADD COLUMN `izinkan_rombongan` TINYINT(1) NOT NULL DEFAULT 1 COMMENT 'Peserta boleh mendaftarkan rombongan' AFTER `form_pendaftaran`;

-- Jawaban peserta (label pertanyaan disalin agar tetap terbaca bila form diubah)
CREATE TABLE IF NOT EXISTS `registration_answers` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `registration_id` INT NOT NULL,
  `question_id` VARCHAR(40) NOT NULL,
  `label` VARCHAR(200) NOT NULL,
  `jawaban` TEXT NULL,
  `file_path` VARCHAR(255) NULL,
  `file_name` VARCHAR(200) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_answer` (`registration_id`, `question_id`),
  CONSTRAINT `fk_answer_registration` FOREIGN KEY (`registration_id`) REFERENCES `registrations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Rombongan: satu ketua (mis. ketua himpunan) mendaftarkan beberapa anggota sekaligus
CREATE TABLE IF NOT EXISTS `registration_groups` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `workshop_id` INT NOT NULL,
  `ketua_user_id` INT NOT NULL,
  `nama` VARCHAR(120) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_group_ketua` (`workshop_id`, `ketua_user_id`),
  CONSTRAINT `fk_group_workshop` FOREIGN KEY (`workshop_id`) REFERENCES `workshops` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_group_ketua` FOREIGN KEY (`ketua_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `registrations`
  ADD COLUMN `group_id` INT NULL COMMENT 'Rombongan (didaftarkan oleh ketua)' AFTER `user_id`,
  ADD CONSTRAINT `fk_reg_group` FOREIGN KEY (`group_id`) REFERENCES `registration_groups` (`id`) ON DELETE SET NULL;
