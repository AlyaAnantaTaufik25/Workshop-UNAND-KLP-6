-- Foto dokumentasi kegiatan (lampiran Laporan Pertanggungjawaban / LPJ)
CREATE TABLE IF NOT EXISTS `workshop_photos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `workshop_id` INT NOT NULL,
  `file_path` VARCHAR(255) NOT NULL,
  `keterangan` VARCHAR(200) NULL,
  `uploaded_by` INT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_photos_workshop` (`workshop_id`, `created_at`),
  CONSTRAINT `fk_photo_workshop` FOREIGN KEY (`workshop_id`) REFERENCES `workshops` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_photo_user` FOREIGN KEY (`uploaded_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
