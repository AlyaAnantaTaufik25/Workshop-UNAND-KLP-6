-- ========================================================
-- 017 — TTD Rektor diwakilkan Sekretariat Rektor
--  Bila Rektor berhalangan dan memberi mandat, Sekretariat dapat membubuhkan
--  gambar tanda tangan (+ stempel) Rektor atas nama Rektor. Tetap tercatat siapa
--  yang membubuhkan & dasar mandatnya (audit + verifikasi publik).
-- ========================================================

ALTER TABLE `certificate_submissions`
  ADD COLUMN `rektor_diwakilkan_by` INT NULL COMMENT 'Sekretariat yang membubuhkan TTD a.n. Rektor' AFTER `rektor_stamp`,
  ADD COLUMN `rektor_mandat` VARCHAR(200) NULL COMMENT 'Dasar mandat / keterangan perwakilan TTD' AFTER `rektor_diwakilkan_by`;
