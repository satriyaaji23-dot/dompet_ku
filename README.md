# DompetKu — Web Pengaturan & Monitoring Keuangan

Aplikasi web monitoring keuangan pribadi yang ringan, responsif, dan modular. Dibangun dengan HTML5, CSS3, dan Vanilla JavaScript (ES Modules) serta mendukung sinkronisasi **Firebase (Cloud Firestore + Authentication)** maupun penyimpanan lokal (`localStorage`).

## Struktur Folder

```text
monitoring-keuangan/
├── index.html              # Halaman utama aplikasi (Dashboard, Transaksi, Anggaran, Hutang, Backup)
├── login.html              # Halaman login & pendaftaran akun Firebase tersendiri
├── manifest.json           # Web App Manifest (PWA & PWABuilder Android APK)
├── sw.js                   # Service Worker untuk install app & cache shell offline
├── firestore.rules         # Aturan keamanan Cloud Firestore per pengguna
├── icons/                  # Ikon aplikasi PNG (192x192, 512x512, maskable, apple-touch-icon)
├── api/
│   └── scan-receipt.js     # Vercel Serverless Function untuk scan struk AI (Gemini Vision)
├── css/
│   └── style.css           # Styling modern, responsif mobile/desktop, & Dark/Light Mode
├── js/
│   ├── config.js           # Daftar kategori, dompet/rekening, penyedia PayLater, formatter Rupiah & tanggal
│   ├── firebase-config.js  # Konfigurasi project Firebase Web App
│   ├── firebase-service.js # Layanan Firebase Auth (Email/Google) & Cloud Firestore real-time
│   ├── login.js            # Controller halaman login & daftar akun (login.html)
│   ├── pwa.js              # Registrasi Service Worker & tombol Install Aplikasi
│   ├── receipt-scanner.js  # Kompresi foto struk & pemanggilan API /api/scan-receipt
│   ├── storage.js          # Penyimpanan LocalStorage, Ekspor Excel/CSV & Backup JSON
│   ├── charts.js           # Grafik Batang Arus Kas & Donut Kategori berbasis Canvas native
│   └── app.js              # Logika utama dashboard (CRUD transaksi, hutang/PayLater, anggaran & UI)
└── README.md               # Dokumentasi proyek
```

## Fitur Utama

1. **Sinkronisasi Cloud Firestore & Login Akun**: Dukungan login **Email/Password** dan **Google Sign-In**, lengkap dengan sinkronisasi real-time per akun pengguna serta fallback otomatis ke **Mode Lokal** bila Firebase belum dikonfigurasi.
2. **Dashboard Ringkasan**: Total saldo keseluruhan, pemasukan & pengeluaran per bulan, serta rasio tabungan (*savings rate*).
3. **Grafik Interaktif**: Grafik batang perbandingan arus kas 6 bulan terakhir dan grafik donut proporsi pengeluaran per kategori berbasis Canvas native.
4. **Manajemen Transaksi (CRUD)**: Tambah, edit, hapus, cari, dan filter transaksi berdasarkan periode, tipe, serta kategori.
5. **Kontrol Anggaran Bulanan**: Atur batas anggaran tiap kategori pengeluaran lengkap dengan indikator warna (*Hijau* aman, *Kuning* ≥80%, *Merah* ≥100%).
6. **Export & Backup**: Unduh laporan ke format **CSV** (siap dibuka di Microsoft Excel / Google Sheets) serta fitur Backup & Restore **JSON**.
7. **Mode Gelap & Terang**: Pilihan tema otomatis tersimpan di browser.
8. **Scan Struk Pembayaran (AI)**: Foto struk fisik atau pilih screenshot QRIS/transfer dari galeri untuk mengisi otomatis nominal, tanggal, kategori, dompet/metode, dan deskripsi transaksi (menggunakan Gemini Vision API melalui Vercel Serverless Function).

## Cara Mengaktifkan Scan Struk AI (Vercel + Gemini API)

1. Buka [Google AI Studio](https://aistudio.google.com/apikey) dan buat **API Key** gratis.
2. Buka dashboard project Anda di **Vercel → Settings → Environment Variables**.
3. Tambahkan variabel baru:
   - **Key:** `GEMINI_API_KEY`
   - **Value:** API Key dari Google AI Studio
   - *(Opsional)* `GEMINI_MODEL` jika ingin menentukan model tertentu (default otomatis fallback `gemini-3.5-flash-lite` → `gemini-flash-lite-latest`).
4. Simpan lalu lakukan **Redeploy** pada deployment terbaru di Vercel.
5. Buka modal **Tambah Transaksi** atau tombol **Scan Struk** untuk mulai memindai struk melalui Kamera atau Galeri.

## Cara Menyambungkan ke Firebase

1. **Buat Project Firebase**: Buka [Firebase Console](https://console.firebase.google.com), klik **Create a project**, lalu ikuti langkah hingga selesai.
2. **Daftarkan Web App**: Di halaman Project Overview, klik ikon Web (`</>`), masukkan nama aplikasi, lalu salin objek `firebaseConfig` yang diberikan.
3. **Isi Konfigurasi di Proyek**: Buka file `js/firebase-config.js` dan ganti nilai placeholder `firebaseConfig` dengan kredensial milik Anda.
4. **Aktifkan Authentication**:
   - Buka menu **Build → Authentication → Get started**.
   - Di tab **Sign-in method**, aktifkan **Email/Password** dan **Google**.
   - Jika menjalankan di domain custom selain `localhost`, tambahkan domain Anda pada **Settings → Authorized domains**.
5. **Aktifkan Cloud Firestore & Aturan Keamanan**:
   - Buka menu **Build → Firestore Database → Create database**.
   - Buka tab **Rules**, salin seluruh isi file `firestore.rules`, tempelkan di editor Rules, lalu klik **Publish**.
6. **Jalankan Melalui Local Server**:
   - **Penting:** Jangan membuka `index.html` langsung dengan protokol `file://`, karena ES Modules dan Google Sign-In memerlukan `http://localhost` atau `https://`.
   - Jalankan salah satu perintah berikut di folder proyek:
     ```bash
     npx serve .
     ```
     atau dengan Python:
     ```bash
     python -m http.server 8000
     ```
   - Buka `http://localhost:8000` (atau port yang ditampilkan terminal) di browser.
