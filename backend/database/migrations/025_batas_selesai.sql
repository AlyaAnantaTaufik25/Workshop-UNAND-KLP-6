-- Jam kegiatan dimajukan (diedit lebih awal): status "selesai" otomatis tetap mengikuti jam selesai semula.
-- batas_selesai = jam selesai paling akhir yang pernah dijadwalkan (NULL = ikuti jadwal saat ini).
ALTER TABLE `workshops`
  ADD COLUMN `batas_selesai` DATETIME NULL COMMENT 'Selesai otomatis paling cepat pada waktu ini' AFTER `abaikan_lokasi`;
