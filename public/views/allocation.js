// GAX — « Répartition des actifs » : donut SVG néon animé, légende interactive,
// total animé et évolution. Construit en DOM (aucun HTML injecté), compatible CSP.
"use strict";

const ALLOC_COLORS = { GAX: "#a78bfa", USDT: "#3cf2c4", ETH: "#22d3ff", SOL: "#ff4fd8", MATIC: "#c084fc", BTC: "#ffb03a" };
const ALLOC_FALLBACK = ["#22d3ff", "#ff4fd8", "#3cf2c4", "#ffc94a", "#8b5cf6", "#5eead4", "#ff7a59"];

function allocationSegments(p) {
  const segs = [];
  for (const [sym, b] of Object.entries(p.wallet.bySymbol || {})) {
    if (!(b.usd > 0)) continue;
    const kind = b.kind || (sym === "GAX" ? "gax" : "crypto");
    segs.push({
      key: "w:" + sym, kind, value: b.usd,
      label: kind === "game" ? b.name : sym === "GAX" ? "GAX" : (b.name || sym),
      sub: fmtAmt(b.amount) + " " + sym + (kind === "game" && b.world ? " · " + b.world : ""),
      icon: b.icon || sym[0], color: b.color || ALLOC_COLORS[sym],
      cls: kind === "game" ? "Monnaie de jeu" : kind === "gax" ? "Token GAX Arena" : "Crypto",
    });
  }
  for (const g of p.games.byGame || []) {
    if (!(g.valueUsd > 0)) continue;
    segs.push({ key: "c:" + g.gameId, kind: "collection", value: g.valueUsd, label: g.name || "Collection", sub: "collection d'objets", icon: "◈", color: null, cls: "Objets" });
  }
  segs.sort((a, b) => b.value - a.value);
  // Au-delà de 7 classes, les plus petites sont regroupées pour garder un visuel lisible.
  if (segs.length > 7) {
    const rest = segs.splice(6);
    segs.push({ key: "others", kind: "others", value: rest.reduce((s, x) => s + x.value, 0), label: "Autres (" + rest.length + ")", sub: rest.map((x) => x.label).slice(0, 3).join(", ") + (rest.length > 3 ? "…" : ""), icon: "…", color: "#6d7399", cls: "Divers" });
  }
  let fi = 0;
  for (const s of segs) if (!s.color) s.color = ALLOC_FALLBACK[fi++ % ALLOC_FALLBACK.length];
  const total = segs.reduce((s, x) => s + x.value, 0);
  for (const s of segs) s.pct = total ? (s.value / total) * 100 : 0;
  return { segs, total };
}
function fmtAmt(n) {
  const v = Number(n) || 0;
  return v.toLocaleString("fr-FR", { maximumFractionDigits: v >= 100 ? 0 : v >= 1 ? 2 : 6 });
}
function fmtPct(v) { if (v > 0 && v < 0.1) return "< 0,1 %"; return (v >= 10 ? v.toFixed(0) : v.toFixed(1)).replace(".", ",") + " %"; }

const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

function allocationCard(p) {
  const { segs, total } = allocationSegments(p);
  const card = h("div", { class: "card alloc", id: "alloc-card" });
  const head = h("div", { class: "section-head" },
    h("h3", {}, "Répartition des actifs"),
    h("span", { class: "badge virtual", title: "Valeurs indicatives GAX Arena : soldes internes sans valeur monétaire." }, "GAX ARENA"));
  card.append(head);

  if (!segs.length || !(total > 0)) {
    // État vide engageant
    const ring = svgEl("svg", { viewBox: "0 0 200 200", class: "alloc-empty-ring", "aria-hidden": "true" });
    ring.append(
      svgEl("circle", { cx: 100, cy: 100, r: 78, class: "track" }),
      svgEl("circle", { cx: 100, cy: 100, r: 78, class: "dash", pathLength: 100 }),
      svgEl("circle", { cx: 100, cy: 100, r: 56, class: "inner" }));
    card.append(h("div", { class: "alloc-empty" },
      h("div", { class: "alloc-empty-visual mx-float" }, ring, h("span", { class: "alloc-empty-ico" }, "🎮")),
      h("div", {},
        h("h4", {}, "Ton portefeuille attend son premier actif"),
        h("p", { class: "muted" }, "Réclame ton coffre de bienvenue, rejoins un monde GAX Arena et lance une expédition : chaque monnaie de jeu, chaque GAX et chaque objet de collection apparaîtra ici, en couleur."),
        h("div", { class: "alloc-cta" },
          h("a", { href: "#/rewards", class: "btn primary" }, "🎁 Réclamer mon coffre"),
          h("a", { href: "#/jeux", class: "btn ghost" }, "🎮 Explorer les jeux")))));
    return card;
  }

  // ---------- Donut ----------
  const size = 240, R = 92, SW = 22;
  const svg = svgEl("svg", { viewBox: `0 0 ${size} ${size}`, class: "alloc-donut", role: "img", "aria-label": "Répartition : " + segs.map((s) => s.label + " " + fmtPct(s.pct)).join(", ") });
  const defs = svgEl("defs");
  segs.forEach((s, i) => {
    const g = svgEl("linearGradient", { id: "alg" + i, x1: "0", y1: "0", x2: "1", y2: "1" });
    g.append(svgEl("stop", { offset: "0", "stop-color": s.color }), svgEl("stop", { offset: "1", "stop-color": s.color, "stop-opacity": ".55" }));
    defs.append(g);
  });
  svg.append(defs, svgEl("circle", { cx: size / 2, cy: size / 2, r: R, class: "alloc-track", "stroke-width": SW }));
  const ringG = svgEl("g", { transform: `rotate(-90 ${size / 2} ${size / 2})` });
  const GAP = segs.length > 1 ? 0.8 : 0;
  let offset = 0;
  const arcs = segs.map((s, i) => {
    const len = Math.max(0.01, s.pct - GAP);
    const c = svgEl("circle", {
      cx: size / 2, cy: size / 2, r: R, pathLength: 100, class: "alloc-seg",
      stroke: `url(#alg${i})`, "stroke-width": SW, "stroke-dasharray": `0 100`, "stroke-dashoffset": String(-offset), "data-i": i,
    });
    c.style.setProperty("--seg", s.color);
    c.style.transitionDelay = (120 + i * 110) + "ms";
    c._final = `${len.toFixed(3)} ${(100 - len).toFixed(3)}`;
    offset += s.pct;
    ringG.append(c);
    return c;
  });
  svg.append(ringG);

  const centerVal = h("div", { class: "alloc-total" }, fmtUsd(0));
  const centerLbl = h("div", { class: "alloc-lbl" }, "Valeur totale");
  const centerSub = h("div", { class: "alloc-sub" }, segs.length + (segs.length > 1 ? " classes d'actifs" : " classe d'actifs"));
  const donutWrap = h("div", { class: "alloc-donut-wrap" }, svg, h("div", { class: "alloc-center" }, centerLbl, centerVal, centerSub));

  // ---------- Légende ----------
  const rows = segs.map((s, i) => {
    const bar = h("span", { class: "alloc-bar-fill" });
    bar.style.setProperty("--seg", s.color);
    bar.style.transitionDelay = (200 + i * 90) + "ms";
    bar._w = s.pct.toFixed(2) + "%";
    const dot = h("span", { class: "alloc-dot" }, s.icon);
    dot.style.setProperty("--seg", s.color);
    const row = h("div", { class: "alloc-row", tabindex: "0", "data-i": i, role: "button", "aria-label": `${s.label} : ${fmtUsd(s.value)}, ${fmtPct(s.pct)}` },
      dot,
      h("div", { class: "alloc-name" }, h("b", {}, s.label), h("span", {}, s.cls + " · " + s.sub)),
      h("div", { class: "alloc-amt" }, h("b", {}, fmtUsd(s.value)), h("span", { class: "alloc-pct" }, fmtPct(s.pct))),
      h("div", { class: "alloc-bar" }, bar));
    return row;
  });
  const legend = h("div", { class: "alloc-legend" }, ...rows);

  // ---------- Évolution ----------
  const evo = h("div", { class: "alloc-evo" },
    h("div", { class: "alloc-evo-head" }, h("span", { class: "alloc-lbl" }, "Évolution"), h("a", { href: "#/player", class: "hint" }, "Détail →")),
    h("div", { class: "skeleton", style: "height:70px" }));
  api("/exclusive/valuation").then((v) => {
    const hist = (v.history || []).map((x) => x.totalUsd).filter((x) => x != null);
    const nodes = [];
    if (hist.length > 1) {
      const first = hist[0], last = hist[hist.length - 1];
      const d = first ? ((last - first) / first) * 100 : 0;
      nodes.push(h("div", { class: "alloc-delta " + (d >= 0 ? "up" : "down") }, (d >= 0 ? "▲ +" : "▼ ") + d.toFixed(1).replace(".", ",") + " %", h("span", {}, " sur " + hist.length + " jours")));
      nodes.push(h("div", { class: "alloc-spark", html: sparkline(hist, "#8b5cf6") }));
    } else {
      nodes.push(h("div", { class: "alloc-delta flat" }, "✦ Premier relevé", h("span", {}, " aujourd'hui")));
      nodes.push(h("p", { class: "hint", style: "margin:6px 0 0" }, "La courbe se construit jour après jour, à partir de tes estimations réelles."));
    }
    evo.replaceChildren(evo.firstChild, ...nodes);
  }).catch(() => evo.replaceChildren(evo.firstChild, h("p", { class: "muted" }, "Estimation indisponible pour le moment.")));

  const top = segs[0];
  const insight = h("div", { class: "alloc-insight" },
    h("span", { class: "alloc-lbl" }, "Actif dominant"),
    h("b", {}, top.label), h("span", { class: "muted" }, " " + fmtPct(top.pct) + " de ta valeur"),
    segs.length > 1 && top.pct > 70 ? h("p", { class: "hint", style: "margin:6px 0 0" }, "Astuce : convertis une partie dans l'espace Jeux pour diversifier.") : null);

  card.append(h("div", { class: "alloc-grid" }, donutWrap, legend, h("div", { class: "alloc-side" }, evo, insight)));

  // ---------- Interactions (survol / focus) ----------
  const setActive = (i) => {
    card.classList.toggle("has-active", i != null);
    arcs.forEach((a, k) => a.classList.toggle("active", k === i));
    rows.forEach((r, k) => r.classList.toggle("active", k === i));
    if (i == null) {
      centerLbl.textContent = "Valeur totale";
      centerVal.textContent = fmtUsd(total);
      centerSub.textContent = segs.length + (segs.length > 1 ? " classes d'actifs" : " classe d'actifs");
      centerVal.style.color = "";
    } else {
      const s = segs[i];
      centerLbl.textContent = s.label;
      centerVal.textContent = fmtUsd(s.value);
      centerSub.textContent = fmtPct(s.pct) + " · " + s.cls;
      centerVal.style.color = s.color;
    }
  };
  arcs.forEach((a, i) => { a.addEventListener("pointerenter", () => setActive(i)); a.addEventListener("pointerleave", () => setActive(null)); });
  rows.forEach((r, i) => {
    r.addEventListener("pointerenter", () => setActive(i)); r.addEventListener("pointerleave", () => setActive(null));
    r.addEventListener("focus", () => setActive(i)); r.addEventListener("blur", () => setActive(null));
  });

  // ---------- Animation d'entrée (segments qui se dessinent + compteur) ----------
  let played = false;
  const play = () => {
    if (played) return; played = true;
    const go = () => {
      arcs.forEach((a) => a.setAttribute("stroke-dasharray", a._final));
      rows.forEach((r) => { const b = r.querySelector(".alloc-bar-fill"); b.style.width = b._w; });
      card.classList.add("alloc-in");
      if (GAX.countUp) GAX.countUp(centerVal, total, { format: fmtUsd, duration: 1500 }); else centerVal.textContent = fmtUsd(total);
    };
    if (GAX.reducedMotion && GAX.reducedMotion()) { card.classList.add("alloc-static"); go(); return; }
    requestAnimationFrame(() => requestAnimationFrame(go));
  };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) { io.disconnect(); play(); } }, { threshold: 0.25 });
    requestAnimationFrame(() => io.observe(card));
  } else play();
  return card;
}
