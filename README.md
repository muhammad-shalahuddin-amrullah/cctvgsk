# CCTV Perempatan Wringinanom (GitHub Pages Static Site)

Website statis tanpa *build step* untuk menampilkan 4 titik kamera **CCTV Perempatan Wringinanom** dari `https://cctvkanjeng.gresikkab.go.id/`.

## Daftar 4 Kamera yang Terkonfigurasi

Lokasi: **PEREMPATAN WRINGINANOM** (`-7.3957966, 112.5301105`, Location ID: `f19ddc86-f7c5-41c4-8473-97b1a0bb3701`)

| No | Nama Kamera | Camera ID | HLS Stream URL |
|----|-------------|-----------|----------------|
| 1 | CCTV PEREMPATAN WRINGINANOM 1 | `197afbea-ad85-4fc4-a9e4-ae245d58fca6` | `https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-1/index.m3u8` |
| 2 | CCTV PEREMPATAN WRINGINANOM 2 | `1932a8dc-95ec-4f24-bf26-9b368f848417` | `https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-2/index.m3u8` |
| 3 | CCTV PEREMPATAN WRINGINANOM 3 | `22db87d4-76b7-4dd5-957b-d01e5f4b824b` | `https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-3/index.m3u8` |
| 4 | CCTV PEREMPATAN WRINGINANOM 4 | `ff2e5670-9524-4f4e-84c2-48a0c5b65ed9` | `https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-4/index.m3u8` |

## Keterbatasan Penting untuk GitHub Pages Murni

Saat diinspeksi, portal resmi `cctvkanjeng.gresikkab.go.id` menerapkan mekanisme berikut:

1. **Stream bersifat *on-demand*:** URL `.m3u8` akan mengembalikan `404` sebelum diaktifkan dengan:
   - `POST /api/v1/public/cctv/<camera_id>/start?viewer_id=<uuid>&context=public&quality=auto`
   - `POST /api/v1/public/cctv/<camera_id>/heartbeat?viewer_id=<uuid>` (untuk menjaga stream tetap hidup)
   - `POST /api/v1/public/cctv/<camera_id>/stop?viewer_id=<uuid>`
2. **Pembatasan *cross-origin* di browser:**
   - `x-frame-options: SAMEORIGIN` (tidak bisa di-embed dalam `<iframe>` dari GitHub Pages).
   - `cross-origin-resource-policy: same-origin` dan **tidak ada header `Access-Control-Allow-Origin` (CORS)** pada `/api/v1/...`, `/hls/.../index.m3u8`, `/hls/.../*.ts`, maupun `/uploads/thumbnails/...`.

Karena aturan keamanan browser tersebut, **frontend statis murni di GitHub Pages tidak dapat memutar stream langsung dari `cctvkanjeng.gresikkab.go.id` tanpa backend/proxy resmi yang menambahkan header CORS**.

- Kode di [`app.js`](./app.js) sudah mengimplementasikan siklus *on-demand* (`start` → `hls.js` → `heartbeat` → `stop`).
- Jika Anda memiliki proxy backend sendiri yang sah, isi properti `proxyBaseUrl` di [`config.js`](./config.js).

## Cara Deploy ke GitHub Pages

1. Upload semua file (`index.html`, `styles.css`, `app.js`, `config.js`, `README.md`) ke repository GitHub.
2. Buka **Settings → Pages**.
3. Pilih **Deploy from a branch** → branch `main`, folder `/ (root)`, lalu klik **Save**.
