# Dashboard Iqbal

Dashboard pribadi (tahap 1: To-Do List). Bisa dibuka di browser, dan bisa di-**install di HP sebagai aplikasi** (PWA: punya ikon sendiri, layar penuh tanpa address bar, dan tetap jalan offline).

## Menjalankan di laptop
```bash
node server.js
```
Lalu buka http://localhost:5173

## Install di HP sebagai aplikasi
Service worker (yang dibutuhkan supaya bisa di-install) **wajib pakai HTTPS**, jadi aplikasinya perlu di-deploy dulu (gratis):
1. Upload folder ini ke **Netlify Drop** (https://app.netlify.com/drop), tinggal drag & drop foldernya. Bisa juga pakai GitHub Pages atau Vercel.
2. Buka link-nya di Chrome HP → menu ⋮ → **Install app / Tambahkan ke layar utama**.
3. Kalau butuh **file .apk** asli: masukin link tadi ke https://www.pwabuilder.com → Package for stores → Android, nanti dapet file APK-nya.

## Catatan
- Data task disimpan di perangkat masing-masing (localStorage), jadi data di HP dan di laptop **belum sinkron**. Sinkronisasi (pakai database/login) bisa ditambahin di tahap berikutnya.
- Struktur: `index.html`, `styles.css`, `app.js`, `manifest.webmanifest`, `sw.js`, `icons/`.
