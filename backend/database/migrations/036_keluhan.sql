-- Keluhan / laporan pengguna (mis. data peserta keliru) ke Humas UNAND
CREATE TABLE IF NOT EXISTS `keluhan` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `user_id` INT NOT NULL,
  `kategori` ENUM('data-peserta', 'sertifikat', 'presensi', 'kegiatan', 'akun', 'lainnya') NOT NULL DEFAULT 'lainnya',
  `judul` VARCHAR(150) NOT NULL,
  `isi` VARCHAR(2000) NOT NULL,
  `status` ENUM('baru', 'diproses', 'selesai') NOT NULL DEFAULT 'baru',
  `tanggapan` VARCHAR(2000) NULL COMMENT 'Tanggapan Humas untuk pelapor',
  `ditanggapi_by` INT NULL,
  `ditanggapi_at` DATETIME NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY `idx_keluhan_status` (`status`, `created_at`),
  KEY `idx_keluhan_user` (`user_id`, `created_at`),
  CONSTRAINT `fk_keluhan_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_keluhan_penanggap` FOREIGN KEY (`ditanggapi_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
