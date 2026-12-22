(() => {
  const STORAGE_KEY = "cctv_wringinanom_state_v3";

  const sessions = new Map(); // camId -> { hls, heartbeatTimer, statsTimer, refreshTimer, viewerId, aborted, running }
  const cardRefs = new Map(); // camId -> DOM article

  const gridEl = document.getElementById("camera-grid");
  const noticeEl = document.getElementById("notice-banner");
  const noticeTextEl = document.getElementById("notice-text");
  const clockEl = document.getElementById("wib-clock");
  const qualitySelect = document.getElementById("quality-select");
  const layoutGridBtn = document.getElementById("layout-grid");
  const layoutSingleBtn = document.getElementById("layout-single");
  const reloadAllBtn = document.getElementById("reload-all");
  const openSettingsBtn = document.getElementById("open-settings");
  const noticeConfigBtn = document.getElementById("notice-config-btn");
  const settingsDialog = document.getElementById("settings-dialog");
  const settingsForm = document.getElementById("settings-form");
  const proxyInput = document.getElementById("proxy-base-url");
  const settingsFieldsEl = document.getElementById("settings-fields");
  const closeSettingsBtn = document.getElementById("close-settings");
  const resetSettingsBtn = document.getElementById("reset-settings");
  const copyConfigBtn = document.getElementById("copy-config");

  const baseConfig = window.CCTV_CONFIG || {
    title: "CCTV Perempatan Wringinanom",
    sourceUrl: "https://cctvkanjeng.gresikkab.go.id/lokasi/f19ddc86-f7c5-41c4-8473-97b1a0bb3701",
    locationId: "f19ddc86-f7c5-41c4-8473-97b1a0bb3701",
    originBaseUrl: "https://cctvkanjeng.gresikkab.go.id",
    proxyBaseUrl: "",
    context: "public",
    defaultQuality: "auto",
    heartbeatIntervalMs: 20000,
    statsIntervalMs: 3000,
    manifestPollDelayMs: 300,
    manifestPollIntervalMs: 350,
    manifestPollMaxAttempts: 45,
    cameras: []
  };

  function normalizeBase(url) {
    return (url || "").trim().replace(/\/+$/, "");
  }

  function loadState() {
    const defaults = Array.isArray(baseConfig.cameras) ? baseConfig.cameras : [];
    const baseState = {
      proxyBaseUrl: normalizeBase(baseConfig.proxyBaseUrl),
      quality: baseConfig.defaultQuality || "auto",
      cameras: defaults.map((cam, idx) => ({
        id: cam.id || `cam-${idx + 1}`,
        name: cam.name || `Wringinanom ${idx + 1}`,
        location: cam.location || "Perempatan Wringinanom, Gresik",
        slug: cam.slug || "",
        type: cam.type || "hls",
        hlsPath: cam.hlsPath || "",
        thumbnailPath: cam.thumbnailPath || "",
        url: (cam.url || "").trim(),
        refreshMs: Number(cam.refreshMs) || 0
      }))
    };

    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (saved && Array.isArray(saved.cameras) && saved.cameras.length > 0) {
        return {
          proxyBaseUrl: normalizeBase(saved.proxyBaseUrl),
          quality: saved.quality || baseState.quality,
          cameras: saved.cameras.map((cam, idx) => ({
            id: cam.id || baseState.cameras[idx]?.id || `cam-${idx + 1}`,
            name: cam.name || baseState.cameras[idx]?.name || `Wringinanom ${idx + 1}`,
            location: cam.location || baseState.cameras[idx]?.location || "",
            slug: cam.slug || baseState.cameras[idx]?.slug || "",
            type: cam.type || "hls",
            hlsPath: cam.hlsPath || baseState.cameras[idx]?.hlsPath || "",
            thumbnailPath: cam.thumbnailPath || baseState.cameras[idx]?.thumbnailPath || "",
            url: (cam.url || "").trim(),
            refreshMs: Number(cam.refreshMs) || 0
          }))
        };
      }
    } catch {
      // Abaikan JSON rusak
    }
    return baseState;
  }

  let state = loadState();
  qualitySelect.value = state.quality;

  function makeUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `viewer-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  }

  function getActiveBase() {
    return normalizeBase(state.proxyBaseUrl) || normalizeBase(baseConfig.originBaseUrl);
  }

  function isCrossOriginToActiveBase() {
    try {
      return new URL(getActiveBase()).origin !== window.location.origin;
    } catch {
      return true;
    }
  }

  function resolveStreamUrl(cam) {
    const proxy = normalizeBase(state.proxyBaseUrl);
    if (proxy && cam.hlsPath) {
      return `${proxy}${cam.hlsPath}`;
    }
    return (cam.url || "").trim();
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function updateClock() {
    try {
      const formatted = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
      }).format(new Date());
      clockEl.textContent = `${formatted.replace(/\./g, ":")} WIB`;
    } catch {
      clockEl.textContent = `${new Date().toLocaleTimeString()} WIB`;
    }
  }

  function detectType(url, declaredType) {
    if (declaredType && declaredType !== "auto") return declaredType;
    const clean = url.split("?")[0].toLowerCase();
    if (clean.endsWith(".m3u8")) return "hls";
    if (/\.(jpg|jpeg|png|webp|gif)$/.test(clean) || clean.includes("mjpeg")) return "image";
    return "iframe";
  }

  function setStatus(card, kind, label) {
    const badge = card.querySelector(".badge");
    badge.className = "badge";
    if (kind === "live") badge.classList.add("is-live");
    if (kind === "loading") badge.classList.add("is-loading");
    if (kind === "error") badge.classList.add("is-error");
    badge.textContent = label;
  }

  function setToggleButton(card, running) {
    const btn = card.querySelector(".js-toggle");
    if (!btn) return;
    btn.textContent = running ? "Hentikan" : "Mulai";
    btn.dataset.running = running ? "1" : "0";
  }

  function setTelemetry(card, text) {
    const el = card.querySelector(".telemetry");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      el.textContent = "";
    } else {
      el.hidden = false;
      el.textContent = text;
    }
  }

  function stopCamera(camId, { sendStop = true, updateUi = false } = {}) {
    const session = sessions.get(camId);
    if (session) {
      session.aborted = true;
      session.running = false;
      if (session.hls) {
        try {
          session.hls.destroy();
        } catch {
          // noop
        }
      }
      if (session.heartbeatTimer) clearInterval(session.heartbeatTimer);
      if (session.statsTimer) clearInterval(session.statsTimer);
      if (session.refreshTimer) clearInterval(session.refreshTimer);

      if (sendStop && session.viewerId) {
        const base = getActiveBase();
        if (base) {
          const stopUrl = `${base}/api/v1/public/cctv/${encodeURIComponent(camId)}/stop?viewer_id=${encodeURIComponent(session.viewerId)}`;
          fetch(stopUrl, { method: "POST" }).catch(() => {});
        }
      }
      sessions.delete(camId);
    }

    if (updateUi) {
      const card = cardRefs.get(camId);
      if (card) {
        setToggleButton(card, false);
        setTelemetry(card, "");
        setStatus(card, "idle", "Dihentikan");
        renderStateOverlay(
          card.querySelector(".player-wrap"),
          "Stream dihentikan",
          "Klik tombol Mulai untuk mengaktifkan ulang sesi kamera ini.",
          true
        );
      }
    }
  }

  function renderNotice() {
    const proxy = normalizeBase(state.proxyBaseUrl);
    if (!proxy && isCrossOriginToActiveBase()) {
      noticeEl.hidden = false;
      noticeTextEl.textContent = "";

      const strong = document.createElement("strong");
      strong.textContent = "Pembatasan cross-origin terverifikasi di server sumber. ";

      const text1 = document.createTextNode(
        "Portal cctvkanjeng.gresikkab.go.id mengirim "
      );
      const code1 = document.createElement("code");
      code1.textContent = "cross-origin-resource-policy: same-origin";
      const text2 = document.createTextNode(", ");
      const code2 = document.createElement("code");
      code2.textContent = "x-frame-options: SAMEORIGIN";
      const text3 = document.createTextNode(
        ", dan tidak mengirim header CORS pada API /start maupun HLS (.m3u8). " +
        "Dari GitHub Pages murni tanpa backend/proxy resmi, gunakan tombol di samping untuk membuka ke-4 kamera langsung di portal resmi, atau isi "
      );
      const code3 = document.createElement("code");
      code3.textContent = "proxyBaseUrl";
      const text4 = document.createTextNode(" jika Anda memiliki proxy yang diizinkan.");

      noticeTextEl.append(strong, text1, code1, text2, code2, text3, code3, text4);
      return;
    }
    noticeEl.hidden = true;
  }

  function renderStateOverlay(container, title, desc, showOfficialLink) {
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

    const actions = document.createElement("div");
    actions.className = "overlay-actions";

    if (showOfficialLink) {
      const link = document.createElement("a");
      link.href = baseConfig.sourceUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "btn btn-sm btn-primary";
      link.textContent = "Buka di CCTV Kanjeng";
      actions.appendChild(link);
    }

    const cfgBtn = document.createElement("button");
    cfgBtn.type = "button";
    cfgBtn.className = "btn btn-sm";
    cfgBtn.textContent = "Atur Proxy / URL";
    cfgBtn.addEventListener("click", openSettings);
    actions.appendChild(cfgBtn);

    wrap.append(icon, h, p, actions);
    container.appendChild(wrap);
  }

  async function waitForPlaylist(hlsUrl, session) {
    const initialDelay = Number(baseConfig.manifestPollDelayMs) || 300;
    const intervalMs = Number(baseConfig.manifestPollIntervalMs) || 350;
    const maxAttempts = Number(baseConfig.manifestPollMaxAttempts) || 45;

    await sleep(initialDelay);
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (session.aborted) return false;
      const resp = await fetch(hlsUrl, { method: "GET", cache: "no-store" });
      if (resp.ok) {
        const text = await resp.text();
        if (text.includes("#EXTINF")) return true;
      }
      await sleep(intervalMs);
    }
    return false;
  }

  function startStatsPolling(card, cam, session) {
    const base = getActiveBase();
    const intervalMs = Number(baseConfig.statsIntervalMs) || 3000;
    const statsUrl = `${base}/api/v1/public/cctv/${encodeURIComponent(cam.id)}/stats`;

    const poll = async () => {
      if (session.aborted) return;
      try {
        const resp = await fetch(statsUrl, { cache: "no-store" });
        if (!resp.ok) return;
        const data = await resp.json();
        if (!data || !data.ok) return;
        const parts = [];
        if (data.codec) parts.push(String(data.codec).toUpperCase());
        if (typeof data.bitrate_kbps === "number") parts.push(`${Math.round(data.bitrate_kbps)} kbps`);
        if (typeof data.viewers === "number") parts.push(`${data.viewers} viewer`);
        if (data.mode) parts.push(data.mode);
        setTelemetry(card, parts.join(" · "));
      } catch {
        // Jangan tampilkan data palsu jika stats gagal
      }
    };

    poll();
    session.statsTimer = setInterval(poll, intervalMs);
  }

  function attachHls(card, wrap, cam, hlsUrl, session) {
    wrap.innerHTML = "";
    const video = document.createElement("video");
    video.controls = true;
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    wrap.appendChild(video);

    video.addEventListener("playing", () => {
      if (!session.aborted) {
        setStatus(card, "live", "LIVE");
      }
    });

    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: true
      });
      session.hls = hls;
      hls.loadSource(hlsUrl);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (session.aborted) return;
        setStatus(card, "loading", "Memulai video...");
        video.play().catch(() => {
          setStatus(card, "loading", "Klik play untuk mulai");
        });
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (session.aborted || !data.fatal) return;
        stopCamera(cam.id, { sendStop: true, updateUi: false });
        setToggleButton(card, false);
        setTelemetry(card, "");
        setStatus(card, "error", "Gagal memutar");
        renderStateOverlay(
          wrap,
          "Stream HLS gagal diputar",
          "Pastikan server mengizinkan CORS/CORP atau gunakan proxyBaseUrl yang sah di config.js.",
          true
        );
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = hlsUrl;
      video.addEventListener("error", () => {
        if (session.aborted) return;
        setStatus(card, "error", "Gagal memutar");
        renderStateOverlay(
          wrap,
          "Stream HLS gagal diputar",
          "Pastikan server mengizinkan CORS/CORP atau gunakan browser yang mendukung HLS.",
          true
        );
      });
    } else {
      setStatus(card, "error", "HLS tidak didukung");
      renderStateOverlay(
        wrap,
        "Browser tidak mendukung HLS",
        "Pastikan hls.js dapat dimuat atau gunakan browser modern.",
        false
      );
    }
  }

  async function startCamera(card, cam) {
    stopCamera(cam.id, { sendStop: true, updateUi: false });

    const wrap = card.querySelector(".player-wrap");
    const typeLabel = card.querySelector(".stream-type");
    const streamUrl = resolveStreamUrl(cam);

    if (!streamUrl) {
      typeLabel.textContent = "Tipe: belum diatur";
      setToggleButton(card, false);
      setStatus(card, "idle", "Belum diatur");
      renderStateOverlay(wrap, "URL stream belum diisi", "Masukkan URL stream melalui tombol Atur Kamera.", true);
      return;
    }

    const type = detectType(streamUrl, cam.type);
    typeLabel.textContent = `Tipe: ${type.toUpperCase()} · ID: ${cam.id.slice(0, 8)}…`;
    setTelemetry(card, "");

    const session = {
      hls: null,
      heartbeatTimer: null,
      statsTimer: null,
      refreshTimer: null,
      viewerId: null,
      aborted: false,
      running: true
    };
    sessions.set(cam.id, session);
    setToggleButton(card, true);

    if (type === "image") {
      setStatus(card, "loading", "Memuat gambar...");
      wrap.innerHTML = "";
      const img = document.createElement("img");
      img.alt = cam.name;
      const cacheBust = (url) => {
        if (!cam.refreshMs) return url;
        const sep = url.includes("?") ? "&" : "?";
        return `${url}${sep}_ts=${Date.now()}`;
      };
      img.onload = () => {
        if (!session.aborted) setStatus(card, "live", "Aktif");
      };
      img.onerror = () => {
        if (!session.aborted) {
          setStatus(card, "error", "Gagal memuat");
          renderStateOverlay(wrap, "Gambar tidak dapat dimuat", "Server sumber mungkin memblokir hotlinking/CORP.", true);
        }
      };
      img.src = cacheBust(streamUrl);
      wrap.appendChild(img);

      if (cam.refreshMs >= 1000) {
        session.refreshTimer = setInterval(() => {
          img.src = cacheBust(streamUrl);
        }, cam.refreshMs);
      }
      return;
    }

    if (type === "iframe") {
      setStatus(card, "loading", "Memuat embed...");
      wrap.innerHTML = "";
      const iframe = document.createElement("iframe");
      iframe.title = cam.name;
      iframe.src = streamUrl;
      iframe.allowFullscreen = true;
      iframe.loading = "lazy";
      iframe.allow = "autoplay; fullscreen; picture-in-picture";
      iframe.addEventListener("load", () => {
        if (!session.aborted) setStatus(card, "live", "Embed dimuat");
      });
      iframe.addEventListener("error", () => {
        if (!session.aborted) setStatus(card, "error", "Embed diblokir");
      });
      wrap.appendChild(iframe);
      return;
    }

    // HLS on-demand sesuai arsitektur aktual cctvkanjeng.gresikkab.go.id
    const isManagedCamera = Boolean(cam.hlsPath && cam.id && !cam.id.startsWith("cam-"));
    if (!isManagedCamera) {
      setStatus(card, "loading", "Menghubungkan HLS...");
      attachHls(card, wrap, cam, streamUrl, session);
      return;
    }

    const base = getActiveBase();
    const viewerId = makeUuid();
    session.viewerId = viewerId;
    const context = baseConfig.context || "public";
    const quality = state.quality || baseConfig.defaultQuality || "auto";

    setStatus(card, "loading", "Memulai sesi...");
    wrap.innerHTML = "";

    try {
      const startUrl =
        `${base}/api/v1/public/cctv/${encodeURIComponent(cam.id)}/start` +
        `?viewer_id=${encodeURIComponent(viewerId)}&context=${encodeURIComponent(context)}&quality=${encodeURIComponent(quality)}`;

      const startResp = await fetch(startUrl, { method: "POST" });
      if (session.aborted) return;
      if (!startResp.ok) {
        throw new Error(`HTTP ${startResp.status} dari endpoint /start`);
      }

      const startData = await startResp.json().catch(() => ({}));
      const hlsUrl = startData.hls_url ? `${base}${startData.hls_url}` : streamUrl;

      const hbMs = Number(baseConfig.heartbeatIntervalMs) || 20000;
      session.heartbeatTimer = setInterval(() => {
        if (session.aborted) return;
        const hbUrl = `${base}/api/v1/public/cctv/${encodeURIComponent(cam.id)}/heartbeat?viewer_id=${encodeURIComponent(viewerId)}`;
        fetch(hbUrl, { method: "POST" }).catch(() => {});
      }, hbMs);

      setStatus(card, "loading", "Menunggu playlist...");
      const ready = await waitForPlaylist(hlsUrl, session);
      if (session.aborted) return;
      if (!ready) {
        throw new Error("Timeout menunggu segmen HLS (#EXTINF)");
      }

      attachHls(card, wrap, cam, hlsUrl, session);
      startStatsPolling(card, cam, session);
    } catch (err) {
      if (session.aborted) return;
      stopCamera(cam.id, { sendStop: false, updateUi: false });
      setToggleButton(card, false);
      setTelemetry(card, "");
      const blockedByCors = !normalizeBase(state.proxyBaseUrl) && isCrossOriginToActiveBase();
      setStatus(card, "error", blockedByCors ? "Diblokir CORS/CORP" : "Gagal memulai");
      renderStateOverlay(
        wrap,
        blockedByCors ? "Diblokir kebijakan browser (CORS / CORP)" : "Gagal memulai stream",
        blockedByCors
          ? "Server sumber mewajibkan same-origin (tanpa header CORS) dan x-frame-options: SAMEORIGIN. Buka ke-4 kamera lewat tautan resmi atau konfigurasi proxyBaseUrl yang sah."
          : `Detail: ${err && err.message ? err.message : "Koneksi gagal"}.`,
        true
      );
    }
  }

  function renderGrid() {
    for (const cam of state.cameras) {
      stopCamera(cam.id, { sendStop: true, updateUi: false });
    }
    cardRefs.clear();
    gridEl.innerHTML = "";
    renderNotice();

    state.cameras.forEach((cam, idx) => {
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
            <span class="badge">Siap</span>
          </div>
        </div>
        <div class="player-wrap"></div>
        <div class="camera-foot">
          <div class="foot-info">
            <span class="stream-type">Tipe: -</span>
            <span class="telemetry" hidden></span>
          </div>
          <div class="camera-foot-actions">
            <button type="button" class="btn btn-sm js-toggle" data-running="0">Mulai</button>
            <button type="button" class="btn btn-sm js-reload">Muat ulang</button>
            <button type="button" class="btn btn-sm js-fullscreen">Layar penuh</button>
          </div>
        </div>
      `;

      card.querySelector(".camera-title").textContent = cam.name || `Wringinanom ${idx + 1}`;
      card.querySelector(".camera-location").textContent = cam.location || "Perempatan Wringinanom, Gresik";

      card.querySelector(".js-toggle").addEventListener("click", (e) => {
        if (e.currentTarget.dataset.running === "1") {
          stopCamera(cam.id, { sendStop: true, updateUi: true });
        } else {
          startCamera(card, cam);
        }
      });
      card.querySelector(".js-reload").addEventListener("click", () => startCamera(card, cam));
      card.querySelector(".js-fullscreen").addEventListener("click", () => {
        const target = card.querySelector(".player-wrap");
        if (target.requestFullscreen) target.requestFullscreen().catch(() => {});
      });

      cardRefs.set(cam.id, card);
      gridEl.appendChild(card);
      startCamera(card, cam);
    });
  }

  function openSettings() {
    proxyInput.value = state.proxyBaseUrl || "";
    settingsFieldsEl.innerHTML = "";
    state.cameras.forEach((cam, idx) => {
      const card = document.createElement("div");
      card.className = "setting-card";
      card.innerHTML = `
        <h3>Kamera ${idx + 1}</h3>
        <div class="field-grid">
          <div class="field">
            <label for="name-${idx}">Nama Kamera</label>
            <input id="name-${idx}" type="text" />
          </div>
          <div class="field">
            <label for="location-${idx}">Lokasi / Keterangan</label>
            <input id="location-${idx}" type="text" />
          </div>
          <div class="field is-full">
            <label for="url-${idx}">URL Stream (.m3u8, embed/iframe, atau snapshot)</label>
            <input id="url-${idx}" type="url" placeholder="https://..." />
          </div>
          <div class="field">
            <label for="type-${idx}">Tipe Stream</label>
            <select id="type-${idx}">
              <option value="auto">Deteksi otomatis</option>
              <option value="hls">HLS (.m3u8)</option>
              <option value="iframe">Iframe / Embed URL</option>
              <option value="image">Gambar / Snapshot</option>
            </select>
          </div>
          <div class="field">
            <label for="refresh-${idx}">Auto-refresh snapshot (ms, opsional)</label>
            <input id="refresh-${idx}" type="number" min="0" step="500" placeholder="0" />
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
    return {
      proxyBaseUrl: normalizeBase(proxyInput.value),
      quality: qualitySelect.value || "auto",
      cameras: state.cameras.map((cam, idx) => ({
        id: cam.id,
        name: document.getElementById(`name-${idx}`).value.trim() || `Wringinanom ${idx + 1}`,
        location: document.getElementById(`location-${idx}`).value.trim(),
        slug: cam.slug || "",
        type: document.getElementById(`type-${idx}`).value || "auto",
        hlsPath: cam.hlsPath || "",
        thumbnailPath: cam.thumbnailPath || "",
        url: document.getElementById(`url-${idx}`).value.trim(),
        refreshMs: Math.max(0, Number(document.getElementById(`refresh-${idx}`).value) || 0)
      }))
    };
  }

  function buildConfigJs(nextState) {
    const payload = {
      ...baseConfig,
      proxyBaseUrl: nextState.proxyBaseUrl,
      defaultQuality: nextState.quality,
      cameras: nextState.cameras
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

  qualitySelect.addEventListener("change", () => {
    state.quality = qualitySelect.value;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    renderGrid();
  });

  reloadAllBtn.addEventListener("click", renderGrid);
  openSettingsBtn.addEventListener("click", openSettings);
  noticeConfigBtn.addEventListener("click", openSettings);
  closeSettingsBtn.addEventListener("click", () => settingsDialog.close());

  settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    state = readSettingsForm();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    settingsDialog.close();
    renderGrid();
  });

  resetSettingsBtn.addEventListener("click", () => {
    localStorage.removeItem(STORAGE_KEY);
    state = loadState();
    qualitySelect.value = state.quality;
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

  // Mengikuti mekanisme cleanup visibilitychange pada situs sumber
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      for (const cam of state.cameras) {
        stopCamera(cam.id, { sendStop: true, updateUi: true });
      }
    }
  });

  window.addEventListener("pagehide", () => {
    for (const cam of state.cameras) {
      stopCamera(cam.id, { sendStop: true, updateUi: false });
    }
  });

  // Inisialisasi
  if (baseConfig.title) {
    document.getElementById("page-title").textContent = baseConfig.title;
  }
  if (baseConfig.sourceUrl) {
    document.getElementById("source-link").href = baseConfig.sourceUrl;
    document.getElementById("notice-source-link").href = baseConfig.sourceUrl;
  }

  updateClock();
  setInterval(updateClock, 1000);
  renderGrid();
})();
