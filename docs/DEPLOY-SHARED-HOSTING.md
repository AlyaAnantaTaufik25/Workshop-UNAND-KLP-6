# Deploy ke Shared Hosting (Hostinger Unlimited / Cloud)

Panduan ini menjalankan SERTA UNAND sebagai **Node.js web app** di shared hosting yang
tidak mengizinkan proses atau timer latar. Perbedaan dengan VPS/laptop:

| Hal | VPS / laptop | Shared hosting |
|---|---|---|
| Tugas terjadwal (email, pengingat, status kegiatan, tutup absensi, TTE otomatis) | timer di dalam server | `SCHEDULER_MODE=cron` + cronjob hosting memanggil `/api/v1/cron/run` tiap menit |
| Notifikasi real-time (SSE) | langsung | tetap dipakai; bila koneksi diputus, frontend mengecek notifikasi tiap 30–60 dtk |
| Unduh ZIP semua sertifikat | satu berkas | otomatis dipecah per 50 sertifikat bila lebih banyak (batas waktu request ±120 dtk) |
| Backup harian `mysqldump` | aktif | matikan (`BACKUP_ENABLED=false`), pakai backup harian bawaan hosting |

## 1. Siapkan database

1. hPanel → **Database → MySQL**: buat database dan user baru. Catat nama database, user, dan kata sandinya.
2. Ekspor database dari laptop:
   ```bash
   mysqldump -u root --single-transaction --default-character-set=utf8mb4 sim_workshop_unand > sim_workshop_unand.sql
   ```
3. hPanel → **phpMyAdmin** → pilih database baru → **Import** → unggah `sim_workshop_unand.sql`.
   Migrasi baru yang belum ada akan diterapkan otomatis saat server pertama kali menyala.

## 2. Buat Node.js web app

hPanel → **Websites → Tambah website → Node.js app**. Hubungkan repo GitHub (cabang `main`)
atau unggah ZIP repo. Isian (nama menu bisa sedikit berbeda):

| Isian | Nilai |
|---|---|
| Versi Node.js | 20 atau lebih baru |
| Root aplikasi | folder utama repo (yang berisi `package.json`, `backend/`, `frontend/`) |
| Build command | `npm run install:all` (memasang dependensi backend & frontend sekaligus build frontend) |
| Start command | `npm start` |
| Package manager | `npm` |
| Entry file | `backend/src/server.js` |

`frontend/dist` tidak ikut di Git; `install:all` sudah menyertakan `npm run build`.

## 3. Environment variables

Isi lewat menu **Environment variables** aplikasi (lebih aman daripada berkas `.env`, dan tidak
hilang saat deploy ulang):

```
NODE_ENV=production
TRUST_PROXY=1
API_PREFIX=/api/v1

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=<user database hPanel>
DB_PASSWORD=<sandi database>
DB_NAME=<nama database hPanel>
DB_CONNECTION_LIMIT=10

JWT_SECRET=<acak, minimal 32 karakter>
APP_URL=https://serta-unand.site
PUBLIC_URL=https://serta-unand.site
PUBLIC_WEB_URL=https://serta-unand.site
CORS_ORIGIN=https://serta-unand.site

SCHEDULER_MODE=cron
CRON_SECRET=<acak, minimal 16 karakter>
BACKUP_ENABLED=false

UPLOAD_DIR=/home/<user-hosting>/serta-uploads

SMTP_HOST=...        # salin dari backend/.env di laptop
SMTP_PORT=...
SMTP_SECURE=...
SMTP_USER=...
SMTP_PASS=...
MAIL_FROM=...

FCM_SERVICE_ACCOUNT_JSON=<isi base64 firebase-service-account.json>
```

- `PORT` tidak perlu diisi; hosting memberikannya sendiri.
- **`UPLOAD_DIR` harus di luar folder aplikasi.** Kalau tidak, foto dan berkas upload bisa
  terhapus setiap kali deploy ulang. Jalur home bisa dilihat di File Manager.
- Base64 untuk FCM (PowerShell, di laptop):
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes("backend\firebase-service-account.json"))`

## 4. Pindahkan berkas upload

Kompres folder `backend/uploads` di laptop, unggah lewat **File Manager** ke folder `UPLOAD_DIR`,
lalu ekstrak. Isinya harus langsung berupa subfolder upload (bukan `uploads/uploads/...`).

## 5. Cronjob

hPanel → **Advanced → Cron Jobs** → perintah kustom, jadwal **setiap menit** (`* * * * *`;
bila minimal 5 menit, pakai itu):

```
curl -fsS -H "X-Cron-Key: <CRON_SECRET>" https://serta-unand.site/api/v1/cron/run > /dev/null
```

Uji manual di browser: `https://serta-unand.site/api/v1/cron/run?key=<CRON_SECRET>&semua=1`
harus mengembalikan `"success": true`. Tanpa `CRON_SECRET` endpoint ini nonaktif (404).

## 6. Domain

1. hPanel → hubungkan domain `serta-unand.site` ke aplikasi; aktifkan SSL.
2. Di pengelola DNS domain (Cloudflare, bila masih di sana): hapus record CNAME milik tunnel,
   lalu buat record **A** ke IP hosting yang tertera di hPanel (atau pindahkan nameserver ke Hostinger).
3. Setelah situs terbuka dari hosting, matikan tunnel `cloudflared` di laptop.

Aplikasi mobile memakai `https://serta-unand.site`, jadi tidak perlu build APK ulang.

## 7. Update kode berikutnya

`git push` ke `main`, lalu di hPanel tekan **Redeploy** (atau aktifkan auto-deploy dari GitHub).
Migrasi database berjalan otomatis saat aplikasi menyala.

## Cek setelah deploy

- `https://serta-unand.site/api/v1/health` → `success: true`
- Login semua peran, buka notifikasi, coba presensi QR
- Respons uji cron menampilkan tugas `kirim email`, `status kegiatan otomatis`, dan lainnya dengan `ok: true`
