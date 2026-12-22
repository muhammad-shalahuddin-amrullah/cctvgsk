(() => {
  const STORAGE_KEY = "cctv_wringinanom_cameras_v2";
  const hlsInstances = new Map();
  const refreshTimers = new Map();
  const heartbeatTimers = new Map();
  const viewerIds = new Map();

  const gridEl = document.getElementById("camera-grid");
  const noticeEl = document.getElementById("notice-banner");
  const noticeTextEl = document.getElementById("notice-text");
  const clockEl = document.getElementById("wib-clock");
  const layoutGridBtn = document.getElementById("layout-grid");
  const layoutSingleBtn = document.getElementById("layout-single");
  const reloadAllBtn = document.getElementById("reload-all");
  const openSettingsBtn = document.getElementById("open-settings");
  const noticeConfigBtn = document.getElementById("notice-config-btn");
  const settingsDialog = document.getElementById("settings-dialog");
  const settingsForm = document.getElementById("settings-form");
  const settingsFieldsEl = document.getElementById("settings-fields");
  const closeSettingsBtn = document.getElementById("close-settings");
  const resetSettingsBtn = document.getElementById("reset-settings");
  const copyConfigBtn = document.getElementById("copy-config");

  const baseConfig = window.CCTV_CONFIG || {
    title: "CCTV Perempatan Wringinanom",
    sourceUrl: "https://cctvkanjeng.gresikkab.go.id/",
    originBaseUrl: "https://cctvkanjeng.gresikkab.go.id",
    proxyBaseUrl: "",
    heartbeatIntervalMs: 15000,
    cameras: []
  };

  function makeUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function normalizeBase(url) {
    return (url || "").trim().replace(/\/+$/, "");
  }

  function getActiveBase() {
    return normalizeBase(baseConfig.proxyBaseUrl) || normalizeBase(baseConfig.originBaseUrl);
  }

  function isCrossOriginToSource() {
    try {
      const targetOrigin = new URL(getActiveBase()).origin;
      return targetOrigin !== window.location.origin;
    } catch {
      return true;
    }
  }

  function resolveStreamUrl(cam) {
    const proxy = normalizeBase(baseConfig.proxyBaseUrl);
    if (proxy && cam.hlsPath) {
      return `${proxy}${cam.hlsPath}`;
    }
    return (cam.url || "").trim();
  }

  function getCameras() {
    const defaults = Array.isArray(baseConfig.cameras) ? baseConfig.cameras : [];
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.map((cam, idx) => ({
          id: cam.id || defaults[idx]?.id || `cam-${idx + 1}`,
          name: cam.name || defaults[idx]?.name || `Wringinanom ${idx + 1}`,
          location: cam.location || defaults[idx]?.location || "",
          type: cam.type || "hls",
          hlsPath: cam.hlsPath || defaults[idx]?.hlsPath || "",
          thumbnailPath: cam.thumbnailPath || defaults[idx]?.thumbnailPath || "",
          url: (cam.url || "").trim(),
          refreshMs: Number(cam.refreshMs) || 0
        }));
      }
    } catch {
      // Abaikan JSON rusak
    }
    return defaults.map((cam, idx) => ({
      id: cam.id || `cam-${idx + 1}`,
      name: cam.name || `Wringinanom ${idx + 1}`,
      location: cam.location || "",
      type: cam.type || "hls",
      hlsPath: cam.hlsPath || "",
      thumbnailPath: cam.thumbnailPath || "",
      url: (cam.url || "").trim(),
      refreshMs: Number(cam.refreshMs) || 0
    }));
  }

  let cameras = getCameras();

  function updateClock() {
    try {
      const now = new Date();
      const formatted = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(now);
      clockEl.textContent = `${formatted.replace(/\./g, ":")} WIB`;
    } catch {
      clockEl.textContent = new Date().toLocaleTimeString() + " WIB";
    }
  }

  function detectType(url, declaredType) {
    if (declaredType && declaredType !== "auto") return declaredType;
    const clean = url.split("?")[0].toLowerCase();
    if (clean.endsWith(".m3u8")) return "hls";
    if (/\.(jpg|jpeg|png|webp|gif)$/.test(clean) || clean.includes("mjpeg")) return "image";
    return "iframe";
  }

  function stopOnDemandStream(camId) {
    const viewerId = viewerIds.get(camId);
    if (!viewerId) return;
    viewerIds.delete(camId);
    const base = getActiveBase();
    if (!base) return;
    try {
      const url = `${base}/api/v1/public/cctv/${encodeURIComponent(camId)}/stop?viewer_id=${encodeURIComponent(viewerId)}`;
      fetch(url, { method: "POST", keepalive: true }).catch(() => {});
    } catch {
      // noop
    }
  }

  function cleanupCamera(id) {
    if (hlsInstances.has(id)) {
      try {
        hlsInstances.get(id).destroy();
      } catch {
        // noop
      }
      hlsInstances.delete(id);
    }
    if (refreshTimers.has(id)) {
      clearInterval(refreshTimers.get(id));
      refreshTimers.delete(id);
    }
    if (heartbeatTimers.has(id)) {
      clearInterval(heartbeatTimers.get(id));
      heartbeatTimers.delete(id);
    }
    stopOnDemandStream(id);
  }

  async function startOnDemandIfNeeded(cam) {
    if (!cam.hlsPath || !cam.id || cam.id.startsWith("cam-")) {
      return { ok: true, hlsUrl: resolveStreamUrl(cam) };
    }
    const base = getActiveBase();
    const viewerId = makeUuid();
    viewerIds.set(cam.id, viewerId);

    const startUrl = `${base}/api/v1/public/cctv/${encodeURIComponent(cam.id)}/start?viewer_id=${encodeURIComponent(viewerId)}&context=public&quality=auto`;
    const resp = await fetch(startUrl, { method: "POST" });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} saat memulai stream`);
    }
    const data = await resp.json().catch(() => ({}));
    const hlsUrl = data.hls_url ? `${base}${data.hls_url}` : resolveStreamUrl(cam);

    const hbMs = Number(baseConfig.heartbeatIntervalMs) || 15000;
    const hbTimer = setInterval(() => {
      const hbUrl = `${base}/api/v1/public/cctv/${encodeURIComponent(cam.id)}/heartbeat?viewer_id=${encodeURIComponent(viewerId)}`;
      fetch(hbUrl, { method: "POST" }).catch(() => {});
    }, hbMs);
    heartbeatTimers.set(cam.id, hbTimer);

    return { ok: true, hlsUrl };
  }

  function setStatus(card, state, label) {
    const badge = card.querySelector(".badge");
    badge.className = "badge";
    if (state === "live") badge.classList.add("is-live");
    if (state === "loading") badge.classList.add("is-loading");
    if (state === "error") badge.classList.add("is-error");
    badge.textContent = label;
  }

  function renderNotice() {
    const proxy = normalizeBase(baseConfig.proxyBaseUrl);
    if (!proxy && isCrossOriginToSource()) {
      noticeEl.hidden = false;
      noticeTextEl.innerHTML =
        `<strong>Pembatasan CORS/CORP dari server sumber.</strong> ` +
        `4 URL HLS Wringinanom sudah terisi, tetapi <code>cctvkanjeng.gresikkab.go.id</code> ` +
        `memakai stream <em>on-demand</em> (<code>POST /start</code>), mengirim ` +
        `<code>cross-origin-resource-policy: same-origin</code>, dan tidak mengirim header CORS. ` +
        `Browser GitHub Pages akan memblokir pemutaran langsung kecuali memakai proxy Anda sendiri di <code>proxyBaseUrl</code>.`;
      return;
    }
    noticeEl.hidden = true;
  }

  function renderEmptyState(container, title, desc, showOfficialLink) {
    container.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "empty-state";

    const icon = document.createElement("div");
    icon.className = "empty-icon";
    icon.textContent = "CAM";

    const h = document.createElement("p");
    h.className = "empty-title";
    h.textContent = title;

    const p = document.createElement("p");
    p.className = "empty-desc";
    p.textContent = desc;

    wrap.append(icon, h, p);

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.gap = "8px";
    actions.style.flexWrap = "wrap";
    actions.style.justifyContent = "center";

    if (showOfficialLink) {
      const link = document.createElement("a");
      link.href = baseConfig.sourceUrl || "https://cctvkanjeng.gresikkab.go.id/";
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "btn btn-sm btn-primary";
      link.textContent = "Buka di CCTV Kanjeng";
      actions.appendChild(link);
    }

    const cfgBtn = document.createElement("button");
    cfgBtn.type = "button";
    cfgBtn.className = "btn btn-sm";
    cfgBtn.textContent = "Atur Kamera";
    cfgBtn.addEventListener("click", openSettings);
    actions.appendChild(cfgBtn);

    wrap.appendChild(actions);
    container.appendChild(wrap);
  }

  function attachHls(card, wrap, cam, hlsUrl) {
    wrap.innerHTML = "";
    const video = document.createElement("video");
    video.controls = true;
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    wrap.appendChild(video);

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: true,
        manifestLoadingMaxRetry: 6,
        manifestLoadingRetryDelay: 1500
      });
      hlsInstances.set(cam.id, hls);
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        setStatus(card, "live", "Terhubung");
        video.play().catch(() => {});
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          cleanupCamera(cam.id);
          setStatus(card, "error", "Terblokir / offline");
          renderEmptyState(
            wrap,
            "Stream tidak dapat diputar langsung",
            "Server cctvkanjeng.gresikkab.go.id memblokir akses lintas-domain (CORS/CORP) atau stream on-demand belum aktif. Buka lewat situs resmi atau arahkan ke proxyBackend Anda di config.js.",
            true
          );
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = hlsUrl;
      video.addEventListener("loadedmetadata", () => setStatus(card, "live", "Terhubung"));
      video.addEventListener("error", () => {
        setStatus(card, "error", "Terblokir / offline");
        renderEmptyState(
          wrap,
          "Stream tidak dapat diputar langsung",
          "Pastikan browser mendukung HLS dan server mengizinkan akses CORS.",
          true
        );
      });
    } else {
      setStatus(card, "error", "HLS tidak didukung");
      renderEmptyState(
        wrap,
        "Browser tidak mendukung HLS",
        "Pastikan library hls.js dapat dimuat atau gunakan browser modern.",
        false
      );
    }
  }

  async function mountStream(card, cam) {
    cleanupCamera(cam.id);
    const wrap = card.querySelector(".player-wrap");
    const typeLabel = card.querySelector(".stream-type");
    const streamUrl = resolveStreamUrl(cam);

    if (!streamUrl) {
      typeLabel.textContent = "Tipe: belum diatur";
      setStatus(card, "idle", "Belum diatur");
      renderEmptyState(
        wrap,
        "URL stream belum diisi",
        "Masukkan URL stream melalui tombol Atur Kamera.",
        true
      );
      return;
    }

    const type = detectType(streamUrl, cam.type);
    typeLabel.textContent = `Tipe: ${type.toUpperCase()}`;
    setStatus(card, "loading", "Menghubungkan...");
    wrap.innerHTML = "";

    if (type === "hls") {
      try {
        const result = await startOnDemandIfNeeded(cam);
        attachHls(card, wrap, cam, result.hlsUrl || streamUrl);
      } catch {
        setStatus(card, "error", "CORS / Diblokir");
        renderEmptyState(
          wrap,
          "Diblokir kebijakan browser (CORS / CORP)",
          "Portal cctvkanjeng.gresikkab.go.id mewajibkan same-origin untuk API /start dan HLS (.m3u8). Dari GitHub Pages statis, buka langsung portal resmi atau gunakan proxy yang Anda kelola sendiri.",
          true
        );
      }
      return;
    }

    if (type === "image") {
      const img = document.createElement("img");
      img.alt = cam.name;
      const withCacheBust = (url) => {
        if (!cam.refreshMs) return url;
        const sep = url.includes("?") ? "&" : "?";
        return `${url}${sep}_ts=${Date.now()}`;
      };
      img.onload = () => setStatus(card, "live", "Aktif");
      img.onerror = () => setStatus(card, "error", "Gagal memuat");
      img.src = withCacheBust(streamUrl);
      wrap.appendChild(img);

      if (cam.refreshMs >= 1000) {
        const timer = setInterval(() => {
          img.src = withCacheBust(streamUrl);
        }, cam.refreshMs);
        refreshTimers.set(cam.id, timer);
      }
      return;
    }

    const iframe = document.createElement("iframe");
    iframe.title = cam.name;
    iframe.src = streamUrl;
    iframe.allowFullscreen = true;
    iframe.loading = "lazy";
    iframe.referrerPolicy = "no-referrer-when-downgrade";
    iframe.allow = "autoplay; fullscreen; picture-in-picture";
    iframe.addEventListener("load", () => setStatus(card, "live", "Embed aktif"));
    iframe.addEventListener("error", () => setStatus(card, "error", "Diblokir / gagal"));
    wrap.appendChild(iframe);
  }

  function renderGrid() {
    for (const cam of cameras) cleanupCamera(cam.id);
    gridEl.innerHTML = "";
    renderNotice();

    cameras.forEach((cam, idx) => {
      const card = document.createElement("article");
      card.className = "camera-card";
      card.dataset.camId = cam.id;

      card.innerHTML = `
        <div class="camera-head">
          <div class="camera-title-wrap">
            <h2 class="camera-title"></h2>
            <p class="camera-location"></p>
          </div>
          <div class="camera-meta">
            <span class="badge">Memuat</span>
          </div>
        </div>
        <div class="player-wrap"></div>
        <div class="camera-foot">
          <span class="stream-type">Tipe: -</span>
          <div class="camera-foot-actions">
            <button type="button" class="btn btn-sm js-reload">Muat ulang</button>
            <button type="button" class="btn btn-sm js-fullscreen">Layar penuh</button>
          </div>
        </div>
      `;

      card.querySelector(".camera-title").textContent = cam.name || `Wringinanom ${idx + 1}`;
      card.querySelector(".camera-location").textContent = cam.location || "Perempatan Wringinanom, Gresik";

      card.querySelector(".js-reload").addEventListener("click", () => mountStream(card, cam));
      card.querySelector(".js-fullscreen").addEventListener("click", () => {
        const target = card.querySelector(".player-wrap");
        if (target.requestFullscreen) target.requestFullscreen().catch(() => {});
      });

      gridEl.appendChild(card);
      mountStream(card, cam);
    });
  }

  function openSettings() {
    settingsFieldsEl.innerHTML = "";
    cameras.forEach((cam, idx) => {
      const card = document.createElement("div");
      card.className = "setting-card";
      card.innerHTML = `
        <h3>Kamera ${idx + 1}</h3>
        <div class="field-grid">
          <div class="field">
            <label for="name-${idx}">Nama Kamera</label>
            <input id="name-${idx}" name="name-${idx}" type="text" />
          </div>
          <div class="field">
            <label for="location-${idx}">Lokasi / Keterangan</label>
            <input id="location-${idx}" name="location-${idx}" type="text" />
          </div>
          <div class="field is-full">
            <label for="url-${idx}">URL Stream (.m3u8, embed/iframe, atau snapshot)</label>
            <input id="url-${idx}" name="url-${idx}" type="url" placeholder="https://..." />
          </div>
          <div class="field">
            <label for="type-${idx}">Tipe Stream</label>
            <select id="type-${idx}" name="type-${idx}">
              <option value="auto">Deteksi otomatis</option>
              <option value="hls">HLS (.m3u8)</option>
              <option value="iframe">Iframe / Embed URL</option>
              <option value="image">Gambar / Snapshot</option>
            </select>
          </div>
          <div class="field">
            <label for="refresh-${idx}">Auto-refresh snapshot (ms, opsional)</label>
            <input id="refresh-${idx}" name="refresh-${idx}" type="number" min="0" step="500" placeholder="0 (nonaktif)" />
          </div>
        </div>
      `;

      card.querySelector(`#name-${idx}`).value = cam.name || "";
      card.querySelector(`#location-${idx}`).value = cam.location || "";
      card.querySelector(`#url-${idx}`).value = cam.url || "";
      card.querySelector(`#type-${idx}`).value = cam.type || "auto";
      card.querySelector(`#refresh-${idx}`).value = cam.refreshMs || 0;
      settingsFieldsEl.appendChild(card);
    });

    settingsDialog.showModal();
  }

  function readSettingsForm() {
    return cameras.map((cam, idx) => ({
      id: cam.id || `cam-${idx + 1}`,
      name: document.getElementById(`name-${idx}`).value.trim() || `Wringinanom ${idx + 1}`,
      location: document.getElementById(`location-${idx}`).value.trim(),
      type: document.getElementById(`type-${idx}`).value || "auto",
      hlsPath: cam.hlsPath || "",
      thumbnailPath: cam.thumbnailPath || "",
      url: document.getElementById(`url-${idx}`).value.trim(),
      refreshMs: Math.max(0, Number(document.getElementById(`refresh-${idx}`).value) || 0)
    }));
  }

  function buildConfigJs(list) {
    const payload = {
      title: baseConfig.title || "CCTV Perempatan Wringinanom",
      subtitle: baseConfig.subtitle || "Dashboard Pemantauan 4 Titik · Sumber: cctvkanjeng.gresikkab.go.id",
      sourceUrl: baseConfig.sourceUrl || "https://cctvkanjeng.gresikkab.go.id/",
      locationId: baseConfig.locationId || "f19ddc86-f7c5-41c4-8473-97b1a0bb3701",
      originBaseUrl: baseConfig.originBaseUrl || "https://cctvkanjeng.gresikkab.go.id",
      proxyBaseUrl: baseConfig.proxyBaseUrl || "",
      heartbeatIntervalMs: Number(baseConfig.heartbeatIntervalMs) || 15000,
      cameras: list
    };
    return `window.CCTV_CONFIG = ${JSON.stringify(payload, null, 2)};\n`;
  }

  // Event listeners
  layoutGridBtn.addEventListener("click", () => {
    gridEl.classList.remove("is-single");
    layoutGridBtn.classList.add("is-active");
    layoutSingleBtn.classList.remove("is-active");
  });

  layoutSingleBtn.addEventListener("click", () => {
    gridEl.classList.add("is-single");
    layoutSingleBtn.classList.add("is-active");
    layoutGridBtn.classList.remove("is-active");
  });

  reloadAllBtn.addEventListener("click", renderGrid);
  openSettingsBtn.addEventListener("click", openSettings);
  noticeConfigBtn.addEventListener("click", openSettings);
  closeSettingsBtn.addEventListener("click", () => settingsDialog.close());

  settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    cameras = readSettingsForm();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cameras));
    settingsDialog.close();
    renderGrid();
  });

  resetSettingsBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    cameras = getCameras();
    settingsDialog.close();
    renderGrid();
  });

  copyConfigBtn.addEventListener("click", async () => {
    const content = buildConfigJs(readSettingsForm());
    try {
      await navigator.clipboard.writeText(content);
      copyConfigBtn.textContent = "Tersalin!";
      setTimeout(() => {
        copyConfigBtn.textContent = "Salin config.js";
      }, 1800);
    } catch {
      window.prompt("Salin isi config.js berikut:", content);
    }
  });

  window.addEventListener("beforeunload", () => {
    for (const cam of cameras) stopOnDemandStream(cam.id);
  });

  // Inisialisasi
  if (baseConfig.title) {
    document.getElementById("page-title").textContent = baseConfig.title;
  }
  if (baseConfig.sourceUrl) {
    const link = document.getElementById("source-link");
    link.href = baseConfig.sourceUrl;
  }

  updateClock();
  setInterval(updateClock, 1000);
  renderGrid();
})();
