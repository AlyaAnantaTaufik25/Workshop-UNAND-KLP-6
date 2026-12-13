-- Anti fake GPS: data pendukung lokasi presensi offline
--  lokasi_akurasi : akurasi (meter) yang dilaporkan perangkat
--  lokasi_sumber  : android / ios / web
--  lokasi_curiga  : catatan kejanggalan lunak (presensi tetap diterima, ditandai untuk panitia)
ALTER TABLE `attendances`
  ADD COLUMN `lokasi_akurasi` DECIMAL(8, 1) NULL AFTER `longitude`,
  ADD COLUMN `lokasi_sumber` VARCHAR(20) NULL AFTER `lokasi_akurasi`,
  ADD COLUMN `lokasi_curiga` VARCHAR(255) NULL AFTER `lokasi_sumber`;
