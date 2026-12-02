-- Tata letak isian (nama, nomor, kegiatan, tanggal, tanda tangan, QR) di atas berkas template yang diunggah.
-- JSON: { "nama": { "show": true, "x": 50, "y": 40, "size": 30 }, ... } — x/y dalam persen halaman.
ALTER TABLE certificate_templates ADD COLUMN tata_letak TEXT NULL AFTER berkas_data;
