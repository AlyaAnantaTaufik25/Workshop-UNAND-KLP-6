-- Foto profil pengguna (semua aktor). Berkas disimpan di disk (uploads/avatars/...),
-- kolom hanya menyimpan path publik '/uploads/...'.
ALTER TABLE users ADD COLUMN foto_profil VARCHAR(255) NULL AFTER unit_kerja;
