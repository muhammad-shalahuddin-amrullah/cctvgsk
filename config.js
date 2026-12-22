/**
 * Konfigurasi 4 Kamera CCTV PEREMPATAN WRINGINANOM
 * Hasil investigasi teknis aktual terhadap https://cctvkanjeng.gresikkab.go.id/
 *
 * Lokasi ID : f19ddc86-f7c5-41c4-8473-97b1a0bb3701
 * Share URL : https://cctvkanjeng.gresikkab.go.id/lokasi/f19ddc86-f7c5-41c4-8473-97b1a0bb3701
 * Koordinat : -7.39579660211628, 112.53011047840118
 *
 * Pembatasan terverifikasi di server sumber:
 * - x-frame-options: SAMEORIGIN
 * - cross-origin-resource-policy: same-origin
 * - tanpa header Access-Control-Allow-Origin (CORS)
 * - vary: Origin, Cookie, Sec-Fetch-Site (pada /hls/.../index.m3u8)
 *
 * Jika pengelola menyediakan endpoint CORS/embed resmi atau Anda memiliki backend
 * yang sah dan diizinkan untuk meneruskan sesi, isi `proxyBaseUrl` di bawah.
 */
window.CCTV_CONFIG = {
  title: "CCTV Perempatan Wringinanom",
  subtitle: "Dashboard Pemantauan 4 Titik · Sumber: cctvkanjeng.gresikkab.go.id",
  sourceUrl: "https://cctvkanjeng.gresikkab.go.id/lokasi/f19ddc86-f7c5-41c4-8473-97b1a0bb3701",
  locationId: "f19ddc86-f7c5-41c4-8473-97b1a0bb3701",
  coordinates: {
    lat: -7.39579660211628,
    lng: 112.53011047840118
  },
  originBaseUrl: "https://cctvkanjeng.gresikkab.go.id",
  proxyBaseUrl: "",
  context: "public",
  defaultQuality: "auto",
  heartbeatIntervalMs: 20000,
  statsIntervalMs: 3000,
  manifestPollDelayMs: 300,
  manifestPollIntervalMs: 350,
  manifestPollMaxAttempts: 45,
  cameras: [
    {
      id: "197afbea-ad85-4fc4-a9e4-ae245d58fca6",
      name: "CCTV PEREMPATAN WRINGINANOM 1",
      location: "Perempatan Wringinanom (-7.39580, 112.53011)",
      slug: "cctv-perempatan-wringinanom-1",
      type: "hls",
      hlsPath: "/hls/cctv-perempatan-wringinanom-1/index.m3u8",
      thumbnailPath: "/uploads/thumbnails/197afbea-ad85-4fc4-a9e4-ae245d58fca6.jpg?v=1791972925",
      url: "https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-1/index.m3u8",
      refreshMs: 0
    },
    {
      id: "1932a8dc-95ec-4f24-bf26-9b368f848417",
      name: "CCTV PEREMPATAN WRINGINANOM 2",
      location: "Perempatan Perning Wringinanom 2 (-7.39580, 112.53011)",
      slug: "cctv-perempatan-wringinanom-2",
      type: "hls",
      hlsPath: "/hls/cctv-perempatan-wringinanom-2/index.m3u8",
      thumbnailPath: "/uploads/thumbnails/1932a8dc-95ec-4f24-bf26-9b368f848417.jpg?v=1791972955",
      url: "https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-2/index.m3u8",
      refreshMs: 0
    },
    {
      id: "22db87d4-76b7-4dd5-957b-d01e5f4b824b",
      name: "CCTV PEREMPATAN WRINGINANOM 3",
      location: "Perempatan Wringinanom (-7.39580, 112.53011)",
      slug: "cctv-perempatan-wringinanom-3",
      type: "hls",
      hlsPath: "/hls/cctv-perempatan-wringinanom-3/index.m3u8",
      thumbnailPath: "/uploads/thumbnails/22db87d4-76b7-4dd5-957b-d01e5f4b824b.jpg?v=1791972961",
      url: "https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-3/index.m3u8",
      refreshMs: 0
    },
    {
      id: "ff2e5670-9524-4f4e-84c2-48a0c5b65ed9",
      name: "CCTV PEREMPATAN WRINGINANOM 4",
      location: "Perempatan Perning Wringinanom 4 (-7.39580, 112.53011)",
      slug: "cctv-perempatan-wringinanom-4",
      type: "hls",
      hlsPath: "/hls/cctv-perempatan-wringinanom-4/index.m3u8",
      thumbnailPath: "/uploads/thumbnails/ff2e5670-9524-4f4e-84c2-48a0c5b65ed9.jpg?v=1791972975",
      url: "https://cctvkanjeng.gresikkab.go.id/hls/cctv-perempatan-wringinanom-4/index.m3u8",
      refreshMs: 0
    }
  ]
};
