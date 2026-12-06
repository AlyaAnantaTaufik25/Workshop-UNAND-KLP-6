-- Mode uji presensi: validasi radius lokasi dilewati (untuk uji coba / demo). Diatur Humas per kegiatan.
ALTER TABLE `workshops`
  ADD COLUMN `abaikan_lokasi` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Mode uji: presensi tanpa validasi lokasi' AFTER `izinkan_rombongan`;
