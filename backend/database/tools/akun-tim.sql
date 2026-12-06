-- Akun MySQL untuk teman satu tim yang ingin memakai database laptop utama (lihat docs/BERBAGI-DATABASE.md).
-- Hak akses hanya ke database aplikasi: baca/tulis data, TANPA hak mengubah struktur tabel
-- (migrasi hanya dijalankan laptop utama).
-- GANTI kata sandi di bawah sebelum dijalankan:  mysql -uroot < backend/database/tools/akun-tim.sql

CREATE USER IF NOT EXISTS 'workshop_tim'@'%' IDENTIFIED BY 'GANTI_KATA_SANDI_INI';
GRANT SELECT, INSERT, UPDATE, DELETE ON `sim_workshop_unand`.* TO 'workshop_tim'@'%';
FLUSH PRIVILEGES;

-- Mencabut akses:
--   DROP USER 'workshop_tim'@'%';
