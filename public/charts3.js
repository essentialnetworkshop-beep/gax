/* GAX — Bibliothèque de graphiques pro + animations 3D (vanilla, zéro dépendance).
   - Bougies OHLCV lisibles : axes, grille, volume, moyenne mobile, crosshair + tooltip.
   - Ligne pro avec axes.
   - Sparkline améliorée.
   - Carnet de profondeur (depth book).
   - Helpers 3D (tilt perspective, count-up, parallax). */

const GAX = window.GAX || (window.GAX = {});

// ---------- Formatage ----------
GAX.fmtPrice = function (n) {
  if (n == null || !isFinite(n)) return "—";
  const a = Math.abs(n);
  let digits = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 6 : 8;
  return n.toLocaleString("fr-FR", { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) });
};
GAX.fmtVol = function (n) {
  if (n == null || !isFinite(n)) return "—";
  const u = ["", "K", "M", "B", "T"]; let i = 0;
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return n.toFixed(n < 10 ? 2 : n < 100 ? 1 : 0) + " " + u[i];
};
GAX.fmtMcap = function (n) {
  if (n == null || !isFinite(n)) return "—";
  const u = ["B", "T", "Q"]; let i = 0; let v = n / 1e9; // milliards → billions (T) → Q
  while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
  return "$" + v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0) + " " + u[i];
};
GAX.fmtTime = function (t, interval) {
  const d = new Date(t);
  if (interval === "1d") return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  if (interval === "4h" || interval === "2h" || interval === "1h") return d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit" });
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
};

// ---------- Sparkline améliorée (aire + point) ----------
GAX.sparklinePro = function (values, color = "#2ee6a6", w = 120, h = 40) {
  if (!values || values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values), range = (max - min) || 1;
  const X = (i) => (i * w) / (values.length - 1);
  const Y = (v) => h - 3 - ((v - min) / range) * (h - 6);
  let path = "";
  values.forEach((v, i) => (path += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1) + " "));
  const gid = "sg" + Math.floor(Math.random() * 1e6);
  const up = values[values.length - 1] >= values[0];
  const c = color || (up ? "#2ee6a6" : "#ff5d6c");
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" style="width:${w}px;height:${h}px">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${c}" stop-opacity=".4"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs>
    <path d="${path} L ${w} ${h} L 0 ${h} Z" fill="url(#${gid})"/>
    <path d="${path}" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="${X(values.length - 1).toFixed(1)}" cy="${Y(values[values.length - 1]).toFixed(1)}" r="2.2" fill="${c}"/>
  </svg>`;
};

// ---------- Graphique pro (bougies ou ligne) avec axes, volume, MA, crosshair ----------
// cfg: { type:'candles'|'line', interval, height, showVolume, showMA, colors }
GAX.makeProChart = function (container, cfg) {
  let candles = [];       // [{t,o,h,l,c,v}]
  let raf = null;
  const H = cfg.height || 380;
  const W = 900; // viewBox logique ; rendu en %
  const PADL = 6, PADR = 78, PADT = 14, TIME_H = 22, VOL_H = 46, GAP = 10;
  const priceH = H - PADT - TIME_H - (cfg.showVolume ? VOL_H + GAP : 0);
  const MA_PERIOD = 20;
  const up = "#2ee6a6", down = "#ff5d6c";

  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "pro-chart");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("preserveAspectRatio", "none");
  container.innerHTML = "";
  container.classList.add("gc-wrap");
  const tip = document.createElement("div");
  tip.className = "gc-tip";
  tip.style.display = "none";
  container.append(svg, tip);

  // structure fixe
  function el(tag, attrs, parent) {
    const e = document.createElementNS(svgNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).append(e);
    return e;
  }
  const gGrid = el("g", { class: "gc-grid" });
  const gVol = el("g", { class: "gc-vol" });
  const gC = el("g", { class: "gc-candles" });
  const gMA = el("g", { class: "gc-ma" });
  const gAxisP = el("g", { class: "gc-axisp" });
  const gAxisT = el("g", { class: "gc-axist" });
  const crossH = el("line", { class: "gc-cross gc-ch", x1: PADL, x2: W - PADR, y1: 0, y2: 0, visibility: "hidden" });
  const crossV = el("line", { class: "gc-cross gc-cv", x1: 0, x2: 0, y1: PADT, y2: H - TIME_H, visibility: "hidden" });
  const crossP = el("text", { class: "gc-crosslabel gc-clp", x: W - PADR + 6, y: 0, visibility: "hidden" }, null);
  crossP.textContent = "";

  function niceStep(range, target) {
    const raw = range / target;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
    return step * mag;
  }
  function fmtAxis(v) {
    const a = Math.abs(v);
    if (a >= 10000) return GAX.fmtVol(v);
    if (a >= 100) return String(Math.round(v));
    if (a >= 1) return v.toFixed(2);
    return v.toFixed(a >= 0.01 ? 4 : a >= 0.0001 ? 6 : 8).replace(/0+$/, "").replace(/\.$/, "");
  }

  function dataMin() { let m = Infinity; for (const c of candles) m = Math.min(m, c.l); return m; }
  function dataMax() { let m = -Infinity; for (const c of candles) m = Math.max(m, c.h); return m; }

  function draw() {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }
  function render() {
    if (!candles.length) { gC.innerHTML = gVol.innerHTML = gGrid.innerHTML = gAxisP.innerHTML = gAxisT.innerHTML = gMA.innerHTML = ""; svg.setAttribute("viewBox", `0 0 ${W} ${H}`); return; }
    const n = candles.length;
    const plotW = W - PADL - PADR;
    const cw = plotW / n;
    const bw = Math.max(1, Math.min(cw * 0.62, 14));
    let min = dataMin(), max = dataMax();
    const pad = (max - min) * 0.08 || max * 0.01 || 1;
    min -= pad; max += pad;
    const Y = (v) => PADT + priceH - ((v - min) / (max - min)) * priceH;
    const X = (i) => PADL + i * cw + cw / 2;

    // grille + axe prix (right)
    gGrid.innerHTML = gAxisP.innerHTML = "";
    const step = niceStep(max - min, 5);
    let g = "";
    for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
      const y = Y(v);
      g += `<line x1="${PADL}" y1="${y.toFixed(1)}" x2="${W - PADR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,.05)"/>`;
      g += `<text class="gc-axtxt" x="${W - PADR + 6}" y="${(y + 3.5).toFixed(1)}">${fmtAxis(v)}</text>`;
    }
    gGrid.innerHTML = g;

    // axe temps (bas) — ~5 étiquettes
    gAxisT.innerHTML = "";
    const tickEvery = Math.max(1, Math.round(n / 5));
    let gt = "";
    for (let i = 0; i < n; i += tickEvery) {
      const x = X(i);
      gt += `<line x1="${x.toFixed(1)}" y1="${PADT + priceH + (cfg.showVolume ? VOL_H + GAP : 0)}" x2="${x.toFixed(1)}" y2="${PADT + priceH + (cfg.showVolume ? VOL_H + GAP : 0) + 5}" stroke="rgba(255,255,255,.15)"/>`;
      gt += `<text class="gc-axtxt gc-axt" x="${x.toFixed(1)}" y="${H - 6}" text-anchor="middle">${GAX.fmtTime(candles[i].t, cfg.interval)}</text>`;
    }
    gAxisT.innerHTML = gt;

    // volume (si demandé)
    gVol.innerHTML = "";
    if (cfg.showVolume) {
      const vmax = Math.max(...candles.map((c) => c.v)) || 1;
      const vy = PADT + priceH + GAP;
      let gv = "";
      for (let i = 0; i < n; i++) {
        const vh = (candles[i].v / vmax) * (VOL_H - 4);
        gv += `<rect x="${(X(i) - bw / 2).toFixed(1)}" y="${(vy + VOL_H - vh).toFixed(1)}" width="${bw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${candles[i].c >= candles[i].o ? up : down}" opacity=".35"/>`;
      }
      gVol.innerHTML = gv;
    }

    // bougies ou ligne
    gC.innerHTML = "";
    if (cfg.type === "line") {
      let path = "";
      candles.forEach((c, i) => (path += (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(c.c).toFixed(1) + " "));
      const gid = "lg" + Math.floor(Math.random() * 1e6);
      const lastC = candles[n - 1].c, upc = candles[n - 1].c >= candles[0].c;
      gC.innerHTML =
        `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${upc ? up : down}" stop-opacity=".35"/><stop offset="1" stop-color="${upc ? up : down}" stop-opacity="0"/></linearGradient></defs>
         <path d="${path} L ${X(n - 1).toFixed(1)} ${(PADT + priceH).toFixed(1)} L ${PADL} ${(PADT + priceH).toFixed(1)} Z" fill="url(#${gid})"/>
         <path d="${path}" fill="none" stroke="${upc ? up : down}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
         <circle cx="${X(n - 1).toFixed(1)}" cy="${Y(lastC).toFixed(1)}" r="4" fill="${upc ? up : down}"><animate attributeName="opacity" values="1;.25;1" dur="1.6s" repeatCount="indefinite"/></circle>`;
      gMA.innerHTML = "";
    } else {
      let gc = "";
      for (let i = 0; i < n; i++) {
        const c = candles[i], x = X(i);
        const o = Y(c.o), ccl = Y(c.c), hi = Y(c.h), lo = Y(c.l);
        const col = c.c >= c.o ? up : down;
        const bodyTop = Math.min(o, ccl), bodyH = Math.max(1, Math.abs(o - ccl));
        gc += `<line x1="${x.toFixed(1)}" y1="${hi.toFixed(1)}" x2="${x.toFixed(1)}" y2="${lo.toFixed(1)}" stroke="${col}" stroke-width="1"/>`;
        gc += `<rect x="${(x - bw / 2).toFixed(1)}" y="${bodyTop.toFixed(1)}" width="${bw.toFixed(1)}" height="${bodyH.toFixed(1)}" fill="${col}"/>`;
      }
      gC.innerHTML = gc;
      // moyenne mobile
      gMA.innerHTML = "";
      if (cfg.showMA && n > MA_PERIOD) {
        let mp = "";
        for (let i = 0; i < n; i++) {
          if (i < MA_PERIOD - 1) continue;
          let s = 0; for (let k = i - MA_PERIOD + 1; k <= i; k++) s += candles[k].c;
          mp += (mp ? "L" : "M") + X(i).toFixed(1) + " " + Y(s / MA_PERIOD).toFixed(1) + " ";
        }
        gMA.innerHTML = `<path d="${mp}" fill="none" stroke="#37d3ff" stroke-width="1.4" opacity=".9"/>`;
      }
    }
    // crosshair
    crossH.setAttribute("x1", PADL); crossH.setAttribute("x2", W - PADR);
    crossV.setAttribute("y1", PADT); crossV.setAttribute("y2", H - TIME_H);
    // contexte pour le tooltip
    chart._layout = { n, cw, bw, min, max, Y, X, priceH };
  }

  // crosshair + tooltip (pointer)
  container.addEventListener("pointermove", (ev) => {
    const L = chart._layout; if (!L) return;
    const rect = svg.getBoundingClientRect();
    const px = (ev.clientX - rect.left) / rect.width * W;
    const py = (ev.clientY - rect.top) / rect.height * H;
    if (px < PADL || px > W - PADR || !candles.length) { hideCross(); return; }
    let i = Math.round((px - PADL - L.cw / 2) / L.cw); i = Math.max(0, Math.min(L.n - 1, i));
    const x = L.X(i);
    crossH.setAttribute("visibility", "visible"); crossH.setAttribute("y1", py); crossH.setAttribute("y2", py);
    crossV.setAttribute("visibility", "visible"); crossV.setAttribute("x1", x); crossV.setAttribute("x2", x);
    // label prix
    const vAtY = L.min + (1 - (py - PADT) / L.priceH) * (L.max - L.min);
    crossP.setAttribute("visibility", "visible"); crossP.setAttribute("y", py + 4); crossP.textContent = GAX.fmtPrice(vAtY);
    // tooltip
    const c = candles[i];
    const chg = ((c.c - c.o) / c.o) * 100;
    tip.style.display = "block";
    tip.style.left = Math.min(92, Math.max(8, (px / W) * 100)) + "%";
    tip.innerHTML =
      `<div class="gc-tip-h">${candles[i].t ? GAX.fmtTime(c.t, cfg.interval) : ""} · ${GAX.fmtPrice(c.c)}</div>
       <div class="gc-tip-r"><span>O</span><b>${GAX.fmtPrice(c.o)}</b></div>
       <div class="gc-tip-r"><span>H</span><b class="${c.h >= c.o ? "u" : "d"}">${GAX.fmtPrice(c.h)}</b></div>
       <div class="gc-tip-r"><span>B</span><b class="${c.l >= c.o ? "u" : "d"}">${GAX.fmtPrice(c.l)}</b></div>
       <div class="gc-tip-r"><span>Clô.</span><b class="${chg >= 0 ? "u" : "d"}">${GAX.fmtPrice(c.c)} (${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%)</b></div>
       <div class="gc-tip-r"><span>Vol.</span><b>${GAX.fmtVol(c.v)}</b></div>`;
  });
  container.addEventListener("pointerleave", hideCross);
  function hideCross() {
    crossH.setAttribute("visibility", "hidden"); crossV.setAttribute("visibility", "hidden");
    crossP.setAttribute("visibility", "hidden"); tip.style.display = "none";
  }

  const chart = {
    setData(cs) { candles = cs || []; draw(); },
    get width() { return W; },
    destroy() { raf && cancelAnimationFrame(raf); container.innerHTML = ""; container.classList.remove("gc-wrap"); },
    _layout: null,
  };
  return chart;
};

// ---------- Carnet de profondeur (depth book) ----------
GAX.depthBook = function (bids, asks, last, container) {
  // bids (achat, verts) en bas, asks (vente, rouges) en haut, last au centre
  const maxQty = Math.max(...bids.map((b) => b[1]), ...asks.map((a) => a[1]), 1e-9);
  const bar = (q) => Math.max(2, Math.min(100, (q / maxQty) * 100));
  const row = (p, q, kind, cum) =>
    `<div class="gb-row ${kind}"><div class="gb-fill ${kind}" style="width:${bar(q)}%"></div>
     <span class="gb-p">${GAX.fmtPrice(p)}</span><span class="gb-q">${GAX.fmtVol(q)}</span><span class="gb-c">${cum ? GAX.fmtVol(cum) : ""}</span></div>`;
  let cB = 0, cA = 0;
  const bidsHtml = bids.map((b) => { cB += b[1]; return row(b[0], b[1], "bid", cB); }).reverse().join("");
  const asksHtml = asks.map((a) => { cA += a[1]; return row(a[0], a[1], "ask", cA); }).join("");
  const lastHtml = last != null
    ? `<div class="gb-last">${last >= 0 ? "" : ""}<b>${GAX.fmtPrice(last)}</b><span>dernier</span></div>` : "";
  container.innerHTML = `<div class="gb-head"><span></span><span>Prix</span><span>Qté</span><span>Cumul</span></div>
    <div class="gb-side">${asksHtml}</div>${lastHtml}<div class="gb-side">${bidsHtml}</div>`;
};

// ---------- Helpers 3D ----------
// Tilt perspective au survol
GAX.applyTilt = function (scope, opts) {
  const root = scope || document; const max = (opts && opts.max) || 8;
  root.querySelectorAll("[data-tilt]").forEach((card) => {
    if (card._tilt) return; card._tilt = true;
    card.style.transformStyle = "preserve-3d";
    card.addEventListener("pointermove", (e) => {
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transition = "transform .06s linear";
      card.style.transform = `perspective(900px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateZ(${(opts && opts.z) || 0}px`;
    });
    card.addEventListener("pointerleave", () => {
      card.style.transition = "transform .4s ease";
      card.style.transform = "perspective(900px) rotateX(0) rotateY(0)";
    });
  });
};

// Count-up animé (easing)
GAX.countUp = function (el, target, opts) {
  opts = opts || {}; const dur = opts.duration || 1100; const dec = opts.decimals != null ? opts.decimals : 0;
  const from = parseFloat(el.dataset.from || "0"); const start = performance.now();
  const fmt = opts.fmt || ((v) => v.toLocaleString("fr-FR", { maximumFractionDigits: dec, minimumFractionDigits: dec }));
  function frame(t) {
    const k = Math.min(1, (t - start) / dur); const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (target - from) * e);
    if (k < 1) requestAnimationFrame(frame); else el.dataset.from = target;
  }
  requestAnimationFrame(frame);
};

// Parallaxe léger (scroll) sur [data-parallax]
GAX.applyParallax = function () {
  window.addEventListener("scroll", () => {
    const sc = window.scrollY;
    document.querySelectorAll("[data-parallax]").forEach((el) => {
      const s = parseFloat(el.dataset.parallax) || 0.1;
      el.style.transform = `translateY(${(sc * s).toFixed(1)}px)`;
    });
  }, { passive: true });
};

// (script navigateur : expose window.GAX, aucune dépendance)
