-- Satu template dapat dipakai banyak kegiatan: pilihan template kini disimpan per pengajuan
-- (certificate_submissions.template_id). Kaitan lama template → satu kegiatan dilepas.
UPDATE certificate_templates SET workshop_id = NULL WHERE is_library = 0;
