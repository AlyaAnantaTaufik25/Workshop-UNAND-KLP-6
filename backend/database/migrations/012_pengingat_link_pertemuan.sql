-- ========================================================
-- 012 — Pengingat harian link pertemuan (Zoom/Meet) kegiatan online
--
-- Mulai H-7 sampai H-1 sebelum sesi pertama, selama link belum diisi:
--   - setiap hari ke seluruh mitra penyelenggara (kegiatan UNAND: ke Humas)
--   - mulai H-3 juga ke Humas agar ikut mengingatkan mitra
-- Tabel ini mencatat pengingat yang sudah dikirim agar tiap kegiatan
-- hanya diingatkan sekali per hari (aman walau server dimulai ulang).
-- ========================================================

CREATE TABLE IF NOT EXISTS `meeting_link_reminders` (
  `workshop_id` INT NOT NULL,
  `tanggal` DATE NOT NULL COMMENT 'Tanggal (WIB) pengingat dikirim',
  `sisa_hari` TINYINT NOT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`workshop_id`, `tanggal`),
  CONSTRAINT `fk_mlr_workshop` FOREIGN KEY (`workshop_id`) REFERENCES `workshops` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
