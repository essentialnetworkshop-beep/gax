/* GAX — Joy FX v1.0 : confettis, célébrations avec gamers SVG animés, compteurs animés,
   héro animé (canvas), apparitions au défilement et transitions de pages.
   Zéro dépendance, compatible CSP (aucun style/script inline exécuté), respecte prefers-reduced-motion. */
(function () {
  "use strict";
  const GAX = window.GAX || (window.GAX = {});
  const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  GAX.reducedMotion = reduced;
  const COLORS = ["#22d3ff", "#8b5cf6", "#ff4fd8", "#3cf2c4", "#ffc94a", "#ffffff"];

  // ------------------------------------------------------------------ Confettis
  let cv = null, ctx = null, parts = [], raf = 0, rainToken = 0;
  function ensureCanvas() {
    if (cv && document.body.contains(cv)) return;
    cv = document.createElement("canvas");
    cv.id = "fx-confetti";
    cv.setAttribute("aria-hidden", "true");
    document.body.appendChild(cv);
    ctx = cv.getContext("2d");
    resize();
  }
  function resize() {
    if (!cv) return;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = innerWidth * d; cv.height = innerHeight * d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener("resize", resize, { passive: true });
  function tick() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vx *= 0.985; p.vy = p.vy * 0.985 + p.g; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life--;
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life / 40);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.c;
      if (p.shape === 0) ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      else if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.s / 3, 0, Math.PI * 2); ctx.fill(); }
      else { ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = (i * 4 * Math.PI) / 5; ctx.lineTo(Math.cos(a) * p.s / 2, Math.sin(a) * p.s / 2); } ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    if (parts.length) raf = requestAnimationFrame(tick);
    else { raf = 0; ctx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  /** Explosion de confettis. origin en fraction d'écran (0..1) ou élément DOM. */
  GAX.confetti = function (opts = {}) {
    if (reduced()) return;
    ensureCanvas();
    let ox = innerWidth / 2, oy = innerHeight * 0.4;
    if (opts.el && opts.el.getBoundingClientRect) { const r = opts.el.getBoundingClientRect(); ox = r.left + r.width / 2; oy = r.top + r.height / 2; }
    else if (opts.origin) { ox = opts.origin.x * innerWidth; oy = opts.origin.y * innerHeight; }
    const n = Math.min(opts.count || 140, 400), power = opts.power || 1;
    const colors = opts.colors || COLORS;
    for (let i = 0; i < n; i++) {
      const a = (opts.spread ? (-Math.PI / 2) + (Math.random() - 0.5) * opts.spread : Math.random() * Math.PI * 2);
      const sp = (4 + Math.random() * 9) * power;
      parts.push({ x: ox, y: oy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 3 * power, g: 0.22, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
        s: 6 + Math.random() * 8, c: colors[(Math.random() * colors.length) | 0], shape: (Math.random() * 3) | 0, life: 120 + Math.random() * 80 });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  };
  /** Pluie de confettis depuis le haut (grandes victoires). */
  GAX.confettiRain = function (ms = 1600) {
    if (reduced()) return;
    const end = Date.now() + ms, token = ++rainToken;
    (function frame() {
      if (rainToken !== token) return;
      GAX.confetti({ origin: { x: Math.random(), y: -0.02 }, count: 8, spread: 1.2, power: 0.6 });
      if (Date.now() < end) setTimeout(frame, 60);
    })();
  };

  /** Nettoie confettis et célébration (appelé à chaque changement de page). */
  GAX.clearFx = function () {
    parts = []; rainToken++;
    if (ctx) ctx.clearRect(0, 0, innerWidth, innerHeight);
    const c = document.querySelector(".celebrate");
    if (c) c.remove();
  };

  // ------------------------------------------------------------------ Gamers SVG animés
  const PALETTES = [
    { hoodie: "#8b5cf6", skin: "#f1c7a3", hair: "#2b1d3a", phones: "#22d3ff" },
    { hoodie: "#22d3ff", skin: "#8d5a3b", hair: "#120c0a", phones: "#ff4fd8" },
    { hoodie: "#ff4fd8", skin: "#e6b08a", hair: "#ffcf5a", phones: "#3cf2c4" },
    { hoodie: "#3cf2c4", skin: "#c68b63", hair: "#3a2416", phones: "#8b5cf6" },
  ];
  /** Petit gamer qui saute de joie, manette en main. Retourne une chaîne SVG. */
  GAX.gamerSvg = function (variant = 0, size = 72, delay = 0) {
    const p = PALETTES[variant % PALETTES.length];
    const d = `style="animation-delay:${(-delay).toFixed(2)}s"`;
    return `<svg class="gamer" width="${size}" height="${Math.round(size * 1.3)}" viewBox="0 0 100 130" aria-hidden="true">
  <ellipse class="shadow" ${d} cx="50" cy="124" rx="22" ry="4" fill="#000" opacity=".45"/>
  <g class="body" ${d}>
    <rect x="38" y="92" width="9" height="24" rx="4" fill="#1d2140"/><rect x="53" y="92" width="9" height="24" rx="4" fill="#1d2140"/>
    <rect x="35" y="112" width="14" height="7" rx="3.5" fill="#fff"/><rect x="51" y="112" width="14" height="7" rx="3.5" fill="#fff"/>
    <g class="arm-l" ${d}><rect x="22" y="62" width="10" height="26" rx="5" fill="${p.hoodie}" transform="rotate(30 27 64)"/><circle cx="17" cy="84" r="5" fill="${p.skin}"/></g>
    <g class="arm-r" ${d}><rect x="68" y="62" width="10" height="26" rx="5" fill="${p.hoodie}" transform="rotate(-30 73 64)"/>
      <rect x="74" y="78" width="20" height="11" rx="5.5" fill="#15172e" stroke="${p.phones}" stroke-width="1.5"/><circle cx="80" cy="83.5" r="1.6" fill="${p.phones}"/><circle cx="88" cy="83.5" r="1.6" fill="#ff4fd8"/></g>
    <path d="M30 66 Q50 54 70 66 L72 96 Q50 102 28 96 Z" fill="${p.hoodie}"/>
    <path d="M44 74 L50 80 L56 74" stroke="#fff" stroke-opacity=".5" stroke-width="2" fill="none" stroke-linecap="round"/>
    <circle cx="50" cy="40" r="20" fill="${p.skin}"/>
    <path d="M30 38 Q32 16 50 17 Q70 16 70 38 Q64 26 50 27 Q38 26 30 38 Z" fill="${p.hair}"/>
    <path d="M28 40 Q28 14 50 14 Q72 14 72 40" stroke="#1d2140" stroke-width="4" fill="none"/>
    <rect x="23" y="34" width="9" height="15" rx="4" fill="${p.phones}"/><rect x="68" y="34" width="9" height="15" rx="4" fill="${p.phones}"/>
    <path d="M40 40 q3 -4 6 0" stroke="#1d1d2b" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M54 40 q3 -4 6 0" stroke="#1d1d2b" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M42 47 Q50 56 58 47 Z" fill="#7a1f3d"/><path d="M44 48 Q50 51 56 48" fill="#fff"/>
    <circle cx="38" cy="47" r="3" fill="#ff7a9a" opacity=".45"/><circle cx="62" cy="47" r="3" fill="#ff7a9a" opacity=".45"/>
  </g>
  <g fill="#ffc94a"><path class="spark" ${d} d="M12 20 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/><path class="spark" style="animation-delay:${(-delay - 0.6).toFixed(2)}s" d="M88 14 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5z" fill="#22d3ff"/></g>
</svg>`;
  };
  /** Rangée de gamers qui célèbrent. Retourne un élément. */
  GAX.gamerSquad = function (n = 3, size = 64) {
    const wrap = document.createElement("div");
    wrap.className = "gamer-row";
    wrap.innerHTML = Array.from({ length: n }, (_, i) => GAX.gamerSvg(i, size, i * 0.18)).join("");
    return wrap;
  };

  // ------------------------------------------------------------------ Célébration plein écran
  GAX.celebrate = function (o = {}) {
    const old = document.querySelector(".celebrate");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "celebrate";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-live", "polite");
    const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    el.innerHTML = `<div class="rays"></div><div class="box">
      <div class="big">${esc(o.icon || "🎉")}</div>
      <div class="squad">${[0, 1, 2].map((i) => GAX.gamerSvg(i + (o.variant || 0), 58, i * 0.2)).join("")}</div>
      <h2 class="grad-text">${esc(o.title || "Victoire !")}</h2>
      <p>${esc(o.text || "")}</p>
      <button class="btn primary lg" type="button">${esc(o.cta || "Génial !")}</button></div>`;
    if (o.color) el.querySelector("h2").style.cssText = "background:none;color:" + o.color + ";-webkit-text-fill-color:" + o.color;
    const close = () => { el.remove(); document.removeEventListener("keydown", onKey); if (o.onClose) o.onClose(); };
    const onKey = (e) => { if (e.key === "Escape" || e.key === "Enter") close(); };
    el.addEventListener("click", (e) => { if (e.target === el || e.target.tagName === "BUTTON") close(); });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(el);
    el.querySelector("button").focus({ preventScroll: true });
    const level = o.level || "big";
    GAX.confetti({ count: level === "big" ? 220 : 120, power: level === "big" ? 1.3 : 1 });
    if (level === "big") setTimeout(() => GAX.confettiRain(1400), 250);
    if (o.autoClose) setTimeout(() => { if (document.body.contains(el)) close(); }, o.autoClose);
    return el;
  };

  // ------------------------------------------------------------------ Compteurs animés
  GAX.countUp = function (el, to, opts = {}) {
    if (!el) return;
    const fmt = opts.format || opts.fmt || ((v) => Math.round(v).toLocaleString("fr-FR"));
    const from = opts.from || 0;
    if (reduced() || !isFinite(to)) { el.textContent = fmt(to); return; }
    const dur = opts.duration || 1400, t0 = performance.now();
    el.classList.add("count-up");
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      el.textContent = fmt(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  };
  /** Lance les compteurs [data-count] quand ils deviennent visibles. */
  GAX.autoCount = function (root = document) {
    const els = [...root.querySelectorAll("[data-count]")];
    if (!("IntersectionObserver" in window)) { els.forEach((e) => GAX.countUp(e, +e.dataset.count)); return; }
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return;
      io.unobserve(en.target);
      const suf = en.target.dataset.suffix || "";
      GAX.countUp(en.target, +en.target.dataset.count, { format: (v) => Math.round(v).toLocaleString("fr-FR") + suf });
    }), { threshold: 0.4 });
    els.forEach((e) => io.observe(e));
  };

  // ------------------------------------------------------------------ Apparitions au défilement
  GAX.reveal = function (root = document) {
    const els = [...root.querySelectorAll(".reveal")];
    if (reduced() || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return; }
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
    }), { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    els.forEach((e, i) => { e.style.transitionDelay = ((i % 4) * 70) + "ms"; io.observe(e); });
  };

  // ------------------------------------------------------------------ Héro animé (canvas)
  GAX.heroFx = function (canvas) {
    if (!canvas || !canvas.getContext) return;
    const c = canvas.getContext("2d");
    let w = 0, hh = 0, dots = [], glyphs = [], running = true, t = 0;
    const d = Math.min(window.devicePixelRatio || 1, 2);
    function size() {
      const r = canvas.getBoundingClientRect();
      w = r.width; hh = r.height;
      canvas.width = w * d; canvas.height = hh * d; c.setTransform(d, 0, 0, d, 0, 0);
      const n = Math.round(Math.min(90, (w * hh) / 16000));
      dots = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * hh, vx: (Math.random() - 0.5) * 0.35, vy: (Math.random() - 0.5) * 0.35, r: 1 + Math.random() * 1.8, c: COLORS[(Math.random() * 4) | 0] }));
      glyphs = Array.from({ length: Math.min(14, Math.round(w / 110)) }, (_, i) => ({ x: Math.random() * w, y: Math.random() * hh, s: 14 + Math.random() * 18, sp: 0.15 + Math.random() * 0.35, g: ["◆", "▲", "●", "✦", "⬢", "✚"][i % 6], c: COLORS[i % 5], a: Math.random() * 6 }));
    }
    function draw() {
      if (!running) return;
      if (!document.body.contains(canvas)) { running = false; return; }
      t += 1;
      c.clearRect(0, 0, w, hh);
      // horizon néon (grille en perspective)
      const hy = hh * 0.78;
      c.strokeStyle = "rgba(139,92,246,.18)"; c.lineWidth = 1;
      for (let i = -12; i <= 12; i++) { c.beginPath(); c.moveTo(w / 2 + i * 30, hy); c.lineTo(w / 2 + i * 180, hh); c.stroke(); }
      for (let k = 0; k < 7; k++) { const y = hy + Math.pow((k + (t * 0.01) % 1) / 7, 2) * (hh - hy); c.globalAlpha = 0.25; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
      c.globalAlpha = 1;
      for (const p of dots) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > hh) p.vy *= -1;
      }
      for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
        const a = dots[i], b = dots[j], dx = a.x - b.x, dy = a.y - b.y, dd = dx * dx + dy * dy;
        if (dd < 11000) { c.strokeStyle = `rgba(120,140,255,${(1 - dd / 11000) * 0.22})`; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
      }
      for (const p of dots) { c.fillStyle = p.c; c.globalAlpha = 0.85; c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1;
      c.textAlign = "center"; c.textBaseline = "middle";
      for (const g of glyphs) {
        g.y -= g.sp; g.a += 0.01; if (g.y < -30) { g.y = hh + 30; g.x = Math.random() * w; }
        c.globalAlpha = 0.18 + 0.12 * Math.sin(g.a * 3);
        c.fillStyle = g.c; c.font = `${g.s}px system-ui`; c.fillText(g.g, g.x + Math.sin(g.a) * 10, g.y);
      }
      c.globalAlpha = 1;
      requestAnimationFrame(draw);
    }
    size();
    addEventListener("resize", size, { passive: true });
    if (reduced()) { running = true; draw(); running = false; return; }
    requestAnimationFrame(draw);
  };

  // ------------------------------------------------------------------ Transition de page
  GAX.pageTransition = function (root) {
    if (!root || reduced()) return;
    root.classList.remove("page-enter");
    void root.offsetWidth;
    root.classList.add("page-enter");
  };
})();
