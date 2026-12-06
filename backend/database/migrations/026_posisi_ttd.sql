-- Posisi & ukuran gambar tanda tangan dan stempel per penandatangan (diatur di pratinjau sebelum TTE)
ALTER TABLE certificate_submissions
  ADD COLUMN mitra_ttd_posisi TEXT NULL,
  ADD COLUMN mitra2_ttd_posisi TEXT NULL,
  ADD COLUMN rektor_ttd_posisi TEXT NULL;
