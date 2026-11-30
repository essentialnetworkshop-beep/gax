/* GAX Live — tableau de bord privé de l'activité en direct (servi uniquement avec session). */
(function () {
  "use strict";
  const TZ = "Europe/Paris";
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CAT_COLORS = {
    nav: "#6d7399", signup: "#3cf2c4", auth: "#22d3ff", security: "#ffb84a", vault: "#ffc94a", convert: "#a78bfa", trade: "#5eead4",
    transfer: "#38bdf8", wallet: "#818cf8", market: "#ff4fd8", airdrop: "#2ee6a6", elite: "#ffd166", season: "#f59e0b",
    games: "#c084fc", platform: "#60a5fa", rewards: "#fbbf24", defi: "#34d399", proof: "#94a3b8", error: "#ff5d7a", other: "#8b8fb8",
  };
  const VIEW_NAMES = { accueil: "Accueil", landing: "Accueil", dashboard: "Tableau de bord", wallet: "Wallet", jeux: "Jeux", games: "Jeux", gamehub: "Game Hub",
    airdrop: "Airdrop", rewards: "Récompenses", trade: "Trading", crypto: "Marché mondial", market: "Marketplace", defi: "DeFi", elite: "Elite",
    vault: "Coffre rare", season: "Saison", player: "Profil joueur", profile: "Paramètres", security: "Sécurité", integrations: "Plateformes",
    proofs: "Preuves", login: "Connexion", signup: "Inscription", forgot: "Mot de passe oublié", legal: "Mentions légales", cgu: "CGU", privacy: "Confidentialité", contact: "Contact", autre: "Autre" };
  const vname = (v) => VIEW_NAMES[v] || v || "—";

  // ---------- Helpers DOM ----------
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  };
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v); return el; };
  const fmt = (n) => (Number(n) || 0).toLocaleString("fr-FR");
  const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const hmFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  const ago = (ts) => { const d = Math.max(0, Math.round((Date.now() - ts) / 1000)); return d < 60 ? d + " s" : d < 3600 ? Math.floor(d / 60) + " min" : Math.floor(d / 3600) + " h"; };
  function countTo(el, to) {
    const from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    if (reduced() || from === to) { el.textContent = fmt(to); return; }
    const t0 = performance.now(), dur = 700;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  // ---------- État ----------
  const state = { events: [], cats: {}, filter: new Set(), paused: false, buffer: [], q: "", online: null, today: null, series: [], connected: false };

  // ---------- Structure ----------
  const dot = h("span", { class: "conn-dot" });
  const connTxt = h("span", { class: "conn-txt" }, "Connexion…");
  const clock = h("span", { class: "clock" });
  const logout = h("form", { method: "post", action: "/logout", class: "logout" }, h("button", { type: "submit", class: "btn ghost" }, "Se déconnecter"));
  const top = h("header", { class: "top" },
    h("div", { class: "brand" }, h("span", { class: "logo" }, h("i")), h("div", {}, h("b", {}, "GAX Live"), h("span", {}, "Activité en direct · privé"))),
    h("div", { class: "spacer" }),
    h("div", { class: "conn" }, dot, connTxt), clock, logout);

  const bigNum = h("div", { class: "big-num" }, "0");
  const usersNum = h("b", {}, "0"), visNum = h("b", {}, "0");
  const splitU = h("span", { class: "split-u" }), splitV = h("span", { class: "split-v" });
  const peak = h("span", { class: "muted" });
  const hero = h("section", { class: "card hero" },
    h("div", { class: "hero-glow" }),
    h("div", { class: "lbl" }, h("span", { class: "pulse" }), "En ligne maintenant"),
    bigNum,
    h("div", { class: "split" }, splitU, splitV),
    h("div", { class: "split-legend" },
      h("span", {}, h("i", { class: "sw u" }), usersNum, " connectés"),
      h("span", {}, h("i", { class: "sw v" }), visNum, " visiteurs")),
    h("div", { class: "hint" }, "Vu dans les 60 dernières secondes · ", peak));

  const chartBox = h("div", { class: "chart" });
  const chartCard = h("section", { class: "card chart-card" },
    h("div", { class: "head" }, h("h2", {}, "60 dernières minutes"), h("div", { class: "legend" }, h("span", {}, h("i", { class: "sw o" }), "en ligne"), h("span", {}, h("i", { class: "sw a" }), "actions / min"))),
    chartBox);

  const viewsBox = h("div", { class: "bars" });
  const devBox = h("div", { class: "devices" });
  const peopleBox = h("div", { class: "people" });
  const row2 = h("div", { class: "grid g3" },
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Par vue")), viewsBox),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Par appareil")), devBox),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Qui est en ligne")), peopleBox));

  const TILES = [
    ["uniqueVisitors", "Visiteurs uniques", "👥"], ["pageviews", "Pages vues", "👁"], ["signups", "Inscriptions", "🎉"], ["logins", "Connexions", "🔑"],
    ["conversions", "Conversions", "⇄"], ["vaults", "Coffres ouverts", "🎁"], ["trades", "Trading", "📈"], ["transfers", "Transferts", "➤"],
    ["market", "Marketplace", "🛒"], ["airdropsValidated", "Airdrops validés", "🪂"], ["airdropsPending", "En attente", "⏳"], ["airdropsRejected", "Refusés", "✖"],
    ["elite", "Elite", "👑"], ["errors", "Erreurs 5xx", "🛑"],
  ];
  const tileEls = {};
  const dayLbl = h("span", { class: "muted" });
  const tiles = h("section", { class: "card" },
    h("div", { class: "head" }, h("h2", {}, "Aujourd'hui"), dayLbl),
    h("div", { class: "tiles" }, ...TILES.map(([k, l, i]) => { const v = h("b", {}, "0"); tileEls[k] = v; return h("div", { class: "tile" + (k === "errors" ? " err" : ""), "data-k": k }, h("span", { class: "ti" }, i), v, h("span", {}, l)); })));

  const chips = h("div", { class: "chips" });
  const search = h("input", { class: "search", type: "search", placeholder: "Filtrer (pseudo, détail…)", "aria-label": "Filtrer le flux" });
  const pauseBtn = h("button", { class: "btn", type: "button" }, "⏸ Pause");
  const bufBadge = h("span", { class: "buf" });
  const feed = h("ol", { class: "feed", "aria-live": "polite" });
  const feedCard = h("section", { class: "card feed-card" },
    h("div", { class: "head" }, h("h2", {}, "Flux d'activité"), h("div", { class: "feed-tools" }, search, bufBadge, pauseBtn)),
    chips, feed);

  const app = document.getElementById("app");
  app.append(top, h("main", { class: "wrap" }, h("div", { class: "grid g2" }, hero, chartCard), row2, tiles, feedCard));

  // ---------- Rendu ----------
  function setConn(kind, txt) { dot.className = "conn-dot " + kind; connTxt.textContent = txt; state.connected = kind === "on"; }
  function tick() { clock.textContent = timeFmt.format(new Date()) + " · Paris"; dayLbl.textContent = dayFmt.format(new Date()); }
  setInterval(tick, 1000); tick();

  function renderOnline(o) {
    if (!o) return;
    state.online = o;
    countTo(bigNum, o.total);
    countTo(usersNum, o.users); countTo(visNum, o.visitors);
    const tot = Math.max(1, o.users + o.visitors);
    splitU.style.width = (o.users / tot * 100) + "%";
    splitV.style.width = (o.visitors / tot * 100) + "%";
    // Par vue
    const merged = new Map(); // plusieurs routes peuvent porter le même nom (ex. accueil / landing)
    for (const x of o.byView) { const n = vname(x.view); merged.set(n, (merged.get(n) || 0) + x.count); }
    const viewsList = [...merged].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    const max = Math.max(1, ...viewsList.map((x) => x.count));
    viewsBox.replaceChildren(...(viewsList.length ? viewsList.slice(0, 8).map((x) => {
      const fill = h("span", { class: "fill" }); fill.style.width = (x.count / max * 100) + "%";
      return h("div", { class: "bar" }, h("span", { class: "bl" }, x.name), h("span", { class: "track" }, fill), h("b", {}, fmt(x.count)));
    }) : [h("p", { class: "empty" }, "Personne en ligne pour le moment.")]));
    // Appareils
    const m = o.byDevice.mobile || 0, d = o.byDevice.desktop || 0, t = m + d;
    const R = 46, C = 2 * Math.PI * R;
    const svg = s("svg", { viewBox: "0 0 120 120", class: "donut" });
    svg.append(s("circle", { cx: 60, cy: 60, r: R, class: "trk" }));
    const cm = s("circle", { cx: 60, cy: 60, r: R, class: "seg m", "stroke-dasharray": `${t ? (m / t) * C : 0} ${C}`, transform: "rotate(-90 60 60)" });
    const cd = s("circle", { cx: 60, cy: 60, r: R, class: "seg d", "stroke-dasharray": `${t ? (d / t) * C : 0} ${C}`, "stroke-dashoffset": `${t ? -(m / t) * C : 0}`, transform: "rotate(-90 60 60)" });
    svg.append(cm, cd);
    devBox.replaceChildren(h("div", { class: "donut-wrap" }, svg, h("div", { class: "donut-c" }, h("b", {}, fmt(t)), h("span", {}, "appareils"))),
      h("div", { class: "dev-leg" },
        h("div", {}, h("i", { class: "sw m" }), "📱 Mobile", h("b", {}, fmt(m) + (t ? " · " + Math.round(m / t * 100) + " %" : ""))),
        h("div", {}, h("i", { class: "sw d" }), "🖥 Ordinateur", h("b", {}, fmt(d) + (t ? " · " + Math.round(d / t * 100) + " %" : "")))));
    // Personnes
    peopleBox.replaceChildren(...(o.people.length ? o.people.slice(0, 12).map((p) => h("div", { class: "person " + p.kind },
      h("span", { class: "av" }, p.kind === "user" ? p.name.slice(0, 1).toUpperCase() : "?"),
      h("div", {}, h("b", {}, p.name), h("span", {}, vname(p.view) + " · " + (p.device === "mobile" ? "📱" : "🖥") + " · depuis " + ago(p.since))),
      h("span", { class: "tag" }, p.kind === "user" ? "connecté" : "visiteur"))) : [h("p", { class: "empty" }, "Aucun visiteur actif.")]));
  }

  function renderToday(t) {
    if (!t) return;
    state.today = t;
    for (const [k] of TILES) { const old = Number(tileEls[k].dataset.v || 0); countTo(tileEls[k], t[k] || 0); if ((t[k] || 0) > old && old) { const tile = tileEls[k].parentNode; tile.classList.remove("bump"); void tile.offsetWidth; tile.classList.add("bump"); } }
  }

  function renderChart() {
    const data = state.series;
    if (!data.length) return;
    const W = 600, H = 190, P = 26;
    const maxO = Math.max(4, ...data.map((d) => d.online));
    const maxA = Math.max(4, ...data.map((d) => d.actions + d.views));
    const x = (i) => P + (i / (data.length - 1)) * (W - P * 2);
    const yO = (v) => H - 22 - (v / maxO) * (H - 44);
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "chart-svg", role: "img", "aria-label": "Personnes en ligne sur les 60 dernières minutes" });
    const defs = s("defs");
    const g = s("linearGradient", { id: "go", x1: 0, y1: 0, x2: 0, y2: 1 });
    g.append(s("stop", { offset: 0, "stop-color": "#22d3ff", "stop-opacity": ".45" }), s("stop", { offset: 1, "stop-color": "#22d3ff", "stop-opacity": "0" }));
    defs.append(g); svg.append(defs);
    for (let k = 0; k <= 4; k++) { const yy = 22 + k * ((H - 44) / 4); svg.append(s("line", { x1: P, x2: W - P, y1: yy, y2: yy, class: "grid-l" })); }
    const bw = (W - P * 2) / data.length * 0.6;
    data.forEach((d, i) => {
      const a = d.actions + d.views;
      if (!a) return;
      const hh = (a / maxA) * (H - 60);
      svg.append(s("rect", { x: x(i) - bw / 2, y: H - 22 - hh, width: bw, height: hh, rx: 2, class: "bar-a" }));
    });
    const pts = data.map((d, i) => `${x(i).toFixed(1)},${yO(d.online).toFixed(1)}`);
    svg.append(s("path", { d: `M${pts[0]} L${pts.join(" L")} L${x(data.length - 1)},${H - 22} L${x(0)},${H - 22} Z`, fill: "url(#go)" }));
    const line = s("path", { d: `M${pts.join(" L")}`, class: "line-o" });
    svg.append(line);
    const last = data[data.length - 1];
    svg.append(s("circle", { cx: x(data.length - 1), cy: yO(last.online), r: 4.5, class: "now-dot" }));
    [0, 15, 30, 45, 59].forEach((i) => { const tx = s("text", { x: x(i), y: H - 6, class: "ax", "text-anchor": i === 0 ? "start" : i === 59 ? "end" : "middle" }); tx.textContent = hmFmt.format(new Date(data[i].t)); svg.append(tx); });
    const mx = s("text", { x: P, y: 14, class: "ax" }); mx.textContent = "max " + maxO; svg.append(mx);
    chartBox.replaceChildren(svg);
    peak.textContent = "pic sur 1 h : " + Math.max(...data.map((d) => d.online));
  }

  function mergeSeries(tail) {
    for (const m of tail || []) {
      const i = state.series.findIndex((x) => x.t === m.t);
      if (i >= 0) state.series[i] = m; else { state.series.push(m); state.series.sort((a, b) => a.t - b.t); }
    }
    while (state.series.length > 60) state.series.shift();
    renderChart();
  }

  // Flux
  function matches(ev) {
    if (state.filter.size && !state.filter.has(ev.cat)) return false;
    if (state.q) { const t = (ev.actor.name + " " + ev.label + " " + ev.detail + " " + (ev.view || "")).toLowerCase(); if (!t.includes(state.q)) return false; }
    return true;
  }
  function item(ev, fresh) {
    const ic = h("span", { class: "ev-ic" }, ev.icon);
    ic.style.setProperty("--c", CAT_COLORS[ev.cat] || CAT_COLORS.other);
    const li = h("li", { class: "ev cat-" + ev.cat + (fresh ? " fresh" : ""), "data-id": ev.id },
      ic,
      h("div", { class: "ev-main" },
        h("div", { class: "ev-top" }, h("b", { class: "ev-actor " + ev.actor.kind }, ev.actor.name), h("span", { class: "ev-lbl" }, ev.label),
          ev.device ? h("span", { class: "ev-dev" }, ev.device === "mobile" ? "📱" : "🖥") : null),
        ev.detail ? h("div", { class: "ev-detail" }, ev.detail) : null),
      h("time", { class: "ev-time", datetime: new Date(ev.ts).toISOString(), title: dayFmt.format(new Date(ev.ts)) }, timeFmt.format(new Date(ev.ts))));
    li.style.setProperty("--c", CAT_COLORS[ev.cat] || CAT_COLORS.other);
    return li;
  }
  function renderFeed() {
    const list = state.events.filter(matches).slice(-150).reverse();
    feed.replaceChildren(...(list.length ? list.map((e) => item(e, false)) : [h("li", { class: "empty" }, "Aucune activité pour ce filtre.")]));
  }
  function renderChips() {
    const counts = {};
    for (const e of state.events) counts[e.cat] = (counts[e.cat] || 0) + 1;
    const cats = Object.keys(state.cats).filter((c) => counts[c]);
    chips.replaceChildren(
      h("button", { type: "button", class: "chip" + (state.filter.size ? "" : " on"), onclick: () => { state.filter.clear(); renderChips(); renderFeed(); } }, "Tout ", h("span", {}, fmt(state.events.length))),
      ...cats.map((c) => {
        const b = h("button", { type: "button", class: "chip" + (state.filter.has(c) ? " on" : ""), onclick: () => { state.filter.has(c) ? state.filter.delete(c) : state.filter.add(c); renderChips(); renderFeed(); } },
          state.cats[c].icon + " " + state.cats[c].label + " ", h("span", {}, fmt(counts[c])));
        b.style.setProperty("--c", CAT_COLORS[c] || CAT_COLORS.other);
        return b;
      }));
  }
  let chipTimer = 0;
  function addEvent(ev) {
    if (state.events.length && state.events[state.events.length - 1].id >= ev.id) return; // déjà reçu
    state.events.push(ev);
    if (state.events.length > 2000) state.events.splice(0, state.events.length - 2000);
    clearTimeout(chipTimer); chipTimer = setTimeout(renderChips, 400);
    if (state.paused) { state.buffer.push(ev); bufBadge.textContent = state.buffer.length + " nouveau" + (state.buffer.length > 1 ? "x" : ""); bufBadge.classList.add("show"); return; }
    if (!matches(ev)) return;
    const empty = feed.querySelector(".empty"); if (empty) empty.remove();
    feed.prepend(item(ev, true));
    while (feed.children.length > 150) feed.lastChild.remove();
    if (ev.cat === "signup" || ev.type === "engagement.post" || ev.cat === "elite") celebrate(ev);
  }
  function celebrate() {
    if (reduced()) return;
    hero.classList.remove("flash"); void hero.offsetWidth; hero.classList.add("flash");
  }
  pauseBtn.onclick = () => {
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? "▶ Reprendre" : "⏸ Pause";
    pauseBtn.classList.toggle("on", state.paused);
    if (!state.paused) { state.buffer = []; bufBadge.classList.remove("show"); renderFeed(); }
  };
  search.addEventListener("input", () => { state.q = search.value.trim().toLowerCase(); renderFeed(); });

  // ---------- Flux SSE (via le serveur Live, même origine) ----------
  let es = null, lastMsg = 0, fails = 0;
  function applySnapshot(snap) {
    state.cats = snap.cats || state.cats;
    // À chaque (re)connexion, l'instantané fait foi (les identifiants repartent à zéro si GAX a redémarré).
    state.events = (snap.events || []).slice();
    state.series = snap.series || [];
    renderOnline(snap.online); renderToday(snap.today); renderChart(); renderChips(); renderFeed();
  }
  function connect() {
    if (es) es.close();
    setConn("wait", fails ? "Reconnexion…" : "Connexion…");
    es = new EventSource("/api/stream");
    es.addEventListener("upstream", (e) => { try { const d = JSON.parse(e.data); if (!d.ok) setConn("off", "GAX injoignable — nouvel essai…"); } catch {} });
    es.addEventListener("hello", (e) => { lastMsg = Date.now(); fails = 0; setConn("on", "Temps réel"); applySnapshot(JSON.parse(e.data)); });
    es.addEventListener("activity", (e) => { lastMsg = Date.now(); addEvent(JSON.parse(e.data)); });
    es.addEventListener("presence", (e) => { lastMsg = Date.now(); if (!state.connected) setConn("on", "Temps réel"); const d = JSON.parse(e.data); renderOnline(d.online); renderToday(d.today); mergeSeries(d.series); });
    es.onerror = () => { fails++; setConn("wait", "Reconnexion…"); checkSession(); };
  }
  async function checkSession() {
    try { const r = await fetch("/api/me", { credentials: "same-origin", cache: "no-store" }); if (r.status === 404) location.href = "/?out=1"; } catch {}
  }
  // Chien de garde : sans message depuis 40 s (présence toutes les 5 s), on rouvre le flux.
  setInterval(() => { if (lastMsg && Date.now() - lastMsg > 40_000) { lastMsg = Date.now(); fails++; connect(); } }, 10_000);
  setInterval(() => { for (const t of feed.querySelectorAll(".ev.fresh")) t.classList.remove("fresh"); }, 4000);
  connect();
})();
