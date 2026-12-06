# Push notification aplikasi mobile (Firebase Cloud Messaging)

Setiap notifikasi lonceng untuk peserta juga dikirim sebagai push ke HP, sehingga tetap sampai
walau aplikasi sedang tertutup. Contohnya:

- pengingat H-1
- link pertemuan tersedia atau diperbarui
- sertifikat sudah terbit atau dikirim ulang
- absensi dibuka
- naik dari waiting list
- kegiatan dibatalkan

Mengetuk notifikasi di HP membuka layar yang sesuai di aplikasi.

Tanpa konfigurasi di bawah ini, push **nonaktif**. Aplikasi dan server tetap berjalan normal:
notifikasi tampil di lonceng, ada banner real-time saat aplikasi dibuka, dan email tetap dikirim.

## 1. Buat project Firebase (sekali)

1. Buka <https://console.firebase.google.com>, lalu **Add project**. Google Analytics tidak wajib.
2. **Add app → Android**. Isi package name `id.ac.unand.workshop_peserta`.
   Berkas `google-services.json` **tidak perlu** dipasang, karena aplikasi membaca konfigurasi dari
   `env/dev.json`.
3. **Project settings → General → Your apps (Android)**, lalu catat nilai berikut:
   - `apiKey`: Web API Key, atau `current_key` di `google-services.json`
   - `appId`: format `1:1234567890:android:abc...`
   - `messagingSenderId`: Project number
   - `projectId`

## 2. Aplikasi mobile: `mobile/env/dev.json` (tidak di-commit)

```json
{
  "API_BASE_URL": "http://10.0.2.2:5000/api/v1",
  "FIREBASE_API_KEY": "AIza...",
  "FIREBASE_APP_ID": "1:1234567890:android:abcdef",
  "FIREBASE_SENDER_ID": "1234567890",
  "FIREBASE_PROJECT_ID": "sim-workshop-unand"
}
```

Jalankan atau build dengan `flutter run --dart-define-from-file=env/dev.json`
(atau `flutter build apk --dart-define-from-file=env/dev.json`).

Saat login pertama, Android 13+ akan meminta izin notifikasi. Setelah diizinkan, token perangkat
terdaftar otomatis ke server lewat `POST /api/v1/notifications/devices`, dan dilepas lagi saat logout.

## 3. Server: service account (tidak di-commit)

1. Buka **Project settings → Service accounts → Generate new private key**. Berkas JSON akan terunduh.
2. Simpan berkas itu di `backend/firebase-service-account.json`. Nama ini sudah masuk `.gitignore`,
   **jangan di-commit**.
3. Tambahkan baris berikut di `backend/.env`:
   ```env
   FCM_SERVICE_ACCOUNT_FILE=./firebase-service-account.json
   # atau isi JSON-nya langsung / base64-nya (cocok untuk hosting):
   # FCM_SERVICE_ACCOUNT_JSON=eyJ0eXBlIjoi...
   ```
4. Restart backend.

Token perangkat yang sudah tidak berlaku (misalnya aplikasi di-uninstall) dihapus otomatis saat
pengiriman ditolak FCM.

## Cek cepat

Login di aplikasi (HP atau emulator dengan Google Play), lalu tutup aplikasinya. Dari portal Humas,
buka absensi pada kegiatan yang diikuti akun itu. Notifikasi "Absensi dibuka" harus muncul di HP.
