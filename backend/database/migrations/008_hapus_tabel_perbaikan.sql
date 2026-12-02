-- Fitur perbaikan sertifikat & dokumen pengganti sudah dihapus (rute, halaman, dan kode).
-- Tabelnya ikut dihapus agar skema database bersih. Riwayat log audit lama tetap tersimpan di audit_logs.
DROP TABLE IF EXISTS `certificate_corrections`;
