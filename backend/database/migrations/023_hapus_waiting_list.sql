-- Fitur waiting list dihapus: bila kuota penuh pendaftaran ditolak.
-- Antrean yang masih ada dibatalkan; kolom dibiarkan (migrasi bersifat bertambah) tetapi tidak dipakai lagi.
UPDATE `registrations` SET `status` = 'dibatalkan', `queue_no` = NULL, `cancelled_at` = COALESCE(`cancelled_at`, NOW()) WHERE `status` = 'waiting';
UPDATE `workshops` SET `waiting_list` = 0 WHERE `waiting_list` <> 0;
