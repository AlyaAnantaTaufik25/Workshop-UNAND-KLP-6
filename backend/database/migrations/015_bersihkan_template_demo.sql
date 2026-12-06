-- ========================================================
-- 015 — Bersihkan data demo template sertifikat
--  - Template demo "Template UNAND — <kegiatan>" (dibuat seed, tanpa berkas unggahan) dihapus dari
--    daftar Template Sertifikat Humas. Pengajuan & sertifikat yang memakainya tetap ada
--    (template_id menjadi NULL → PDF memakai desain bawaan).
--  - Notifikasi lama "Pengajuan Perbaikan Sertifikat" dibersihkan lagi (bisa muncul kembali bila
--    database diimpor dari dump lama).
-- ========================================================

DELETE FROM `certificate_templates`
 WHERE `is_library` = 0 AND `partner_id` IS NULL AND `berkas_data` IS NULL
   AND `nama` LIKE 'Template UNAND _ %';

DELETE FROM `notifications`
 WHERE `judul` LIKE '%Perbaikan Sertifikat%' OR `deskripsi` LIKE '%perbaikan sertifikat%';
