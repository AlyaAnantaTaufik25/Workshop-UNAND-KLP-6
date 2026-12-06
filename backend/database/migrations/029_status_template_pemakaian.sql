-- Status template mengikuti pemakaian nyata di pengajuan sertifikat (setelah kaitan lama template → kegiatan dilepas)
UPDATE certificate_templates t
   SET t.status = 'dapat-dipakai'
 WHERE t.is_library = 0 AND t.status = 'dipakai'
   AND NOT EXISTS (SELECT 1 FROM certificate_submissions s WHERE s.template_id = t.id AND s.status <> 'draf');
