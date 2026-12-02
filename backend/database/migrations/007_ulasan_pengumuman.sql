-- Ulasan kegiatan oleh peserta (opsional, tidak menjadi syarat unduh sertifikat)
CREATE TABLE IF NOT EXISTS `workshop_reviews` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `workshop_id` INT NOT NULL,
  `user_id` INT NOT NULL,
  `rating` TINYINT NOT NULL COMMENT '1-5: penilaian kegiatan secara umum',
  `rating_pemateri` TINYINT NULL COMMENT '1-5: penilaian pemateri (opsional)',
  `komentar` VARCHAR(1000) NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_review_peserta` (`workshop_id`, `user_id`),
  CONSTRAINT `fk_review_workshop` FOREIGN KEY (`workshop_id`) REFERENCES `workshops` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_review_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Riwayat pengumuman panitia ke peserta kegiatan (dikirim sebagai notifikasi)
CREATE TABLE IF NOT EXISTS `workshop_announcements` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `workshop_id` INT NOT NULL,
  `judul` VARCHAR(150) NOT NULL,
  `pesan` VARCHAR(500) NOT NULL,
  `target` ENUM('terdaftar', 'semua') NOT NULL DEFAULT 'terdaftar' COMMENT 'semua = termasuk waiting list',
  `jumlah_penerima` INT NOT NULL DEFAULT 0,
  `created_by` INT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_announcement_workshop` FOREIGN KEY (`workshop_id`) REFERENCES `workshops` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_announcement_user` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
