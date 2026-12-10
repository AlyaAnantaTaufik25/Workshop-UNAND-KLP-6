-- Nama & jabatan penandatangan sertifikat diisi mitra sendiri saat tanda tangan
-- (bukan nama akun mitra, yang berisi nama instansi). Isian terakhir diingat per instansi.
ALTER TABLE `certificate_submissions`
  ADD COLUMN `mitra_ttd_nama` VARCHAR(150) NULL COMMENT 'Nama penandatangan mitra 1 (isian mitra)' AFTER `mitra_signed_by`,
  ADD COLUMN `mitra_ttd_jabatan` VARCHAR(150) NULL COMMENT 'Jabatan penandatangan mitra 1' AFTER `mitra_ttd_nama`,
  ADD COLUMN `mitra2_ttd_nama` VARCHAR(150) NULL COMMENT 'Nama penandatangan mitra 2 (isian mitra)' AFTER `mitra2_signed_by`,
  ADD COLUMN `mitra2_ttd_jabatan` VARCHAR(150) NULL COMMENT 'Jabatan penandatangan mitra 2' AFTER `mitra2_ttd_nama`;

ALTER TABLE `partners`
  ADD COLUMN `ttd_nama` VARCHAR(150) NULL COMMENT 'Nama penandatangan sertifikat terakhir (diingat untuk TTD berikutnya)',
  ADD COLUMN `ttd_jabatan` VARCHAR(150) NULL COMMENT 'Jabatan penandatangan sertifikat terakhir';
