-- Mitra fakultas: akun fakultas berfungsi seperti mitra. Mitra yang membuat kegiatan hanya dapat
-- berkolaborasi dengan UNAND (Humas) atau mitra fakultas.
ALTER TABLE `partners`
  MODIFY COLUMN `jenis` ENUM('Internal','Eksternal','Fakultas') NOT NULL DEFAULT 'Eksternal';

UPDATE `partners` SET `jenis` = 'Fakultas' WHERE `nama` LIKE 'Fakultas %';
