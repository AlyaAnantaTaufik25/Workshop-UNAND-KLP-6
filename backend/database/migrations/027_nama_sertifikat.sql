-- Nama di sertifikat yang diisi mitra penyelenggara (hanya kegiatan yang sertifikatnya diterbitkan mitra).
-- Bila ada, nama ini dipakai menggantikan nama akun peserta saat sertifikat diterbitkan.
CREATE TABLE IF NOT EXISTS sertifikat_nama (
  workshop_id INT NOT NULL,
  user_id INT NOT NULL,
  nama VARCHAR(150) NOT NULL,
  updated_by INT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (workshop_id, user_id),
  CONSTRAINT fk_sertifikat_nama_workshop FOREIGN KEY (workshop_id) REFERENCES workshops (id) ON DELETE CASCADE,
  CONSTRAINT fk_sertifikat_nama_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
