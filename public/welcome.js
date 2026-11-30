// GAX — Vidéo de bienvenue (affichée juste après l'inscription, une seule fois par compte,
// revisionnable depuis le Profil). 1080p par défaut, 4K en option.
"use strict";
(function () {
  const GAX = (window.GAX = window.GAX || {});
  let meta = null;
  async function features() {
    if (meta) return meta;
    try { const r = await fetch("/api/site/meta", { credentials: "same-origin" }).then((x) => x.json()); meta = (r.features && r.features.welcomeVideo) || {}; }
    catch { meta = {}; }
    return meta;
  }
  function el(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  // Mesure d'audience interne : part de la vidéo vue (aucune donnée personnelle).
  function markSeen(pct, completed) {
    fetch("/api/auth/welcome-seen", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pct: Math.round(pct || 0), completed: !!completed }) }).catch(() => {});
  }

  /** Ouvre la modale. opts : { username, onClose, replay } */
  GAX.welcomeVideo = async function (opts = {}) {
    if (document.querySelector(".wv-overlay")) return;
    const f = await features();
    const src = f.src || "/media/gax-bienvenue-1080p.mp4";
    const poster = f.poster || "/media/gax-bienvenue-poster.jpg";
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const prevFocus = document.activeElement;

    const video = el("video", { class: "wv-video", playsinline: true, "webkit-playsinline": true, muted: true, preload: "auto", poster, "aria-label": "Vidéo de présentation de GAX" });
    video.muted = true;
    video.append(el("source", { src, type: "video/mp4" }));
    const bar = el("div", { class: "wv-progress-fill" });
    const soundBtn = el("button", { type: "button", class: "wv-btn", "aria-pressed": "false", onclick: () => {
      video.muted = !video.muted;
      soundBtn.setAttribute("aria-pressed", String(!video.muted));
      soundBtn.textContent = video.muted ? "🔇 Activer le son" : "🔊 Son activé";
      if (video.paused) video.play().catch(() => {});
    } }, "🔇 Activer le son");
    const skipBtn = el("button", { type: "button", class: "wv-btn wv-skip", onclick: () => close() }, "Passer ✕");
    const btn4k = f.src4k ? el("button", { type: "button", class: "wv-btn wv-4k", title: "Basculer en Ultra HD 3840×2160", onclick: () => {
      const t = video.currentTime; const wasPaused = video.paused;
      video.replaceChildren(el("source", { src: f.src4k, type: "video/mp4" })); video.load();
      video.addEventListener("loadedmetadata", () => { video.currentTime = t; if (!wasPaused) video.play().catch(() => {}); }, { once: true });
      btn4k.textContent = "4K ✓"; btn4k.disabled = true;
    } }, "Voir en 4K") : null;
    const playBig = el("button", { type: "button", class: "wv-play", "aria-label": "Lire la vidéo", onclick: () => { video.play().catch(() => {}); } }, el("span", {}, "▶"), el("b", {}, "Lire la vidéo"));
    const startBtn = el("button", { type: "button", class: "btn primary wv-start", onclick: () => close() }, "Commencer l'aventure →");
    const endCard = el("div", { class: "wv-end", "aria-live": "polite" },
      el("div", { class: "wv-end-in" },
        el("div", { class: "wv-kicker" }, "BIENVENUE" + (opts.username ? ", " + String(opts.username).toUpperCase() : "")),
        el("h2", {}, "Bienvenue dans le ", el("span", { class: "wv-grad" }, "futur"), " de l'économie du jeu vidéo"),
        el("p", {}, "Ton compte est prêt. Connecte tes jeux, ouvre ton premier coffre et grimpe au classement de la saison."),
        el("div", { class: "wv-end-actions" }, startBtn,
          el("button", { type: "button", class: "btn ghost", onclick: () => { overlay.classList.remove("ended"); video.currentTime = 0; video.play().catch(() => {}); } }, "↺ Revoir"))));
    const top = el("div", { class: "wv-top" },
      el("div", { class: "wv-hello" }, el("span", { class: "wv-dot" }), "Bienvenue sur GAX" + (opts.username ? ", " + opts.username : "") + " 👋"),
      el("div", { class: "wv-actions" }, soundBtn, btn4k, skipBtn));
    const overlay = el("div", { class: "wv-overlay", role: "dialog", "aria-modal": "true", "aria-label": "Bienvenue sur GAX" },
      el("div", { class: "wv-frame" },
        el("div", { class: "wv-backdrop", style: "background-image:url(" + poster + ")", "aria-hidden": "true" }),
        video, top, playBig,
        el("div", { class: "wv-rotate", "aria-hidden": "true" }, "📱↻ Tourne ton téléphone pour profiter de la vidéo en plein écran"),
        el("div", { class: "wv-progress" }, bar), endCard));

    let closed = false, maxPct = 0, ended = false;
    function close() {
      if (closed) return; closed = true;
      if (!opts.replay) markSeen(maxPct, ended);
      video.pause();
      overlay.classList.add("leaving");
      document.removeEventListener("keydown", onKey);
      setTimeout(() => { overlay.remove(); document.body.classList.remove("wv-lock"); if (prevFocus && prevFocus.focus) prevFocus.focus(); if (opts.onClose) opts.onClose(); }, 280);
    }
    function onKey(e) {
      if (e.key === "Escape") close();
      if (e.key === "Tab") { // piège de focus simple
        const f = [...overlay.querySelectorAll("button:not([disabled])")].filter((b) => b.offsetParent !== null);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    video.addEventListener("timeupdate", () => { if (video.duration) { const p = 100 * video.currentTime / video.duration; maxPct = Math.max(maxPct, p); bar.style.width = p.toFixed(2) + "%"; } });
    video.addEventListener("play", () => overlay.classList.add("playing"));
    video.addEventListener("pause", () => overlay.classList.remove("playing"));
    video.addEventListener("ended", () => { ended = true; maxPct = 100; overlay.classList.add("ended"); startBtn.focus(); });
    video.addEventListener("error", () => overlay.classList.add("ended"), true);
    video.addEventListener("click", () => { if (video.paused) video.play().catch(() => {}); else video.pause(); });

    document.body.append(overlay);
    document.body.classList.add("wv-lock");
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(() => overlay.classList.add("in"));
    skipBtn.focus({ preventScroll: true });
    if (!reduce) video.play().catch(() => { /* autoplay bloqué : bouton Lire visible */ });
    return { close };
  };
})();
