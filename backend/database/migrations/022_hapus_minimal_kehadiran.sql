-- Fitur "minimal % kehadiran untuk sertifikat" dihapus: sertifikat cukup dengan hadir valid minimal 1 sesi.
-- Kolom dibiarkan (migrasi bersifat bertambah) tetapi dikosongkan dan tidak lagi dipakai aplikasi.
UPDATE `workshops` SET `min_kehadiran_persen` = NULL WHERE `min_kehadiran_persen` IS NOT NULL;
