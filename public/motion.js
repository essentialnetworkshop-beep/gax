/* GAX — Motion v2 : apparitions au défilement, compteurs automatiques, inclinaison 3D,
   micro-interactions des boutons (ripple + étincelles), particules d'ambiance légères,
   étincelles de succès et transitions de vues.
   Zéro dépendance, compatible CSP ('self'), respecte prefers-reduced-motion,
   allégé sur mobile (moins de particules, pas d'inclinaison au toucher). */
(function () {
  "use strict";
  const GAX = window.GAX || (window.GAX = {});
  const reduced = () => !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const finePointer = () => !!(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches);
  const NEON = ["#22d3ff", "#8b5cf6", "#ff4fd8", "#3cf2c4", "#ffc94a"];

  // ------------------------------------------------------------ Étincelles (succès, clics)
  /** Gerbe d'étincelles DOM autour d'un élément ou d'un point {x,y} (coordonnées écran). */
  GAX.sparks = function (target, opts = {}) {
    if (reduced()) return;
    let x, y;
    if (target && target.getBoundingClientRect) { const r = target.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; }
    else if (target && typeof target.x === "number") { x = target.x; y = target.y; }
    else { x = innerWidth / 2; y = innerHeight / 2; }
    const n = Math.min(opts.count || 14, 40);
    const layer = document.createElement("div");
    layer.className = "mx-sparks";
    layer.setAttribute("aria-hidden", "true");
    layer.style.left = x + "px"; layer.style.top = y + "px";
    const colors = opts.colors || NEON;
    for (let i = 0; i < n; i++) {
      const s = document.createElement("i");
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const d = (opts.radius || 46) * (0.6 + Math.random() * 0.8);
      s.style.setProperty("--dx", (Math.cos(a) * d).toFixed(1) + "px");
      s.style.setProperty("--dy", (Math.sin(a) * d).toFixed(1) + "px");
      s.style.setProperty("--c", colors[i % colors.length]);
      s.style.animationDelay = (Math.random() * 60) + "ms";
      layer.appendChild(s);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 900);
  };

  /** Petite célébration de succès : étincelles + confettis légers (sans plein écran). */
  GAX.successBurst = function (el, opts = {}) {
    if (reduced()) return;
    GAX.sparks(el, { count: 22, radius: 70 });
    if (GAX.confetti) GAX.confetti({ el, count: opts.count || 70, power: 0.8, spread: Math.PI * 0.9 });
  };

  // ------------------------------------------------------------ Compteurs automatiques
  // Anime le premier nombre d'un texte (« 1 234,56 $US », « Nv 3 », « 12 % ») sans en changer le format.
  const NUM_RE = /-?\d{1,3}(?:[\s\u202f\u00a0]\d{3})+(?:,\d+)?|-?\d+(?:,\d+)?/;
  function animateNumber(el) {
    if (el._mxCounted || el.classList.contains("count-up") || el.id) return;
    el._mxCounted = true;
    if (reduced() || el.children.length) return;
    const txt = el.textContent || "";
    const m = txt.match(NUM_RE);
    if (!m || /\d[:\/]\d/.test(txt)) return;
    const raw = m[0];
    const dec = (raw.split(",")[1] || "").length;
    const target = parseFloat(raw.replace(/[\s\u202f\u00a0]/g, "").replace(",", "."));
    if (!isFinite(target) || Math.abs(target) < 2) return;
    const grouped = /[\s\u202f\u00a0]/.test(raw) || Math.abs(target) >= 10000;
    const pre = txt.slice(0, m.index), post = txt.slice(m.index + raw.length);
    const fmt = (v) => pre + v.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: grouped }) + post;
    const dur = 1100, t0 = performance.now();
    let last = fmt(0);
    el.textContent = last;
    (function step(t) {
      if (el.textContent !== last) return; // la vue a mis à jour la valeur entre-temps : on s'efface
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 4);
      last = k < 1 ? fmt(target * e) : txt;
      el.textContent = last;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  // ------------------------------------------------------------ Apparitions + inclinaison
  const REVEAL_SEL = ".main .card, .main .panel, .main .kpi, .main .rq-card, .main .mover, .main .mk-banner, .main .gx-card, .main .gx-platform";
  const TILT_SEL = ".main .kpi, .main .rq-card, .main .mover, .main .gx-card, .main .gx-platform, .main .soc-card, .main .mx-tiltable";
  const COUNT_SEL = ".main .kpi .val, .main .mh-stat .v, .main [data-mx-count]";
  let routeAt = performance.now();
  let io = null;
  function observer() {
    if (io || !("IntersectionObserver" in window)) return io;
    io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      io.unobserve(el);
      el.classList.add("mx-in");
      el.querySelectorAll && el.querySelectorAll(COUNT_SEL.replace(/\.main /g, "")).forEach(animateNumber);
      if (el.matches && el.matches(".val, .v, [data-mx-count]")) animateNumber(el);
    }), { threshold: 0.08, rootMargin: "0px 0px -30px 0px" });
    return io;
  }
  function attachTilt(el) {
    if (el._mxTilt) return;
    el._mxTilt = true;
    el.classList.add("mx-tilt");
    el.setAttribute("data-tilt", "1");
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", ((e.clientX - r.left) / r.width * 100).toFixed(1) + "%");
      el.style.setProperty("--my", ((e.clientY - r.top) / r.height * 100).toFixed(1) + "%");
    }, { passive: true });
  }
  function enhance(root) {
    if (!root || !root.querySelectorAll) return;
    const fresh = performance.now() - routeAt < 1600; // seules les vues fraîchement ouvertes s'animent
    if (!reduced() && fresh) {
      const obs = observer();
      const els = [...root.querySelectorAll(REVEAL_SEL)];
      if (root.matches && root.matches(REVEAL_SEL)) els.unshift(root);
      let i = 0;
      for (const el of els) {
        if (el._mxSeen || el.closest(".no-mx, .modal, .celebrate") || el.classList.contains("reveal")) continue;
        el._mxSeen = true;
        if (!obs) continue;
        el.classList.add("mx-reveal");
        el.style.setProperty("--mx-delay", Math.min(i++, 8) * 55 + "ms");
        obs.observe(el);
      }
    }
    if (!reduced() && finePointer()) {
      const tilt = [...root.querySelectorAll(TILT_SEL)].filter((el) => !el._mxTilt && el.offsetHeight < 460);
      tilt.forEach(attachTilt);
      if (tilt.length && GAX.applyTilt) GAX.applyTilt(root, { max: 6 });
    }
  }
  GAX.enhance = enhance;

  function watchRoot() {
    const root = document.getElementById("root");
    if (!root) return;
    let pending = new Set(), scheduled = false;
    new MutationObserver((muts) => {
      for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) pending.add(n);
      if (!scheduled) {
        scheduled = true;
        requestAnimationFrame(() => {
          scheduled = false;
          const list = [...pending]; pending = new Set();
          for (const n of list) if (n.isConnected) enhance(n);
        });
      }
    }).observe(root, { childList: true, subtree: true });
  }
  addEventListener("hashchange", () => { routeAt = performance.now(); });

  // ------------------------------------------------------------ Boutons : ripple + étincelles
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest && e.target.closest(".btn");
    if (!b || b.disabled || reduced()) return;
    const r = b.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2.2;
    const rip = document.createElement("span");
    rip.className = "mx-ripple";
    rip.style.width = rip.style.height = d + "px";
    rip.style.left = (e.clientX - r.left - d / 2) + "px";
    rip.style.top = (e.clientY - r.top - d / 2) + "px";
    b.classList.add("mx-rip");
    b.appendChild(rip);
    setTimeout(() => rip.remove(), 650);
    if (b.classList.contains("primary") && !b.classList.contains("sm")) GAX.sparks({ x: e.clientX, y: e.clientY }, { count: 8, radius: 28 });
  }, { passive: true });

  // ------------------------------------------------------------ Particules d'ambiance
  function ambient() {
    if (reduced() || document.getElementById("mx-ambient")) return;
    const cv = document.createElement("canvas");
    cv.id = "mx-ambient";
    cv.setAttribute("aria-hidden", "true");
    document.body.prepend(cv);
    const c = cv.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let w = 0, hh = 0, dots = [], last = 0, running = true;
    const small = () => innerWidth < 760 || (navigator.hardwareConcurrency || 8) <= 4;
    function size() {
      w = innerWidth; hh = innerHeight;
      cv.width = w * dpr; cv.height = hh * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = small() ? 14 : 34;
      dots = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * hh, r: 0.6 + Math.random() * 1.9, vy: -(0.08 + Math.random() * 0.25), vx: (Math.random() - 0.5) * 0.12, a: Math.random() * 6.28, c: NEON[(Math.random() * NEON.length) | 0] }));
    }
    function frame(t) {
      if (!running) return;
      requestAnimationFrame(frame);
      if (t - last < 33) return; // ~30 i/s : économe en batterie
      last = t;
      if (!document.querySelector(".app")) { c.clearRect(0, 0, w, hh); return; }
      c.clearRect(0, 0, w, hh);
      for (const p of dots) {
        p.x += p.vx; p.y += p.vy; p.a += 0.02;
        if (p.y < -10) { p.y = hh + 10; p.x = Math.random() * w; }
        if (p.x < -10) p.x = w + 10; else if (p.x > w + 10) p.x = -10;
        const al = 0.25 + 0.25 * Math.sin(p.a);
        c.globalAlpha = al;
        c.fillStyle = p.c;
        c.beginPath(); c.arc(p.x, p.y, p.r, 0, 6.283); c.fill();
        c.globalAlpha = al * 0.25;
        c.beginPath(); c.arc(p.x, p.y, p.r * 4, 0, 6.283); c.fill();
      }
      c.globalAlpha = 1;
    }
    size();
    addEventListener("resize", size, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) running = false;
      else if (!running) { running = true; requestAnimationFrame(frame); }
    });
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------ Transitions de vues
  /** Exécute une mise à jour de l'interface dans une View Transition quand le navigateur la propose. */
  GAX.viewTransition = function (update) {
    if (reduced() || !document.startViewTransition || document.hidden) return update();
    try {
      const vt = document.startViewTransition(() => { update(); });
      // Une transition interrompue (redimensionnement, nouvelle navigation) n'est pas une erreur.
      for (const p of [vt.ready, vt.finished, vt.updateCallbackDone]) if (p && p.catch) p.catch(() => {});
    } catch { update(); }
  };

  function boot() { watchRoot(); ambient(); enhance(document.getElementById("root")); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
