# Melihat data yang sama dengan laptop utama

Kalau setelah `git pull` fitur terlihat "belum ada" atau datanya beda, biasanya database di laptop kamu
masih versi lama, belum dimigrasi, atau berasal dari ekspor lama. Kode di Git **tidak membawa data**.
Ada tiga cara, pilih sesuai kebutuhan.

## 0. Wajib setiap selesai `git pull`

```bash
cd backend && npm install && npm run dev     # migrasi baru otomatis dijalankan saat server start
cd frontend && npm install && npm run build  # server :5000 menyajikan frontend/dist
```

Server menjalankan migrasi yang belum terpasang setiap kali start (`AUTO_MIGRATE=false` untuk mematikan).
Di log muncul `[Migrate] N migrasi baru diterapkan otomatis` (atau tidak ada pesan bila sudah terbaru). Kalau masih pakai `dist` lama, perubahan
tampilan tidak akan kelihatan, jadi jalankan `npm run build` lagi.

## 1. Cukup mengecek atau mereview fitur: buka aplikasi di laptop utama (paling akurat)

Data, foto, tanda tangan, dan stempel semuanya persis sama, dan tidak perlu install apa pun.

- **Satu Wi-Fi atau hotspot:** pemilik laptop utama menjalankan backend, lalu teman membuka
  `http://<IP-laptop-utama>:5000`. Cek IP dengan `ipconfig` (IPv4 Address).
  Kalau tidak bisa dibuka, izinkan port 5000 di Windows Firewall (jaringan Private).
- **Beda jaringan:** pemilik laptop menjalankan `C:\laragon\bin\ngrok\ngrok.exe http 5000` lalu membagikan
  link `https://....ngrok-free.app` ke tim. Link mati saat ngrok ditutup.

## 2. Ngoding di laptop sendiri tapi memakai database laptop utama

Backend kamu tetap jalan lokal, tapi `.env` diarahkan ke MySQL laptop utama.

**Di laptop utama (sekali saja):**
1. Buat akun MySQL khusus tim dengan menjalankan `backend/database/tools/akun-tim.sql`
   (ganti dulu kata sandinya di file itu):
   ```bash
   mysql -uroot < backend/database/tools/akun-tim.sql
   ```
2. Pastikan MySQL menerima koneksi jaringan. Di `my.ini` bagian `[mysqld]` isi `bind-address=0.0.0.0`
   lalu restart MySQL, dan izinkan port 3306 di Windows Firewall (jaringan Private saja).
3. Bagikan IP laptop (`ipconfig`), atau IP Tailscale kalau beda jaringan.

**Di laptop teman (`backend/.env`):**
```env
DB_HOST=192.168.x.x        # IP laptop utama
DB_PORT=3306
DB_USER=workshop_tim
DB_PASSWORD=<kata sandi dari pemilik>
DB_NAME=sim_workshop_unand
AUTO_MIGRATE=false         # migrasi hanya dijalankan laptop utama
```

Catatan:
- Laptop utama harus menyala dan MySQL-nya aktif.
- Foto, tanda tangan, dan stempel tersimpan sebagai berkas di `backend/uploads` laptop utama, bukan di
  database. Gambar-gambar itu tidak tampil di laptop teman. Untuk mengecek tampilan, pakai cara 1.
- `npm test` di laptop teman tetap memakai MySQL lokal masing-masing. Jangan arahkan tes ke
  laptop utama.
- Semua perubahan data dari laptop teman langsung masuk ke database laptop utama.

## 3. Salinan database (offline)

Pemilik laptop utama mengekspor database lalu mengirim berkasnya lewat Drive atau WA (bukan lewat Git):
```bash
mysqldump -uroot --routines sim_workshop_unand > sim_workshop_unand.sql
```
Teman mengimpor dengan `mysql -uroot sim_workshop_unand < sim_workshop_unand.sql`, lalu menjalankan
`npm run dev` (migrasi yang kurang otomatis dipasang). Data ini salinan, jadi tidak ikut berubah
setelah diimpor.

> Ekspor database **jangan di-commit ke Git** (`database-export/` sudah ada di `.gitignore`), karena
> isinya data pengguna (email, hash kata sandi, dan sebagainya).
