# CCTV Perempatan Wringinanom — Static Dashboard

Dashboard pemantauan 4 kamera **CCTV Perempatan Wringinanom**, Kabupaten Gresik, yang siap di-deploy ke **GitHub Pages** tanpa *build step* maupun runtime Node.js.

## 1. Hasil Investigasi Arsitektur Sumber (`cctvkanjeng.gresikkab.go.id`)

Investigasi dilakukan pada halaman live, respons API, header HTTP, dan bundle JavaScript publik (`assets/index-BKT1gU5Y.js`, `assets/CctvPlayer-CLBEHNwJ.js`, `assets/PublicCctvPage-SiyhgvDV.js`, `assets/PublicMapPage-B_10SI3_.js`):

- **Deep-link lokasi resmi (tombol "Bagikan"):**
  `https://cctvkanjeng.gresikkab.go.id/lokasi/f19ddc86-f7c5-41c4-8473-97b1a0bb3701`
- **Rute aplikasi:** `/`, `/lokasi/:locationId`, `/login`, `/admin/*`. **Tidak ada** rute `/embed`, `/share`, `/watch`, atau `/cctv`.
- **Protokol video:** Hanya **HLS** (`.m3u8` + segmen `.ts` ≈ 2 detik, codec `h264`, resolusi `1280×720`, bitrate teramati `~372–587 kbps`). **Tidak ditemukan** endpoint WebRTC/WHEP, MJPEG, FLV, RTMP, atau WebSocket video. WebSocket `/ws/public-status` hanya mengirim status online/offline.

### 4 Kamera Terverifikasi (`PEREMPATAN WRINGINANOM`, `-7.39580, 112.53011`)

| No | Nama Kamera | Camera ID | HLS Path |
|----|-------------|-----------|----------|
| 1 | CCTV PEREMPATAN WRINGINANOM 1 | `197afbea-ad85-4fc4-a9e4-ae245d58fca6` | `/hls/cctv-perempatan-wringinanom-1/index.m3u8` |
| 2 | CCTV PEREMPATAN WRINGINANOM 2 | `1932a8dc-95ec-4f24-bf26-9b368f848417` | `/hls/cctv-perempatan-wringinanom-2/index.m3u8` |
| 3 | CCTV PEREMPATAN WRINGINANOM 3 | `22db87d4-76b7-4dd5-957b-d01e5f4b824b` | `/hls/cctv-perempatan-wringinanom-3/index.m3u8` |
| 4 | CCTV PEREMPATAN WRINGINANOM 4 | `ff2e5670-9524-4f4e-84c2-48a0c5b65ed9` | `/hls/cctv-perempatan-wringinanom-4/index.m3u8` |

### Siklus Sesi API Terverifikasi

1. **Start (on-demand):**
   `POST /api/v1/public/cctv/{camera_id}/start?viewer_id={uuid}&context=public&quality={auto|high|medium|low}`
   Mengembalikan `{ "ok": true, "hls_url": "/hls/.../index.m3u8", "mode": "passthrough", "stream_label": "primary" }`.
2. **Polling playlist:** Tunggu `300 ms`, lalu polling `GET {hls_url}` setiap `350 ms` (maks. `45×`) hingga `#EXTINF` tersedia.
3. **Heartbeat:** `POST /api/v1/public/cctv/{camera_id}/heartbeat?viewer_id={uuid}` setiap **`20000 ms` (20 detik)**.
4. **Stats (opsional):** `GET /api/v1/public/cctv/{camera_id}/stats` setiap `3000 ms`.
5. **Stop / cleanup:** `POST /api/v1/public/cctv/{camera_id}/stop?viewer_id={uuid}` saat `visibilitychange` (`document.hidden`), tombol **Hentikan**, ganti kamera, atau halaman ditutup.

### Pembatasan HTTP Aktual (Terverifikasi)

| Endpoint | `Access-Control-Allow-Origin` | `Cross-Origin-Resource-Policy` | `X-Frame-Options` |
|----------|-------------------------------|--------------------------------|-------------------|
| `/` | Tidak ada | `same-origin` | `SAMEORIGIN` |
| `/api/v1/public/cctv/{id}/start` | Tidak ada | `same-origin` | `SAMEORIGIN` |
| `/api/v1/public/cctv/{id}/heartbeat` | Tidak ada | `same-origin` | `SAMEORIGIN` |
| `/api/v1/public/cctv/{id}/stop` | Tidak ada | `same-origin` | `SAMEORIGIN` |
| `/hls/.../index.m3u8` | Tidak ada (`vary: Origin, Cookie, Sec-Fetch-Site`) | `same-origin` | `SAMEORIGIN` |

## 2. Perbandingan Opsi Implementasi

| Opsi | Status | Keterangan |
|------|--------|------------|
| **A. Integrasi langsung dari browser (GitHub Pages murni)** | Diblokir oleh server sumber | Browser memblokir `POST /start` dan `GET .m3u8` karena `same-origin` CORP dan tidak ada header CORS. |
| **B. Official Embed / Iframe** | Tidak tersedia | Tidak ada rute `/embed`; server mengirim `x-frame-options: SAMEORIGIN`. |
| **C. GitHub Pages + Deep-Link Resmi** | Berfungsi penuh saat ini | Menampilkan dashboard 4 kamera lengkap dengan tautan langsung ke `/lokasi/f19ddc86-f7c5-41c4-8473-97b1a0bb3701`. |
| **D. Frontend GitHub Pages + Backend Resmi (`proxyBaseUrl`)** | Berfungsi jika diotorisasi pengelola | Hanya sah jika Diskominfo Kab. Gresik mengizinkan *cross-origin access* atau menyediakan endpoint resmi yang diatur di `config.js`. |

## 3. Cara Deploy ke GitHub Pages

Repository ini sudah dilengkapi workflow [`.github/workflows/pages.yml`](./.github/workflows/pages.yml) (tanpa build Jekyll yang tidak perlu).

1. Commit dan push semua file ke branch `main`.
2. Di GitHub, buka **Settings → Pages → Build and deployment → Source** lalu pilih **GitHub Actions**.
3. Workflow akan otomatis memublikasikan file statis ke GitHub Pages setiap kali ada push ke `main`.

## 4. Struktur File

```text
/
├── index.html
├── config.js
├── app.js
├── styles.css
├── README.md
└── .github/
    └── workflows/
        └── pages.yml
```
