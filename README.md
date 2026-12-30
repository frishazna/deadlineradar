# DeadlineRadar — Radar Prioritas Tugas CeLOE & WhatsApp

Aplikasi web **client-side** (tanpa backend, tanpa API key, tanpa AI) yang menyatukan deadline tugas mahasiswa dari ekspor kalender **CeLOE (`.ics`)** dan **pesan grup WhatsApp** ke satu radar prioritas responsif (**Mobile 375px → Tablet Icon Rail 768px → Desktop Full-Screen 1280px+**).

## Fitur Utama & Penerapan Prinsip HCI (Survei n = 7)
- **Visibility of System Status**: Ringkasan jumlah tugas Terlewat, Mendesak (≤72 jam), Selesai, progress bar, waktu sinkronisasi terakhir CeLOE, status `localStorage`, hitung mundur otomatis setiap 30 detik, serta sorotan teks hasil deteksi regex.
- **Error Prevention**: Pratinjau ekstraksi WA & jadwal `.ics` dapat diperiksa/diedit sebelum disimpan, deteksi duplikat (`UID` `.ics` + kemiripan judul & tanggal), serta konfirmasi hapus/reset di dalam halaman (tanpa `alert()`, `confirm()`, atau `prompt()`).
- **Recognition over Recall**: Tab cepat **Tempel WA**, contoh pesan & sampel `.ics` siap klik, chip mata kuliah dari tugas yang sudah ada, pintasan tanggal (`Hari Ini`, `Besok`, `Lusa`, `+7 Hari`), panduan ekspor CeLOE 3 langkah, dan label waktu relatif.
- **Feedback**: Notifikasi toast instan dilengkapi tombol **Urungkan** (Undo) dan pesan galat spesifik untuk file `.ics` / `.json` tidak valid.
- **Cadangan & Ekspor Lokal**: Salin ringkasan rapi untuk WhatsApp, ekspor/pulihkan cadangan `.json`, dan ekspor jadwal gabungan ke `.ics`.

## Menjalankan Secara Lokal
```powershell
npm install
npm run dev
```

## Build Produksi & Deploy Publik
```powershell
npm run build
```
Hasil build statis berada di folder `dist/`. Proyek ini sudah dilengkapi `vercel.json`, `netlify.toml`, `public/manifest.webmanifest`, dan `public/sw.js` sehingga siap langsung dideploy ke:
1. **Vercel**: Jalankan `npx vercel --prod` atau hubungkan repo ke Vercel (build command: `npm run build`, output: `dist`).
2. **Netlify**: Drag-and-drop folder `dist/` ke Netlify Drop atau hubungkan repo (`netlify.toml` otomatis terbaca).
3. **Cloudflare Pages**: Build command `npm run build`, output directory `dist`.
