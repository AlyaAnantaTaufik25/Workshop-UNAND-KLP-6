-- Email penanggung jawab mitra (diisi di Kelola Mitra, terpisah dari email instansi yang menjadi akun login)
ALTER TABLE `partners`
  ADD COLUMN `email_pj` VARCHAR(150) NULL COMMENT 'Email penanggung jawab mitra' AFTER `penanggung_jawab`;
