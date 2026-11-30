/* GAX Live — tableau de bord analytique privé (servi uniquement avec session).
   Aucune dépendance externe : graphiques SVG faits main, données issues de GAX via le serveur Live. */
(function () {
  "use strict";
  const TZ = "Europe/Paris";
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CAT_COLORS = {
    nav: "#6d7399", signup: "#3cf2c4", auth: "#22d3ff", security: "#ffb84a", vault: "#ffc94a", convert: "#a78bfa", trade: "#5eead4",
    transfer: "#38bdf8", wallet: "#818cf8", market: "#ff4fd8", airdrop: "#2ee6a6", elite: "#ffd166", season: "#f59e0b",
    games: "#c084fc", platform: "#60a5fa", rewards: "#fb923c", defi: "#34d399", proof: "#94a3b8", onboarding: "#f472b6", error: "#ff5d7a", other: "#8b8fb8",
  };
  const PALETTE = ["#22d3ff", "#8b5cf6", "#ff4fd8", "#3cf2c4", "#ffc94a", "#60a5fa", "#f472b6", "#34d399", "#fb923c", "#a3e635", "#e879f9", "#94a3b8"];
  const VIEW_NAMES = { accueil: "Accueil", landing: "Accueil", dashboard: "Tableau de bord", wallet: "Wallet", jeux: "Jeux", games: "Jeux", gamehub: "Game Hub",
    airdrop: "Airdrop", rewards: "Récompenses", trade: "Trading", crypto: "Marché mondial", market: "Marketplace", defi: "DeFi", elite: "Elite",
    vault: "Coffre rare", season: "Saison", player: "Profil joueur", profile: "Paramètres", security: "Sécurité", integrations: "Plateformes", allocation: "Répartition",
    proofs: "Preuves", login: "Connexion", signup: "Inscription", forgot: "Mot de passe oublié", legal: "Mentions légales", cgu: "CGU", terms: "CGU", privacy: "Confidentialité", contact: "Contact", autre: "Autre" };
  const vname = (v) => VIEW_NAMES[v] || v || "—";
  const COUNTRY = (() => { try { return new Intl.DisplayNames(["fr"], { type: "region" }); } catch { return null; } })();
  const LANG = (() => { try { return new Intl.DisplayNames(["fr"], { type: "language" }); } catch { return null; } })();
  const cname = (cc) => (cc && cc.length === 2 && COUNTRY ? (COUNTRY.of(cc) || cc) : cc === "Inconnu" ? "Inconnu" : cc || "—");
  const lname = (l) => { try { return LANG ? LANG.of(l) : l; } catch { return l; } };

  // ---------- Glossaire ----------
  const GLOSSARY = {
    online: "Personnes dont l'onglet GAX a envoyé une pulsation dans les 60 dernières secondes (joueurs connectés comptés une seule fois, même avec plusieurs onglets).",
    peak: "Nombre maximal de personnes en ligne en même temps sur la période (échantillon toutes les 10 secondes).",
    visitors: "Personnes distinctes ayant ouvert au moins une page : un joueur connecté compte une fois, un visiteur anonyme une fois par onglet/session de navigateur.",
    sessions: "Une session = une visite. Elle se termine après 30 minutes sans activité.",
    pageviews: "Nombre de pages (écrans) ouvertes. Un rechargement compte comme une nouvelle vue.",
    signups: "Comptes GAX créés sur la période.",
    convRate: "Inscriptions ÷ visiteurs arrivés sans être connectés, sur la période.",
    dau: "Joueurs actifs aujourd'hui (au moins une page ouverte connecté ou une action). Comparé à hier.",
    wau: "Joueurs actifs sur les 7 derniers jours. Comparé aux 7 jours précédents.",
    mau: "Joueurs actifs sur les 30 derniers jours. Comparé aux 30 jours précédents.",
    stickiness: "DAU ÷ MAU : part des joueurs du mois qui reviennent chaque jour. Plus c'est haut, plus l'usage est quotidien.",
    vaults: "Coffres ouverts sur la période ; le second chiffre indique le nombre de joueurs distincts.",
    convGax: "Conversions monnaie de monde ⇄ actifs du wallet. Volume exprimé en unités de Solde GAX (contre-valeur indicative, sans valeur monétaire).",
    swapGax: "Swaps entre actifs du wallet. Volume en unités de Solde GAX (indicatif).",
    transfers: "Transferts P2P instantanés entre joueurs (vers un @pseudo ou une adresse GAX).",
    sales: "Ventes conclues sur la Marketplace entre joueurs ; volume en GAX.",
    listings: "Objets mis en vente sur la Marketplace.",
    airValidated: "Publications airdrop vérifiées en ligne sur le réseau social associé.",
    airRejected: "Publications refusées (lien invalide, publication introuvable, profil au lieu d'une publication…).",
    avgSession: "Durée moyenne entre la première et la dernière activité d'une session.",
    bounceRate: "Part des sessions avec une seule page vue et aucune action.",
    pagesPerSession: "Nombre moyen de pages vues par session.",
    errRate: "Part des requêtes API terminées en erreur serveur (5xx).",
    p95: "95 % des requêtes API répondent plus vite que cette durée (latence côté serveur, sauvegarde comprise).",
    p50: "Latence médiane des requêtes API.",
    avgTime: "Temps moyen passé sur la page avant d'en changer (les sorties sans activité ultérieure ne sont pas comptées).",
    exitRate: "Part des vues de cette page qui terminent la session.",
    funnel: "Parcours des nouveaux venus : visite → page d'inscription → compte créé → vidéo de bienvenue → première action de jeu ou d'économie. Les étapes 3 à 5 suivent les comptes créés sur la période.",
    retention: "Part des joueurs d'une cohorte (semaine d'inscription) revenus au moins une fois à J+1, J+7 ou J+30 ou après. « — » : pas encore mesurable.",
    heatmap: "Volume d'activité (vues et actions) par jour de la semaine et heure de Paris, sur la période (au moins 7 jours).",
    channels: "Origine des sessions : Direct (aucun référent), Recherche, Réseaux sociaux, Sites référents ou Campagne (paramètres utm_*).",
    geo: "Pays estimé sans adresse IP : en-tête pays du CDN s'il existe, sinon région de la langue du navigateur (ex. fr-FR → France).",
    uptime: "Temps écoulé depuis le dernier démarrage du serveur GAX.",
    persistence: "Où les données sont sauvegardées : Supabase (persistant) ou fichiers locaux.",
  };

  // ---------- Helpers DOM ----------
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(3)) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  };
  const NS = "http://www.w3.org/2000/svg";
  const s = (tag, attrs, ...kids) => { const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v); for (const c of kids) if (c) el.append(c); return el; };
  const fmt = (n) => (n == null || Number.isNaN(Number(n)) ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 }));
  const fmtPct = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %");
  const fmtGax = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " GAX");
  const fmtMs = (n) => (n == null ? "—" : n >= 1000 ? (n / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " s" : Math.round(n) + " ms");
  const fmtDur = (sec) => { if (sec == null) return "—"; sec = Math.round(sec); if (sec < 60) return sec + " s"; const m = Math.floor(sec / 60), r = sec % 60; if (m < 60) return m + " min " + String(r).padStart(2, "0") + " s"; const hh = Math.floor(m / 60); return hh + " h " + String(m % 60).padStart(2, "0") + " min"; };
  const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const hmFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const dFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, day: "2-digit", month: "2-digit" });
  const dhFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "short", hour: "2-digit" });
  const fullFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const dayLong = new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
  const fdate = (ts) => (ts ? fullFmt.format(new Date(ts)) : "—");
  const ago = (ts) => { if (!ts) return "—"; const d = Math.max(0, Math.round((Date.now() - ts) / 1000)); return d < 60 ? "il y a " + d + " s" : d < 3600 ? "il y a " + Math.floor(d / 60) + " min" : d < 86400 ? "il y a " + Math.floor(d / 3600) + " h" : "il y a " + Math.floor(d / 86400) + " j"; };
  const bucketLabel = (t, step, range) => step === "min" ? hmFmt.format(new Date(t)) : step === "day" ? dFmt.format(new Date(t)) : range === "7j" ? dhFmt.format(new Date(t)) + " h" : hmFmt.format(new Date(t));
  function countTo(el, to, f = fmt) {
    const from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    if (reduced() || from === to || to == null || !Number.isFinite(Number(to))) { el.textContent = f(to); return; }
    const t0 = performance.now(), dur = 700;
    (function step(t) {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const v = from + (to - from) * e;
      el.textContent = f(Number.isInteger(to) ? Math.round(v) : Math.round(v * 10) / 10);
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }
  const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p; return 10 * p; };

  // ---------- Infobulle unique ----------
  const tipEl = h("div", { class: "tip", role: "tooltip" });
  document.body.append(tipEl);
  const tip = {
    show(rows, x, y, title) {
      tipEl.replaceChildren(...(title ? [h("div", { class: "tip-t" }, title)] : []), ...rows.map((r) => {
        if (typeof r === "string") return h("div", { class: "tip-p" }, r);
        const sw = h("i", { class: "tip-sw" }); if (r[2]) sw.style.background = r[2];
        return h("div", { class: "tip-r" }, r[2] ? sw : null, h("span", {}, r[0]), h("b", {}, r[1]));
      }));
      tipEl.classList.add("on");
      const w = tipEl.offsetWidth, hh = tipEl.offsetHeight;
      let left = x + 14, top = y + 14;
      if (left + w > innerWidth - 8) left = x - w - 14;
      if (top + hh > innerHeight - 8) top = y - hh - 14;
      tipEl.style.left = Math.max(8, left) + "px"; tipEl.style.top = Math.max(8, top) + "px";
    },
    hide() { tipEl.classList.remove("on"); },
  };
  const hoverTip = (el, fn) => {
    el.addEventListener("mousemove", (e) => { const r = fn(e); if (r) tip.show(r.rows, e.clientX, e.clientY, r.title); else tip.hide(); });
    el.addEventListener("mouseleave", () => tip.hide());
    el.addEventListener("focus", () => { const b = el.getBoundingClientRect(); const r = fn({ clientX: b.left + b.width / 2, clientY: b.top, target: el }); if (r) tip.show(r.rows, b.left, b.bottom, r.title); });
    el.addEventListener("blur", () => tip.hide());
  };
  const gl = (key) => { if (!GLOSSARY[key]) return null; const b = h("button", { type: "button", class: "gl", "aria-label": "Définition : " + GLOSSARY[key] }, "i"); hoverTip(b, () => ({ rows: [GLOSSARY[key]] })); return b; };

  // ---------- Graphiques ----------
  /** Graphique temporel : séries en barres (empilables) et/ou lignes, survol avec infobulle. */
  function timeChart(buckets, { series, step, range, height = 230, onPick, yFmt = fmt } = {}) {
    const box = h("div", { class: "tchart" });
    const draw = () => {
      const W = Math.max(280, box.clientWidth || 760), H = height, pl = 40, pr = 12, pt = 12, pb = 26;
      const n = buckets.length || 1, iw = W - pl - pr, ih = H - pt - pb, bw = iw / n;
      const bars = series.filter((x) => x.type === "bar"), lines = series.filter((x) => x.type !== "bar");
      const stackMax = Math.max(0, ...buckets.map((b) => bars.reduce((a, x) => a + (x.get(b) || 0), 0)));
      const lineMax = Math.max(0, ...buckets.flatMap((b) => lines.map((x) => x.get(b) || 0)));
      const ymax = niceMax(Math.max(stackMax, lineMax, 1));
      const y = (v) => pt + ih - (v / ymax) * ih;
      const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "chart-svg", width: W, height: H, role: "img" });
      for (let i = 0; i <= 4; i++) {
        const v = (ymax / 4) * i, yy = y(v);
        svg.append(s("line", { x1: pl, x2: W - pr, y1: yy, y2: yy, class: "grid-l" }));
        const tx = s("text", { x: pl - 6, y: yy + 3, class: "ax", "text-anchor": "end" }); tx.textContent = yFmt(Math.round(v * 10) / 10); svg.append(tx);
      }
      const labEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));
      buckets.forEach((b, i) => {
        if (i % labEvery === 0 || i === n - 1) { const tx = s("text", { x: pl + bw * i + bw / 2, y: H - 8, class: "ax", "text-anchor": "middle" }); tx.textContent = bucketLabel(b.t, step, range); svg.append(tx); }
        let acc = 0;
        for (const ser of bars) {
          const v = ser.get(b) || 0; if (!v) continue;
          const r = s("rect", { x: pl + bw * i + bw * 0.14, width: Math.max(1, bw * 0.72), y: y(acc + v), height: Math.max(0.5, y(acc) - y(acc + v)), rx: Math.min(3, bw * 0.2), class: "bar-s grow", fill: ser.color });
          r.style.animationDelay = Math.min(600, i * 8) + "ms";
          svg.append(r); acc += v;
        }
      });
      for (const ser of lines) {
        const pts = buckets.map((b, i) => [pl + bw * i + bw / 2, y(ser.get(b) || 0)]);
        if (!pts.length) continue;
        const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
        if (ser.area) {
          const gid = "g" + Math.random().toString(36).slice(2, 8);
          const grad = s("linearGradient", { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, s("stop", { offset: "0", "stop-color": ser.color, "stop-opacity": ".35" }), s("stop", { offset: "1", "stop-color": ser.color, "stop-opacity": "0" }));
          svg.append(s("defs", {}, grad));
          svg.append(s("path", { d: d + ` L${pts[pts.length - 1][0].toFixed(1)} ${pt + ih} L${pts[0][0].toFixed(1)} ${pt + ih} Z`, fill: `url(#${gid})`, class: "area-f" }));
        }
        const path = s("path", { d, class: "line-s draw", stroke: ser.color, pathLength: "1" });
        if (ser.dash) path.setAttribute("stroke-dasharray", "4 4"), path.classList.remove("draw");
        svg.append(path);
      }
      const cross = s("line", { y1: pt, y2: pt + ih, class: "cross" });
      const dots = lines.map((ser) => { const c = s("circle", { r: 4, class: "hdot", fill: ser.color }); return c; });
      svg.append(cross, ...dots);
      const hit = s("rect", { x: pl, y: pt, width: iw, height: ih, class: "hit", tabindex: "0" });
      svg.append(hit);
      const idxOf = (e) => { const r = svg.getBoundingClientRect(); const x = (e.clientX - r.left) * (W / r.width); return Math.max(0, Math.min(n - 1, Math.floor((x - pl) / bw))); };
      hoverTip(hit, (e) => {
        const i = idxOf(e), b = buckets[i]; if (!b) return null;
        const cx = pl + bw * i + bw / 2;
        cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.classList.add("on");
        lines.forEach((ser, k) => { dots[k].setAttribute("cx", cx); dots[k].setAttribute("cy", y(ser.get(b) || 0)); dots[k].classList.add("on"); });
        const rows = series.filter((ser) => !ser.hideZero || ser.get(b)).map((ser) => [ser.label, (ser.fmt || fmt)(ser.get(b)), ser.color]);
        const end = buckets[i + 1] ? buckets[i + 1].t : null;
        return { title: fdate(b.t).replace(/:\d\d$/, "") + (end && step !== "min" ? " → " + (step === "day" ? dFmt.format(new Date(end)) : hmFmt.format(new Date(end))) : ""), rows: rows.length ? rows : ["Aucune donnée"] };
      });
      hit.addEventListener("mouseleave", () => { cross.classList.remove("on"); dots.forEach((d) => d.classList.remove("on")); });
      if (onPick) { hit.classList.add("pick"); hit.addEventListener("click", (e) => onPick(buckets[idxOf(e)])); }
      box.replaceChildren(svg);
    };
    requestAnimationFrame(draw);
    box._redraw = draw;
    return box;
  }
  function legend(items) { return h("div", { class: "legend" }, items.map(([label, color]) => { const sw = h("i", { class: "sw" }); sw.style.background = color; return h("span", {}, sw, label); })); }
  function sparkline(values, { color = "#22d3ff", labels = [], f = fmt } = {}) {
    const W = 120, H = 34, n = values.length;
    const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "spark", preserveAspectRatio: "none" });
    if (n < 2) return svg;
    const mx = Math.max(1, ...values);
    const pts = values.map((v, i) => [(i / (n - 1)) * W, H - 3 - ((v || 0) / mx) * (H - 6)]);
    const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    svg.append(s("path", { d: d + ` L${W} ${H} L0 ${H} Z`, class: "spark-a", fill: color }), s("path", { d, class: "spark-l draw", stroke: color, pathLength: "1" }));
    const dot = s("circle", { r: 2.6, class: "hdot", fill: color }); svg.append(dot);
    hoverTip(svg, (e) => {
      const r = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
      dot.setAttribute("cx", pts[i][0]); dot.setAttribute("cy", pts[i][1]); dot.classList.add("on");
      return { title: labels[i] || "", rows: [["Valeur", f(values[i])]] };
    });
    svg.addEventListener("mouseleave", () => dot.classList.remove("on"));
    return svg;
  }
  function donut(items, { center, label = "", f = fmt, onPick, colors = PALETTE } = {}) {
    const total = items.reduce((a, x) => a + x.n, 0);
    const R = 46, C = 2 * Math.PI * R;
    const svg = s("svg", { viewBox: "0 0 120 120", class: "donut" });
    svg.append(s("circle", { cx: 60, cy: 60, r: R, class: "trk" }));
    let off = 0;
    const segs = [];
    items.forEach((it, i) => {
      const len = total ? (it.n / total) * C : 0;
      const c = s("circle", { cx: 60, cy: 60, r: R, class: "dseg", stroke: colors[i % colors.length], "stroke-dasharray": `${Math.max(0, len - 1.2)} ${C}`, "stroke-dashoffset": -off, transform: "rotate(-90 60 60)", tabindex: "0" });
      hoverTip(c, () => ({ title: it.label || it.k, rows: [["Nombre", f(it.n)], ["Part", fmtPct(total ? Math.round((it.n / total) * 1000) / 10 : 0)]] }));
      if (onPick) { c.classList.add("pick"); c.addEventListener("click", () => onPick(it)); }
      segs.push(c); svg.append(c); off += len;
    });
    const wrap = h("div", { class: "donut-wrap" }, svg, h("div", { class: "donut-c" }, h("b", {}, center != null ? center : f(total)), h("span", {}, label)));
    const leg = h("div", { class: "dleg" }, items.map((it, i) => {
      const sw = h("i", { class: "sw" }); sw.style.background = colors[i % colors.length];
      const row = h("div", { class: "dl" + (onPick ? " pick" : "") }, sw, h("span", {}, it.label || it.k), h("b", {}, f(it.n)), h("em", {}, fmtPct(total ? Math.round((it.n / total) * 1000) / 10 : 0)));
      row.addEventListener("mouseenter", () => segs[i] && segs[i].classList.add("hl")); row.addEventListener("mouseleave", () => segs[i] && segs[i].classList.remove("hl"));
      if (onPick) row.addEventListener("click", () => onPick(it));
      return row;
    }));
    return items.length && total ? h("div", { class: "donut-box" }, wrap, leg) : empty("Aucune donnée sur la période.");
  }
  function barList(items, { f = fmt, color, onPick, max = 10, sub } = {}) {
    if (!items.length) return empty("Aucune donnée sur la période.");
    const mx = Math.max(1, ...items.map((x) => x.n));
    const total = items.reduce((a, x) => a + x.n, 0);
    return h("div", { class: "bars" }, items.slice(0, max).map((it, i) => {
      const fill = h("span", { class: "fill" }); fill.style.width = (it.n / mx) * 100 + "%"; if (color) fill.style.background = typeof color === "function" ? color(it, i) : color;
      const row = h("div", { class: "bar" + (onPick ? " pick" : ""), tabindex: onPick ? "0" : null }, h("span", { class: "bl" }, it.label || it.k), h("span", { class: "track" }, fill), h("b", {}, f(it.n)));
      hoverTip(row, () => ({ title: it.label || it.k, rows: [["Valeur", f(it.n)], ["Part", fmtPct(total ? Math.round((it.n / total) * 1000) / 10 : 0)], ...(sub ? sub(it) : [])] }));
      if (onPick) { row.addEventListener("click", () => onPick(it)); row.addEventListener("keydown", (e) => { if (e.key === "Enter") onPick(it); }); }
      return row;
    }));
  }
  function heatmap(m) {
    const days = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
    const mx = Math.max(1, ...m.flat());
    const total = m.flat().reduce((a, b) => a + b, 0);
    if (!total) return empty("Aucune activité enregistrée sur la période.");
    const grid = h("div", { class: "heat" }, h("span", {}), ...Array.from({ length: 24 }, (_, i) => h("span", { class: "hx" }, i % 3 === 0 ? String(i) : "")));
    m.forEach((row, d) => {
      grid.append(h("span", { class: "hy" }, days[d]));
      row.forEach((v, hr) => {
        const c = h("span", { class: "hc" + (v ? "" : " z") });
        if (v) c.style.background = `rgba(34,211,255,${0.12 + 0.88 * (v / mx)})`;
        hoverTip(c, () => ({ title: `${days[d]} · ${hr} h – ${hr + 1} h`, rows: [["Activité", fmt(v)], ["Part", fmtPct(Math.round((v / total) * 1000) / 10)]] }));
        grid.append(c);
      });
    });
    return h("div", { class: "heat-box" }, grid, h("div", { class: "heat-leg" }, "moins", h("i", {}), "plus"));
  }
  const empty = (msg) => h("p", { class: "empty" }, msg);

  // ---------- Tableau triable et paginé ----------
  function table({ cols, rows, pageSize = 10, onRow, emptyMsg = "Aucune donnée sur la période.", sort: s0 }) {
    const st = { key: s0 ? s0[0] : null, dir: s0 ? s0[1] : -1, page: 0 };
    const box = h("div", { class: "tbl-box" });
    const render = () => {
      if (!rows.length) return box.replaceChildren(empty(emptyMsg));
      const col = cols.find((c) => c.k === st.key);
      const sorted = col ? rows.slice().sort((a, b) => {
        const va = col.sortv ? col.sortv(a) : a[col.k], vb = col.sortv ? col.sortv(b) : b[col.k];
        if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1;
        return (typeof va === "string" ? va.localeCompare(vb, "fr") : va - vb) * st.dir;
      }) : rows;
      const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
      st.page = Math.min(st.page, pages - 1);
      const slice = sorted.slice(st.page * pageSize, st.page * pageSize + pageSize);
      const thead = h("thead", {}, h("tr", {}, cols.map((c) => {
        const th = h("th", { class: (c.num ? "num " : "") + (st.key === c.k ? "sorted" : ""), scope: "col" },
          h("button", { type: "button", class: "th-b", onclick: () => { if (st.key === c.k) st.dir *= -1; else { st.key = c.k; st.dir = c.num ? -1 : 1; } st.page = 0; render(); } },
            c.label, st.key === c.k ? (st.dir > 0 ? " ▲" : " ▼") : ""), c.gl ? gl(c.gl) : null);
        return th;
      })));
      const tbody = h("tbody", {}, slice.map((r) => {
        const tr = h("tr", { class: onRow ? "pick" : "", tabindex: onRow ? "0" : null }, cols.map((c) => h("td", { class: c.num ? "num" : "" }, c.fmt ? c.fmt(r[c.k], r) : r[c.k] == null ? "—" : r[c.k])));
        if (onRow) { tr.addEventListener("click", () => onRow(r)); tr.addEventListener("keydown", (e) => { if (e.key === "Enter") onRow(r); }); }
        return tr;
      }));
      const foot = h("div", { class: "tbl-foot" },
        h("span", {}, `${fmt(st.page * pageSize + 1)}–${fmt(Math.min(sorted.length, (st.page + 1) * pageSize))} sur ${fmt(sorted.length)}`),
        h("div", { class: "pager" },
          h("button", { type: "button", class: "btn sm", disabled: st.page === 0 ? true : null, onclick: () => { st.page--; render(); } }, "‹ Préc."),
          h("span", {}, `Page ${st.page + 1} / ${pages}`),
          h("button", { type: "button", class: "btn sm", disabled: st.page >= pages - 1 ? true : null, onclick: () => { st.page++; render(); } }, "Suiv. ›")));
      box.replaceChildren(...[h("div", { class: "tbl-scroll" }, h("table", { class: "tbl" }, thead, tbody)), sorted.length > pageSize ? foot : null].filter(Boolean));
    };
    render();
    return box;
  }

  // ---------- Tiroir de détail ----------
  const drawerBody = h("div", { class: "dr-body" });
  const drawerTitle = h("h2", {}), drawerSub = h("div", { class: "dr-sub" });
  const drawer = h("aside", { class: "drawer", "aria-hidden": "true", role: "dialog", "aria-modal": "true", "aria-label": "Détail" },
    h("div", { class: "dr-head" }, h("div", {}, drawerTitle, drawerSub), h("button", { type: "button", class: "btn ghost", "aria-label": "Fermer", onclick: () => closeDrawer() }, "✕")),
    drawerBody);
  const backdrop = h("div", { class: "backdrop", onclick: () => closeDrawer() });
  document.body.append(backdrop, drawer);
  function openDrawer(title, sub, body) {
    drawerTitle.textContent = title; drawerSub.replaceChildren(...[].concat(sub || []));
    drawerBody.replaceChildren(body); drawerBody.scrollTop = 0;
    drawer.classList.add("on"); backdrop.classList.add("on"); drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("dr-open");
  }
  function closeDrawer() { drawer.classList.remove("on"); backdrop.classList.remove("on"); drawer.setAttribute("aria-hidden", "true"); document.body.classList.remove("dr-open"); tip.hide(); }
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });
  const kv = (pairs) => h("dl", { class: "kv" }, pairs.filter(Boolean).map(([k, v, g]) => [h("dt", {}, k, g ? gl(g) : null), h("dd", {}, v == null || v === "" ? "—" : v)]));

  // ---------- État ----------
  const SECTIONS = [
    ["overview", "Vue d'ensemble", "◉"], ["realtime", "Temps réel", "⚡"], ["audience", "Audience", "👥"], ["acquisition", "Acquisition", "🧭"],
    ["funnel", "Entonnoir", "⏬"], ["retention", "Rétention", "🔁"], ["economy", "Économie", "⇄"], ["market", "Marketplace", "🛒"],
    ["airdrops", "Airdrops", "🪂"], ["users", "Utilisateurs", "🧑"], ["health", "Santé", "🩺"],
  ];
  const RANGES = [["live", "Direct"], ["1h", "1 h"], ["24h", "24 h"], ["7j", "7 j"], ["30j", "30 j"]];
  const state = {
    section: "overview", f: { range: "24h", type: "", view: "", device: "", who: "", q: "" },
    data: null, loading: false, loadedAt: 0, error: null,
    events: [], cats: {}, filter: new Set(), paused: false, buffer: [], feedQ: "", online: null, today: null, series: [], connected: false,
  };
  const catLabel = (c) => (state.cats[c] && state.cats[c].label) || c;
  const catIcon = (c) => (state.cats[c] && state.cats[c].icon) || "•";
  const catColor = (c) => CAT_COLORS[c] || CAT_COLORS.other;

  // ---------- Structure ----------
  const dot = h("span", { class: "conn-dot" });
  const connTxt = h("span", { class: "conn-txt" }, "Connexion…");
  const clock = h("span", { class: "clock" });
  const menuBtn = h("button", { type: "button", class: "btn ghost menu-b", "aria-label": "Menu", onclick: () => document.body.classList.toggle("nav-open") }, "☰");
  const logout = h("form", { method: "post", action: "/logout", class: "logout" }, h("button", { type: "submit", class: "btn ghost" }, "Se déconnecter"));
  const topOnline = h("b", {}, "—");
  const top = h("header", { class: "top" }, menuBtn,
    h("div", { class: "brand" }, h("span", { class: "logo" }, h("i")), h("div", {}, h("b", {}, "GAX Live"), h("span", {}, "Analytique privée · temps réel"))),
    h("div", { class: "spacer" }),
    h("div", { class: "top-on", title: "En ligne maintenant" }, h("span", { class: "pulse" }), topOnline, h("span", { class: "muted" }, " en ligne")),
    h("div", { class: "conn" }, dot, connTxt), clock, logout);
  const navLinks = {};
  const nav = h("nav", { class: "side", "aria-label": "Sections" },
    h("div", { class: "side-t" }, "Analyse"),
    SECTIONS.map(([k, label, ic]) => { const a = h("a", { href: "#/" + k, class: "nl" }, h("span", { class: "ni" }, ic), h("span", {}, label)); navLinks[k] = a; return a; }),
    h("div", { class: "side-foot" }, h("p", {}, "Données pseudonymisées : aucun e-mail, mot de passe ni adresse IP."), h("p", { class: "cov" })));
  const navScrim = h("div", { class: "nav-scrim", onclick: () => document.body.classList.remove("nav-open") });

  // Barre d'outils : période + filtres + export
  const rangeBtns = {};
  const rangeSeg = h("div", { class: "seg", role: "group", "aria-label": "Période" }, RANGES.map(([k, l]) => { const b = h("button", { type: "button", class: "seg-b", onclick: () => setF({ range: k }) }, l); rangeBtns[k] = b; return b; }));
  const selType = h("select", { class: "sel", "aria-label": "Type d'événement", onchange: () => setF({ type: selType.value }) });
  const selView = h("select", { class: "sel", "aria-label": "Page", onchange: () => setF({ view: selView.value }) });
  const selDev = h("select", { class: "sel", "aria-label": "Appareil", onchange: () => setF({ device: selDev.value }) }, h("option", { value: "" }, "Tous appareils"), h("option", { value: "desktop" }, "🖥 Ordinateur"), h("option", { value: "mobile" }, "📱 Mobile"));
  const selWho = h("select", { class: "sel", "aria-label": "Connecté ou visiteur", onchange: () => setF({ who: selWho.value }) }, h("option", { value: "" }, "Tous"), h("option", { value: "user" }, "Joueurs connectés"), h("option", { value: "visitor" }, "Visiteurs anonymes"));
  const qIn = h("input", { class: "search", type: "search", placeholder: "Pseudo, clé u_/v_…", "aria-label": "Rechercher un joueur ou visiteur", maxlength: "40" });
  let qTimer = 0;
  qIn.addEventListener("input", () => { clearTimeout(qTimer); qTimer = setTimeout(() => setF({ q: qIn.value.trim() }), 450); });
  const resetBtn = h("button", { type: "button", class: "btn sm ghost", onclick: () => { qIn.value = ""; setF({ type: "", view: "", device: "", who: "", q: "" }); } }, "Réinitialiser");
  const exportEv = h("a", { class: "btn sm", download: "" }, "⬇ CSV événements");
  const exportSe = h("a", { class: "btn sm", download: "" }, "⬇ CSV sessions");
  const refreshInfo = h("span", { class: "refresh" });
  const refreshBtn = h("button", { type: "button", class: "btn sm ghost", "aria-label": "Actualiser", onclick: () => load() }, "↻");
  const activeChips = h("div", { class: "fchips" });
  const toolbar = h("div", { class: "toolbar" },
    h("div", { class: "tb-row" }, rangeSeg, selType, selView, selDev, selWho, qIn, resetBtn, h("div", { class: "spacer" }), refreshInfo, refreshBtn, exportEv, exportSe),
    activeChips);
  const pageHead = h("div", { class: "page-head" });
  const main = h("main", { class: "content" });
  const shell = h("div", { class: "shell" }, nav, navScrim, h("div", { class: "main-col" }, toolbar, h("div", { class: "wrap" }, pageHead, main)));
  document.getElementById("app").append(top, shell);
  setInterval(() => { clock.textContent = timeFmt.format(new Date()) + " · Paris"; }, 1000);

  // ---------- Données ----------
  const qs = (extra = {}) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ ...state.f, ...extra })) if (v) p.set(k, v); return p.toString(); };
  function setF(patch) {
    Object.assign(state.f, patch);
    syncHash();
    load();
  }
  function syncHash() {
    const p = qs();
    const want = "#/" + state.section + (p ? "?" + p : "");
    if (location.hash !== want) history.replaceState(null, "", want);
  }
  function readHash() {
    const m = /^#\/([a-z]+)(?:\?(.*))?$/.exec(location.hash || "");
    const sec = m && SECTIONS.some(([k]) => k === m[1]) ? m[1] : "overview";
    state.section = sec;
    if (m && m[2]) { const p = new URLSearchParams(m[2]); for (const k of Object.keys(state.f)) state.f[k] = p.get(k) || (k === "range" ? "24h" : ""); }
  }
  let loadSeq = 0;
  async function load() {
    const seq = ++loadSeq;
    state.loading = true; document.body.classList.add("loading");
    try {
      const r = await fetch("/api/analytics?" + qs(), { credentials: "same-origin", cache: "no-store" });
      if (r.status === 404) { checkSession(); throw new Error("Session expirée"); }
      const j = await r.json();
      if (seq !== loadSeq) return;
      if (!r.ok || !j.ok) throw new Error(j.message || "Analyse indisponible");
      state.data = j; state.error = null; state.loadedAt = Date.now();
    } catch (e) { if (seq === loadSeq) state.error = e.message || "Erreur"; }
    if (seq !== loadSeq) return;
    state.loading = false; document.body.classList.remove("loading");
    syncToolbar();
    render();
  }
  function syncToolbar() {
    for (const [k, b] of Object.entries(rangeBtns)) b.classList.toggle("on", state.f.range === k);
    const D = state.data;
    const opts = (sel, first, list, cur) => {
      const have = new Set(list.map((x) => x.v));
      if (cur && !have.has(cur)) list = [{ v: cur, l: cur }].concat(list);
      sel.replaceChildren(h("option", { value: "" }, first), ...list.map((x) => h("option", { value: x.v, selected: x.v === cur ? true : null }, x.l)));
      sel.value = cur || "";
    };
    if (D) {
      const cats = [...new Set(D.options.types.map((t) => t.cat))];
      opts(selType, "Tous les événements", cats.map((c) => ({ v: "cat:" + c, l: catIcon(c) + " " + catLabel(c) + " (catégorie)" })).concat(D.options.types.map((t) => ({ v: t.type, l: "   " + t.label + " · " + fmt(t.n) }))), state.f.type);
      opts(selView, "Toutes les pages", D.options.views.map((v) => ({ v: v.view, l: vname(v.view) + " · " + fmt(v.n) })), state.f.view);
    }
    selDev.value = state.f.device; selWho.value = state.f.who;
    if (document.activeElement !== qIn) qIn.value = state.f.q;
    exportEv.href = "/api/export.csv?" + qs({ kind: "events" });
    exportSe.href = "/api/export.csv?" + qs({ kind: "sessions" });
    const chips = [];
    const chip = (label, key) => chips.push(h("button", { type: "button", class: "fchip", onclick: () => { if (key === "q") qIn.value = ""; setF({ [key]: "" }); } }, label, " ✕"));
    if (state.f.type) chip("Type : " + (state.f.type.startsWith("cat:") ? catLabel(state.f.type.slice(4)) : (D && (D.options.types.find((t) => t.type === state.f.type) || {}).label) || state.f.type), "type");
    if (state.f.view) chip("Page : " + vname(state.f.view), "view");
    if (state.f.device) chip(state.f.device === "mobile" ? "Mobile" : "Ordinateur", "device");
    if (state.f.who) chip(state.f.who === "user" ? "Joueurs connectés" : "Visiteurs anonymes", "who");
    if (state.f.q) chip("Recherche : " + state.f.q, "q");
    activeChips.replaceChildren(...chips);
    activeChips.classList.toggle("on", chips.length > 0);
    const cov = nav.querySelector(".cov");
    if (D && D.coverage) cov.textContent = "Historique détaillé depuis le " + (D.coverage.rawFrom ? dFmt.format(new Date(D.coverage.rawFrom)) : "—") + " · " + fmt(D.coverage.rawCount) + " événements conservés (max " + fmt(D.coverage.rawCap) + ").";
  }
  setInterval(() => { refreshInfo.textContent = state.loadedAt ? "Actualisé " + ago(state.loadedAt) : ""; }, 1000);
  setInterval(() => {
    if (document.hidden || state.section === "realtime") return;
    const every = state.f.range === "live" ? 10_000 : state.f.range === "1h" ? 20_000 : 60_000;
    if (Date.now() - state.loadedAt > every && !state.loading) load();
  }, 5000);

  // ---------- Composants analytiques ----------
  function delta(v, p, invert) {
    if (v == null || p == null) return h("span", { class: "dl0" }, "—");
    if (p === 0 && v === 0) return h("span", { class: "dl0" }, "= 0");
    if (p === 0) return h("span", { class: "dlu" + (invert ? " bad" : " good") }, "▲ nouveau");
    const d = ((v - p) / Math.abs(p)) * 100;
    const up = d > 0.05, down = d < -0.05;
    const good = invert ? down : up, bad = invert ? up : down;
    return h("span", { class: (up ? "dlu" : down ? "dld" : "dl0") + (good ? " good" : bad ? " bad" : "") }, (up ? "▲ " : down ? "▼ " : "= ") + Math.abs(d).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " %");
  }
  function kpi({ label, k, v, p, f = fmt, g, spark, color = "#22d3ff", invert, sub, ref }) {
    const D = state.data;
    if (k && D) { const x = D.kpis[k] || {}; if (v === undefined) v = x.v; if (p === undefined) p = x.p; }
    const num = h("b", { class: "kv-n" }, "—");
    const card = h("div", { class: "kpi" },
      h("div", { class: "kpi-h" }, h("span", {}, label), g ? gl(g) : null),
      num,
      h("div", { class: "kpi-f" }, delta(v, p, invert), p != null ? h("span", { class: "muted" }, " vs " + f(p)) : null),
      sub ? h("div", { class: "kpi-s" }, sub) : null,
      spark && D ? sparkline(D.timeline.map(spark), { color, labels: D.timeline.map((b) => bucketLabel(b.t, D.step, D.range)) }) : null);
    card.style.setProperty("--c", color);
    countTo(num, v, f);
    if (ref) ref(num);
    return card;
  }
  const kgrid = (...cards) => h("div", { class: "kpis" }, cards);
  const card = (title, opts, ...body) => {
    const o = opts || {};
    return h("section", { class: "card" + (o.cls ? " " + o.cls : "") },
      h("div", { class: "head" }, h("h2", {}, title, o.g ? gl(o.g) : null), o.right || null),
      ...body);
  };
  const grid = (cls, ...kids) => h("div", { class: "grid " + cls }, kids);
  const prevLabel = () => ({ live: "30 min précédentes", "1h": "heure précédente", "24h": "24 h précédentes", "7j": "7 jours précédents", "30j": "30 jours précédents" }[state.f.range]);
  function catSeries(cats) { return cats.map((c) => ({ label: catIcon(c) + " " + catLabel(c), color: catColor(c), type: "bar", get: (b) => b.cats[c] || 0, hideZero: true })); }
  function topCats(D, n = 8, only) {
    const tot = {};
    for (const b of D.timeline) for (const [c, v] of Object.entries(b.cats)) if (!only || only.includes(c)) tot[c] = (tot[c] || 0) + v;
    return Object.entries(tot).sort((a, b) => b[1] - a[1]).slice(0, n).map(([c]) => c);
  }
  function activityChart(D, opts = {}) {
    return timeChart(D.timeline, {
      step: D.step, range: D.range, height: opts.height || 250,
      series: [
        { label: "Pages vues", color: "rgba(139,92,246,.75)", type: "bar", get: (b) => b.pv },
        { label: "Actions", color: "rgba(255,79,216,.8)", type: "bar", get: (b) => b.ev },
        { label: "En ligne (pic)", color: "#22d3ff", type: "line", area: true, get: (b) => b.online },
        { label: "Visiteurs", color: "#3cf2c4", type: "line", dash: true, get: (b) => b.visitors },
      ],
      onPick: (b) => openBucket(b, D),
    });
  }
  function openBucket(b, D) {
    const cats = Object.entries(b.cats).sort((a, c) => c[1] - a[1]).map(([c, n]) => ({ k: c, label: catIcon(c) + " " + catLabel(c), n }));
    openDrawer("Tranche du " + fdate(b.t).replace(/:\d\d$/, ""), "Détail de la période sélectionnée",
      h("div", {}, kv([["En ligne (pic)", fmt(b.online), "peak"], ["Moyenne en ligne", fmt(b.avg)], ["Joueurs connectés (pic)", fmt(b.users)], ["Visiteurs", fmt(b.visitors), "visitors"], ["Pages vues", fmt(b.pv)], ["Actions", fmt(b.ev)], ["Inscriptions", fmt(b.signups)], ["Requêtes API", fmt(b.rq)], ["Erreurs 5xx", fmt(b.e5)]]),
        h("h3", {}, "Actions par catégorie"), barList(cats, { color: (it) => catColor(it.k), onPick: (it) => { closeDrawer(); setF({ type: "cat:" + it.k }); } })));
  }

  // ---------- Sections ----------
  const S = {};
  S.overview = (D) => {
    const latest = state.events.filter((e) => e.type !== "page.view").slice(-8).reverse();
    return [
      kgrid(
        kpi({ label: "En ligne maintenant", v: state.online ? state.online.total : null, p: null, g: "online", spark: (b) => b.online, color: "#22d3ff", sub: state.online ? `${fmt(state.online.users)} connectés · ${fmt(state.online.visitors)} visiteurs` : null, ref: (el) => { overviewOnline = el; } }),
        kpi({ label: "Pic simultané", k: "peak", g: "peak", spark: (b) => b.online, color: "#60a5fa" }),
        kpi({ label: "Visiteurs uniques", k: "visitors", g: "visitors", spark: (b) => b.visitors, color: "#3cf2c4" }),
        kpi({ label: "Sessions", k: "sessions", g: "sessions", color: "#34d399" }),
        kpi({ label: "Pages vues", k: "pageviews", g: "pageviews", spark: (b) => b.pv, color: "#8b5cf6" }),
        kpi({ label: "Inscriptions", k: "signups", g: "signups", spark: (b) => b.signups, color: "#3cf2c4" }),
        kpi({ label: "Conversion visiteur → inscrit", k: "convRate", f: fmtPct, g: "convRate", color: "#f472b6" }),
        kpi({ label: "DAU", k: "dau", g: "dau", color: "#22d3ff" }),
        kpi({ label: "WAU", k: "wau", g: "wau", color: "#22d3ff" }),
        kpi({ label: "MAU", k: "mau", g: "mau", color: "#22d3ff" }),
        kpi({ label: "Coffres ouverts", k: "vaults", g: "vaults", spark: (b) => b.cats.vault || 0, color: "#ffc94a", sub: fmt(D.kpis.vaultUsers.v) + " joueurs distincts" }),
        kpi({ label: "Volume converti", k: "convGax", f: fmtGax, g: "convGax", spark: (b) => b.cats.convert || 0, color: "#a78bfa", sub: fmt(D.kpis.conversions.v) + " conversions" }),
        kpi({ label: "Volume swappé", k: "swapGax", f: fmtGax, g: "swapGax", spark: (b) => b.cats.trade || 0, color: "#5eead4", sub: fmt(D.kpis.swaps.v) + " swaps" }),
        kpi({ label: "Ventes Marketplace", k: "sales", g: "sales", spark: (b) => b.cats.market || 0, color: "#ff4fd8", sub: fmtGax(D.kpis.salesGax.v) + " · " + fmt(D.kpis.listings.v) + " mises en vente" }),
        kpi({ label: "Airdrops validés", k: "airValidated", g: "airValidated", spark: (b) => b.cats.airdrop || 0, color: "#2ee6a6", sub: fmt(D.kpis.airSubmitted.v) + " soumis · " + fmt(D.kpis.airRejected.v) + " refusés" }),
        kpi({ label: "Transferts P2P", k: "transfers", g: "transfers", spark: (b) => b.cats.transfer || 0, color: "#38bdf8" }),
        kpi({ label: "Durée moy. de session", k: "avgSession", f: fmtDur, g: "avgSession", color: "#818cf8" }),
        kpi({ label: "Taux de rebond", k: "bounceRate", f: fmtPct, g: "bounceRate", invert: true, color: "#fb923c" }),
        kpi({ label: "Erreurs serveur", k: "errRate", f: fmtPct, g: "errRate", invert: true, spark: (b) => b.e5, color: "#ff5d7a", sub: fmt(D.kpis.errors5xx.v) + " erreurs 5xx" }),
        kpi({ label: "Latence p95", k: "p95", f: fmtMs, g: "p95", invert: true, color: "#ffb84a" })),
      card("Activité · " + D.rangeLabel, { right: legend([["Pages vues", "rgba(139,92,246,.75)"], ["Actions", "rgba(255,79,216,.8)"], ["En ligne (pic)", "#22d3ff"], ["Visiteurs", "#3cf2c4"]]) },
        activityChart(D), h("p", { class: "hint" }, "Survole un point pour le détail, clique pour ouvrir la tranche. Comparaisons : " + prevLabel() + ".")),
      grid("g2e",
        card("Actions par catégorie", { right: legend(topCats(D).map((c) => [catLabel(c), catColor(c)])) }, timeChart(D.timeline, { step: D.step, range: D.range, series: catSeries(topCats(D)), height: 220 })),
        card("Types d'événements", {}, barList(D.types.filter((t) => t.type !== "page.view").map((t) => ({ k: t.type, label: catIcon(t.cat) + " " + t.label, n: t.n, cat: t.cat })), { color: (it) => catColor(it.cat), max: 12, onPick: (it) => setF({ type: it.k }) }))),
      grid("g3",
        card("Dernières actions", { right: h("a", { href: "#/realtime", class: "lnk" }, "Temps réel →") }, latest.length ? h("ul", { class: "mini-feed" }, latest.map((ev) => feedItem(ev, false, true))) : empty("Aucune action récente.")),
        card("Pages les plus vues", { right: h("a", { href: "#/audience", class: "lnk" }, "Audience →") }, barList(D.pages.map((p) => ({ k: p.view, label: vname(p.view), n: p.views, p })), { max: 7, onPick: (it) => openPage(it.k), sub: (it) => [["Temps moyen", fmtDur(it.p.avgTimeSec)], ["Taux de sortie", fmtPct(it.p.exitRate)]] })),
        card("Canaux d'acquisition", { g: "channels", right: h("a", { href: "#/acquisition", class: "lnk" }, "Acquisition →") }, donut(D.acquisition.channels, { label: "sessions" }))),
    ];
  };
  S.audience = (D) => [
    kgrid(
      kpi({ label: "Visiteurs uniques", k: "visitors", g: "visitors", spark: (b) => b.visitors, color: "#3cf2c4" }),
      kpi({ label: "Sessions", k: "sessions", g: "sessions", color: "#34d399" }),
      kpi({ label: "Pages vues", k: "pageviews", g: "pageviews", spark: (b) => b.pv, color: "#8b5cf6" }),
      kpi({ label: "Pages / session", k: "pagesPerSession", g: "pagesPerSession", color: "#60a5fa" }),
      kpi({ label: "Durée moy. de session", k: "avgSession", f: fmtDur, g: "avgSession", color: "#818cf8" }),
      kpi({ label: "Taux de rebond", k: "bounceRate", f: fmtPct, g: "bounceRate", invert: true, color: "#fb923c" })),
    card("Visiteurs, vues et présence", {}, activityChart(D, { height: 230 })),
    card("Pages", { right: h("span", { class: "muted sm" }, "Clique une ligne pour le détail de la page") },
      table({
        cols: [
          { k: "view", label: "Page", fmt: (v) => vname(v), sortv: (r) => vname(r.view) },
          { k: "views", label: "Vues", num: true, fmt },
          { k: "sessions", label: "Sessions", num: true, fmt },
          { k: "avgTimeSec", label: "Temps moyen", num: true, fmt: fmtDur, gl: "avgTime" },
          { k: "entries", label: "Entrées", num: true, fmt },
          { k: "exitRate", label: "Taux de sortie", num: true, fmt: fmtPct, gl: "exitRate" },
          { k: "bounceRate", label: "Rebond (entrée)", num: true, fmt: fmtPct, gl: "bounceRate" },
        ], rows: D.pages, pageSize: 12, sort: ["views", -1], onRow: (r) => openPage(r.view),
      })),
    grid("g3",
      card("Appareils", {}, donut(D.tech.devices.map((x) => ({ ...x, label: x.k === "mobile" ? "📱 Mobile" : "🖥 Ordinateur" })), { label: "sessions", onPick: (it) => setF({ device: it.k }) })),
      card("Navigateurs", {}, barList(D.tech.browsers, { color: "#22d3ff" })),
      card("Systèmes", {}, barList(D.tech.os, { color: "#8b5cf6" }))),
    grid("g2",
      card("Pays (estimés)", { g: "geo", right: h("span", { class: "muted sm" }, `base : ${fmt(D.geo.basis.cdn)} CDN · ${fmt(D.geo.basis.langue)} langue`) }, barList(D.geo.countries.map((x) => ({ ...x, label: cname(x.k) })), { color: "#3cf2c4", max: 12 })),
      card("Langues du navigateur", {}, barList(D.geo.langs.map((x) => ({ ...x, label: lname(x.k) })), { color: "#f472b6", max: 12 }))),
    card("Carte de chaleur · jour × heure (Paris)", { g: "heatmap" }, heatmap(D.heatmap)),
  ];
  S.acquisition = (D) => {
    const su = Object.fromEntries(D.acquisition.signupsBySource.map((x) => [x.k, x.n]));
    return [
      kgrid(
        kpi({ label: "Sessions", k: "sessions", g: "sessions", color: "#34d399" }),
        kpi({ label: "Visiteurs uniques", k: "visitors", g: "visitors", spark: (b) => b.visitors, color: "#3cf2c4" }),
        kpi({ label: "Inscriptions", k: "signups", g: "signups", spark: (b) => b.signups, color: "#3cf2c4" }),
        kpi({ label: "Conversion visiteur → inscrit", k: "convRate", f: fmtPct, g: "convRate", color: "#f472b6" })),
      grid("g2",
        card("Canaux", { g: "channels" }, donut(D.acquisition.channels, { label: "sessions" })),
        card("Sources", {}, table({ cols: [{ k: "k", label: "Source" }, { k: "n", label: "Sessions", num: true, fmt }, { k: "su", label: "Sessions connectées", num: true, fmt }], rows: D.acquisition.sources.map((x) => ({ ...x, su: su[x.k] || 0 })), pageSize: 8, sort: ["n", -1] }))),
      grid("g2",
        card("Sites référents", {}, barList(D.acquisition.referrers, { color: "#60a5fa", max: 15 })),
        card("Campagnes UTM", { right: h("span", { class: "muted sm" }, "source / support / campagne") }, table({ cols: [{ k: "k", label: "Campagne" }, { k: "n", label: "Sessions", num: true, fmt }], rows: D.acquisition.campaigns, pageSize: 8, sort: ["n", -1], emptyMsg: "Aucune visite avec paramètres utm_* sur la période." }))),
    ];
  };
  S.funnel = (D) => {
    const st = D.funnel.steps, first = st[0].n || 0;
    const steps = h("div", { class: "funnel" }, st.map((x, i) => {
      const prev = i ? st[i - 1].n : null;
      const w = first ? Math.max(4, (x.n / Math.max(...st.map((y) => y.n), 1)) * 100) : 4;
      const bar = h("div", { class: "fn-bar" }); bar.style.width = w + "%"; bar.style.animationDelay = i * 90 + "ms";
      const row = h("div", { class: "fn-row", tabindex: "0" },
        h("div", { class: "fn-l" }, h("span", { class: "fn-i" }, String(i + 1)), h("b", {}, x.label)),
        h("div", { class: "fn-track" }, bar, h("span", { class: "fn-n" }, fmt(x.n))),
        h("div", { class: "fn-r" }, i ? h("span", { class: "fn-c" }, prev ? fmtPct(Math.round((x.n / prev) * 1000) / 10) : "—", h("small", {}, " de l'étape précédente")) : h("span", { class: "muted" }, "point de départ")),
        x.sub ? h("div", { class: "fn-sub" }, (x.sub.pre != null ? x.sub.pre : "dont ") + fmt(x.sub.n) + " " + x.sub.label) : null);
      hoverTip(row, () => ({ title: x.label, rows: [["Nombre", fmt(x.n)], ...(prev != null ? [["Conversion vs étape précédente", prev ? fmtPct(Math.round((x.n / prev) * 1000) / 10) : "—"]] : []), ...(i >= 2 && st[2].n ? [["Vs comptes créés", fmtPct(Math.round((x.n / st[2].n) * 1000) / 10)]] : [])] }));
      return row;
    }));
    return [
      kgrid(
        kpi({ label: "Visites", v: st[0].n, p: null, g: "sessions", color: "#34d399" }),
        kpi({ label: "Inscriptions", k: "signups", g: "signups", spark: (b) => b.signups, color: "#3cf2c4" }),
        kpi({ label: "Conversion visiteur → inscrit", k: "convRate", f: fmtPct, g: "convRate", color: "#f472b6" }),
        kpi({ label: "Délai médian → 1re action", v: D.funnel.medianTimeToFirstActionSec, p: null, f: fmtDur, color: "#ffc94a" })),
      card("Entonnoir d'inscription · " + D.rangeLabel, { g: "funnel" }, steps, h("p", { class: "hint" }, "Les étapes 1–2 sont mesurées sur les sessions, les étapes 3–5 sur les comptes créés pendant la période (quelle que soit la date de leur 1re action).")),
      card("Inscriptions dans le temps", {}, timeChart(D.timeline, { step: D.step, range: D.range, height: 200, series: [{ label: "Inscriptions", color: "#3cf2c4", type: "bar", get: (b) => b.signups }, { label: "Visiteurs", color: "#22d3ff", type: "line", get: (b) => b.visitors }] })),
    ];
  };
  S.retention = (D) => {
    const cell = (x) => {
      const td = h("td", { class: "num rc" }, x.pct == null ? "—" : fmtPct(x.pct));
      if (x.pct != null) td.style.background = `rgba(60,242,196,${0.08 + (x.pct / 100) * 0.7})`;
      hoverTip(td, () => ({ rows: x.of ? [["Revenus", fmt(x.n)], ["Mesurables", fmt(x.of)]] : ["Pas encore mesurable pour cette cohorte."] }));
      return td;
    };
    const rows = D.retention.slice().reverse();
    return [
      kgrid(
        kpi({ label: "DAU (aujourd'hui)", k: "dau", g: "dau", color: "#22d3ff" }),
        kpi({ label: "WAU (7 j)", k: "wau", g: "wau", color: "#60a5fa" }),
        kpi({ label: "MAU (30 j)", k: "mau", g: "mau", color: "#8b5cf6" }),
        kpi({ label: "Stickiness DAU/MAU", k: "stickiness", f: fmtPct, g: "stickiness", color: "#3cf2c4" })),
      card("Cohortes de rétention (semaine d'inscription)", { g: "retention", right: h("span", { class: "muted sm" }, "indépendant des filtres") },
        rows.some((r) => r.size) ? h("div", { class: "tbl-scroll" }, h("table", { class: "tbl coh" },
          h("thead", {}, h("tr", {}, h("th", {}, "Semaine du"), h("th", { class: "num" }, "Inscrits"), h("th", { class: "num" }, "J+1"), h("th", { class: "num" }, "J+7"), h("th", { class: "num" }, "J+30"))),
          h("tbody", {}, rows.map((r) => h("tr", {}, h("td", {}, new Date(r.week + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" })), h("td", { class: "num" }, fmt(r.size)), cell(r.j1), cell(r.j7), cell(r.j30))))))
          : empty("Aucune inscription sur les 8 dernières semaines.")),
    ];
  };
  S.economy = (D) => {
    const ecats = topCats(D, 6, ["convert", "trade", "transfer", "wallet", "vault", "rewards", "defi", "games"]);
    return [
      kgrid(
        kpi({ label: "Conversions", k: "conversions", spark: (b) => b.cats.convert || 0, color: "#a78bfa", sub: fmtGax(D.kpis.convGax.v) + " convertis" }),
        kpi({ label: "Volume converti", k: "convGax", f: fmtGax, g: "convGax", color: "#a78bfa" }),
        kpi({ label: "Swaps", k: "swaps", spark: (b) => b.cats.trade || 0, color: "#5eead4", sub: fmt(D.kpis.orders.v) + " ordres limites" }),
        kpi({ label: "Volume swappé", k: "swapGax", f: fmtGax, g: "swapGax", color: "#5eead4" }),
        kpi({ label: "Transferts P2P", k: "transfers", g: "transfers", spark: (b) => b.cats.transfer || 0, color: "#38bdf8", sub: fmtGax(D.kpis.transferGax.v) + " (contre-valeur)" }),
        kpi({ label: "Recharges Arena", k: "deposits", color: "#818cf8" }),
        kpi({ label: "Coffres ouverts", k: "vaults", g: "vaults", color: "#ffc94a", sub: fmt(D.kpis.vaultUsers.v) + " joueurs" }),
        kpi({ label: "Elite activés", k: "elite", color: "#ffd166" })),
      card("Flux économiques", { right: legend(ecats.map((c) => [catLabel(c), catColor(c)])) }, timeChart(D.timeline, { step: D.step, range: D.range, height: 230, series: catSeries(ecats) })),
      grid("g2",
        card("Mondes les plus convertis", {}, table({ cols: [{ k: "k", label: "Monde" }, { k: "n", label: "Conversions", num: true, fmt }, { k: "gax", label: "Volume", num: true, fmt: fmtGax }], rows: D.economy.byGame, pageSize: 8, sort: ["n", -1], emptyMsg: "Aucune conversion sur la période." })),
        card("Paires de conversion", {}, barList(D.economy.convPairs, { color: "#a78bfa", max: 12 }))),
      grid("g2",
        card("Paires de swap", {}, table({ cols: [{ k: "k", label: "Paire" }, { k: "n", label: "Swaps", num: true, fmt }, { k: "gax", label: "Volume", num: true, fmt: fmtGax }], rows: D.economy.swapPairs, pageSize: 8, sort: ["n", -1], emptyMsg: "Aucun swap sur la période." })),
        card("Actifs transférés", {}, barList(D.economy.transferSymbols, { color: "#38bdf8" }))),
      h("p", { class: "hint" }, "Volumes en unités de Solde GAX (contre-valeur indicative, sans valeur monétaire)."),
    ];
  };
  S.market = (D) => [
    kgrid(
      kpi({ label: "Mises en vente", k: "listings", g: "listings", spark: (b) => b.cats.market || 0, color: "#ff4fd8" }),
      kpi({ label: "Ventes conclues", k: "sales", g: "sales", color: "#ff4fd8" }),
      kpi({ label: "Volume des ventes", k: "salesGax", f: fmtGax, color: "#f472b6" }),
      kpi({ label: "Annonces retirées", k: "unlisted", color: "#8b8fb8" }),
      kpi({ label: "Taux d'écoulement", v: D.kpis.listings.v ? Math.round((D.kpis.sales.v / D.kpis.listings.v) * 1000) / 10 : null, p: D.kpis.listings.p ? Math.round((D.kpis.sales.p / D.kpis.listings.p) * 1000) / 10 : null, f: fmtPct, color: "#3cf2c4" })),
    card("Activité Marketplace", {}, timeChart(D.timeline, { step: D.step, range: D.range, height: 210, series: [{ label: "Marketplace", color: "#ff4fd8", type: "bar", get: (b) => b.cats.market || 0 }] })),
    card("Objets", {}, table({ cols: [{ k: "k", label: "Objet" }, { k: "listed", label: "Mis en vente", num: true, fmt }, { k: "sold", label: "Vendus", num: true, fmt }, { k: "gax", label: "Volume", num: true, fmt: fmtGax }], rows: D.market.items, pageSize: 10, sort: ["sold", -1], emptyMsg: "Aucune activité Marketplace détaillée sur la période." })),
  ];
  S.airdrops = (D) => {
    const k = D.kpis;
    return [
      kgrid(
        kpi({ label: "Publications soumises", k: "airSubmitted", spark: (b) => b.cats.airdrop || 0, color: "#2ee6a6" }),
        kpi({ label: "Validées", k: "airValidated", g: "airValidated", color: "#3cf2c4" }),
        kpi({ label: "En attente", k: "airPending", color: "#ffc94a" }),
        kpi({ label: "Refusées", k: "airRejected", g: "airRejected", invert: true, color: "#ff5d7a" }),
        kpi({ label: "Expirées", k: "airExpired", invert: true, color: "#8b8fb8" }),
        kpi({ label: "Taux de validation", v: k.airSubmitted.v ? Math.round((k.airValidated.v / k.airSubmitted.v) * 1000) / 10 : null, p: k.airSubmitted.p ? Math.round((k.airValidated.p / k.airSubmitted.p) * 1000) / 10 : null, f: fmtPct, color: "#2ee6a6" })),
      card("Airdrops dans le temps", {}, timeChart(D.timeline, { step: D.step, range: D.range, height: 210, series: [{ label: "Airdrops", color: "#2ee6a6", type: "bar", get: (b) => b.cats.airdrop || 0 }] })),
      card("Par réseau social", {}, table({ cols: [{ k: "k", label: "Réseau" }, { k: "submitted", label: "Soumises", num: true, fmt }, { k: "validated", label: "Validées", num: true, fmt }, { k: "pending", label: "En attente", num: true, fmt }, { k: "rejected", label: "Refusées", num: true, fmt }, { k: "expired", label: "Expirées", num: true, fmt }], rows: D.airdrops.byNetwork, pageSize: 10, sort: ["submitted", -1], emptyMsg: "Aucune publication sur la période." })),
    ];
  };
  S.users = (D) => [
    kgrid(
      kpi({ label: "Acteurs actifs (actions)", k: "activeActors", color: "#22d3ff" }),
      kpi({ label: "DAU", k: "dau", g: "dau", color: "#22d3ff" }),
      kpi({ label: "Connexions", k: "logins", color: "#60a5fa" }),
      kpi({ label: "Échecs de connexion", k: "loginFails", invert: true, color: "#ffb84a" })),
    card("Joueurs et visiteurs", { right: h("span", { class: "muted sm" }, "Pseudos publics, clés pseudonymes · clique pour la fiche") },
      table({
        cols: [
          { k: "name", label: "Pseudo", fmt: (v, r) => h("span", { class: "who " + r.kind }, h("i", { class: "av sm" }, (v || "?").slice(0, 1).toUpperCase()), v) },
          { k: "kind", label: "Type", fmt: (v) => h("span", { class: "tag " + v }, v === "user" ? "Joueur" : "Visiteur") },
          { k: "key", label: "Clé", fmt: (v) => h("code", {}, v) },
          { k: "actions", label: "Actions", num: true, fmt },
          { k: "views", label: "Pages vues", num: true, fmt },
          { k: "first", label: "Première activité", num: true, fmt: (v) => fdate(v) },
          { k: "last", label: "Dernière activité", num: true, fmt: (v) => ago(v) },
        ], rows: D.actors, pageSize: 15, sort: ["actions", -1], onRow: (r) => openUser(r.key),
      })),
  ];
  S.health = (D) => {
    const H = D.health;
    return [
      kgrid(
        kpi({ label: "Requêtes API", k: "requests", spark: (b) => b.rq, color: "#22d3ff" }),
        kpi({ label: "Taux d'erreur 5xx", k: "errRate", f: fmtPct, g: "errRate", invert: true, spark: (b) => b.e5, color: "#ff5d7a" }),
        kpi({ label: "Erreurs 4xx", v: H.err4, p: null, f: fmtPct, color: "#ffb84a", sub: fmt(H.e4) + " réponses 4xx" }),
        kpi({ label: "Latence p50", v: H.p50, p: null, f: fmtMs, g: "p50", color: "#3cf2c4" }),
        kpi({ label: "Latence p95", k: "p95", f: fmtMs, g: "p95", invert: true, color: "#ffc94a" }),
        kpi({ label: "Latence p99", v: H.p99, p: null, f: fmtMs, color: "#fb923c" }),
        kpi({ label: "Disponibilité (uptime)", v: H.uptimeSec, p: null, f: fmtDur, g: "uptime", color: "#34d399", sub: "démarré " + fdate(H.bootAt) }),
        kpi({ label: "Persistance", v: null, p: null, g: "persistence", color: H.lastFlush && !H.lastFlush.ok ? "#ff5d7a" : "#3cf2c4", sub: H.lastFlush ? (H.lastFlush.ok ? "Dernière sauvegarde " + ago(H.lastFlush.at) + " (" + fmtMs(H.lastFlush.ms) + ")" : "Échec : " + (H.lastFlush.error || "inconnu")) : "Aucune sauvegarde distante depuis le démarrage", ref: (el) => { el.textContent = H.persistence === "supabase" ? "Supabase" : "Local"; } })),
      card("Trafic API et erreurs", { right: legend([["Requêtes", "rgba(34,211,255,.6)"], ["Erreurs 5xx", "#ff5d7a"]]) }, timeChart(D.timeline, { step: D.step, range: D.range, height: 210, series: [{ label: "Requêtes", color: "rgba(34,211,255,.6)", type: "bar", get: (b) => b.rq }, { label: "Erreurs 5xx", color: "#ff5d7a", type: "line", get: (b) => b.e5 }] })),
      grid("g2e",
        card("Endpoints (depuis le démarrage)", {}, table({ cols: [{ k: "route", label: "Route", fmt: (v) => h("code", {}, v) }, { k: "n", label: "Appels", num: true, fmt }, { k: "e5", label: "5xx", num: true, fmt }, { k: "e4", label: "4xx", num: true, fmt }, { k: "avgMs", label: "Moy.", num: true, fmt: fmtMs }, { k: "p95", label: "p95", num: true, fmt: fmtMs }], rows: H.endpoints, pageSize: 10, sort: ["e5", -1] })),
        card("Système", {}, kv([
          ["Persistance", H.persistence === "supabase" ? "Supabase (gax_state)" : "Fichiers locaux", "persistence"],
          ["Écriture en attente", H.pendingWrite ? "oui" : "non"],
          ["Dernière sauvegarde", H.lastFlush ? (H.lastFlush.ok ? "✅ " : "❌ ") + fdate(H.lastFlush.at) : "—"],
          ["Démarré le", fdate(H.bootAt), "uptime"],
          ["Redémarrages récents", h("span", {}, (H.boots || []).slice().reverse().slice(0, 5).map((t) => h("span", { class: "pillt" }, dFmt.format(new Date(t)) + " " + hmFmt.format(new Date(t)))))],
          ["Mémoire", fmt(H.memoryMb) + " Mo"], ["Node.js", H.node],
          ["Journal conservé", fmt(H.store.raw) + " / " + fmt(H.store.rawCap) + " événements"],
          ["Sessions conservées", fmt(H.store.sessions) + " / " + fmt(H.store.sessCap) + " (+" + fmt(H.store.openSessions) + " en cours)"],
          ["Joueurs suivis", fmt(H.store.users)], ["Taille de l'analytique", H.store.bytes ? fmt(Math.round(H.store.bytes / 1024)) + " Ko" : "—"],
        ]))),
    ];
  };

  // ---------- Temps réel (section persistante, alimentée par le flux SSE) ----------
  let overviewOnline = null;
  const bigNum = h("div", { class: "big-num" }, "0");
  const usersNum = h("b", {}, "0"), visNum = h("b", {}, "0");
  const splitU = h("span", { class: "split-u" }), splitV = h("span", { class: "split-v" });
  const peakEl = h("span", { class: "muted" });
  const hero = h("section", { class: "card hero" },
    h("div", { class: "hero-glow" }),
    h("div", { class: "lbl" }, h("span", { class: "pulse" }), "En ligne maintenant", gl("online")),
    bigNum, h("div", { class: "split" }, splitU, splitV),
    h("div", { class: "split-legend" }, h("span", {}, h("i", { class: "sw u" }), usersNum, " connectés"), h("span", {}, h("i", { class: "sw v" }), visNum, " visiteurs")),
    h("div", { class: "hint" }, "Vu dans les 60 dernières secondes · ", peakEl));
  const rtChart = h("div", { class: "rt-chart" });
  const viewsBox = h("div", {}), devBox = h("div", {}), peopleBox = h("div", { class: "people" });
  const TILES = [
    ["uniqueVisitors", "Visiteurs uniques", "👥"], ["pageviews", "Pages vues", "👁"], ["signups", "Inscriptions", "🎉"], ["logins", "Connexions", "🔑"],
    ["conversions", "Conversions", "⇄"], ["vaults", "Coffres ouverts", "🎁"], ["trades", "Trading", "📈"], ["transfers", "Transferts", "➤"],
    ["market", "Marketplace", "🛒"], ["airdropsValidated", "Airdrops validés", "🪂"], ["airdropsPending", "En attente", "⏳"], ["airdropsRejected", "Refusés", "✖"],
    ["elite", "Elite", "👑"], ["errors", "Erreurs 5xx", "🛑"],
  ];
  const tileEls = {};
  const dayLbl = h("span", { class: "muted" });
  const tiles = h("div", { class: "tiles" }, TILES.map(([k, l, i]) => { const v = h("b", {}, "0"); tileEls[k] = v; return h("div", { class: "tile" + (k === "errors" ? " err" : "") }, h("span", { class: "ti" }, i), v, h("span", {}, l)); }));
  const chips = h("div", { class: "chips" });
  const feedSearch = h("input", { class: "search", type: "search", placeholder: "Filtrer (pseudo, détail…)", "aria-label": "Filtrer le flux" });
  const pauseBtn = h("button", { type: "button", class: "btn" }, "⏸ Pause");
  const bufBadge = h("span", { class: "buf" });
  const feed = h("ul", { class: "feed", "aria-live": "polite" });
  const realtimeNode = h("div", { class: "rt" },
    h("div", { class: "grid g2" }, hero, h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "60 dernières minutes"), legend([["En ligne", "#22d3ff"], ["Actions / min", "rgba(255,79,216,.8)"], ["Vues / min", "rgba(139,92,246,.75)"]])), rtChart)),
    h("div", { class: "grid g3" },
      h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Par page")), viewsBox),
      h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Par appareil")), devBox),
      h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Qui est en ligne")), peopleBox)),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Aujourd'hui"), dayLbl), tiles),
    h("section", { class: "card" }, h("div", { class: "head" }, h("h2", {}, "Flux d'activité"), h("div", { class: "feed-tools" }, feedSearch, bufBadge, pauseBtn)), chips, feed,
      h("p", { class: "hint" }, "Clique une ligne pour la déplier ; « Fiche » ouvre le détail du joueur ou visiteur.")));

  function renderOnline(o) {
    if (!o) return;
    state.online = o;
    countTo(bigNum, o.total); countTo(usersNum, o.users); countTo(visNum, o.visitors);
    topOnline.textContent = fmt(o.total);
    if (overviewOnline && overviewOnline.isConnected) countTo(overviewOnline, o.total);
    const tot = Math.max(1, o.users + o.visitors);
    splitU.style.width = (o.users / tot) * 100 + "%"; splitV.style.width = (o.visitors / tot) * 100 + "%";
    const merged = new Map();
    for (const x of o.byView) { const n = vname(x.view); merged.set(n, { k: x.view, label: n, n: ((merged.get(n) || {}).n || 0) + x.count }); }
    viewsBox.replaceChildren(barList([...merged.values()].sort((a, b) => b.n - a.n), { max: 8, onPick: (it) => openPage(it.k) }));
    devBox.replaceChildren(donut([{ k: "mobile", label: "📱 Mobile", n: o.byDevice.mobile || 0 }, { k: "desktop", label: "🖥 Ordinateur", n: o.byDevice.desktop || 0 }].filter((x) => x.n), { label: "en ligne" }));
    peopleBox.replaceChildren(...(o.people.length ? o.people.map((p) => {
      const row = h("button", { type: "button", class: "person " + p.kind }, h("span", { class: "av" }, p.kind === "user" ? p.name.slice(0, 1).toUpperCase() : "?"),
        h("div", {}, h("b", {}, p.name), h("span", {}, vname(p.view) + " · " + (p.device === "mobile" ? "📱" : "🖥") + " · depuis " + ago(p.since).replace("il y a ", ""))),
        h("span", { class: "tag " + p.kind }, p.kind === "user" ? "connecté" : "visiteur"));
      if (p.key) row.addEventListener("click", () => openUser(p.key));
      return row;
    }) : [empty("Personne en ligne pour le moment.")]));
  }
  function renderToday(t) {
    if (!t) return;
    state.today = t;
    dayLbl.textContent = dayLong.format(new Date());
    for (const [k] of TILES) { const el = tileEls[k]; const before = Number(el.dataset.v || 0); countTo(el, t[k] || 0); if ((t[k] || 0) > before && before) { el.parentElement.classList.remove("bump"); void el.offsetWidth; el.parentElement.classList.add("bump"); } }
  }
  let peak = 0;
  function renderRtChart() {
    const ser = state.series;
    peak = Math.max(0, ...ser.map((m) => m.online));
    peakEl.textContent = "pic sur 1 h : " + fmt(peak);
    rtChart.replaceChildren(timeChart(ser.map((m) => ({ t: m.t, online: m.online, ev: m.actions, pv: m.views, users: m.users })), {
      step: "min", range: "1h", height: 230,
      series: [{ label: "Vues / min", color: "rgba(139,92,246,.75)", type: "bar", get: (b) => b.pv }, { label: "Actions / min", color: "rgba(255,79,216,.8)", type: "bar", get: (b) => b.ev }, { label: "En ligne", color: "#22d3ff", type: "line", area: true, get: (b) => b.online }, { label: "dont connectés", color: "#3cf2c4", type: "line", dash: true, get: (b) => b.users }],
    }));
  }
  function mergeSeries(pts) {
    for (const p of pts || []) { const i = state.series.findIndex((x) => x.t === p.t); if (i >= 0) state.series[i] = p; else state.series.push(p); }
    state.series.sort((a, b) => a.t - b.t); while (state.series.length > 60) state.series.shift();
    if (state.section === "realtime") renderRtChart();
  }
  function matches(ev) {
    if (state.filter.size && !state.filter.has(ev.cat)) return false;
    if (state.feedQ) { const hay = (ev.actor.name + " " + ev.label + " " + ev.detail + " " + (ev.view || "")).toLowerCase(); if (!hay.includes(state.feedQ)) return false; }
    return true;
  }
  function feedItem(ev, fresh, compact) {
    const li = h("li", { class: "ev" + (fresh ? " fresh" : "") + (compact ? " compact" : ""), tabindex: "0" });
    li.style.setProperty("--c", catColor(ev.cat));
    const head = h("div", { class: "ev-row" },
      h("span", { class: "ev-ic", "aria-hidden": "true" }, ev.icon || catIcon(ev.cat)),
      h("div", { class: "ev-main" },
        h("div", { class: "ev-top" }, h("b", { class: "ev-actor " + ev.actor.kind }, ev.actor.name), h("span", { class: "ev-lbl" }, ev.label), ev.device ? h("span", { class: "ev-dev" }, ev.device === "mobile" ? "📱" : "🖥") : null),
        h("div", { class: "ev-detail" }, ev.detail)),
      h("time", { class: "ev-time", datetime: new Date(ev.ts).toISOString() }, timeFmt.format(new Date(ev.ts))));
    li.append(head);
    const toggle = () => {
      if (compact) return openEvent(ev);
      const open = li.classList.toggle("open");
      if (open && !li.querySelector(".ev-more")) {
        li.append(h("div", { class: "ev-more" }, kv([["Type", h("code", {}, ev.type)], ["Catégorie", catIcon(ev.cat) + " " + catLabel(ev.cat)], ["Heure (Paris)", fdate(ev.ts)], ["Page", ev.view ? vname(ev.view) : null], ["Appareil", ev.device ? (ev.device === "mobile" ? "📱 Mobile" : "🖥 Ordinateur") : null], ["Acteur", ev.actor.name + (ev.actor.key ? " · " + ev.actor.key : "")], ["Détail", ev.detail]]),
          h("div", { class: "ev-act" }, ev.actor.key ? h("button", { type: "button", class: "btn sm", onclick: (e) => { e.stopPropagation(); openUser(ev.actor.key); } }, "Fiche " + (ev.actor.kind === "user" ? "joueur" : "visiteur")) : null,
            h("button", { type: "button", class: "btn sm ghost", onclick: (e) => { e.stopPropagation(); openEvent(ev); } }, "Détail"),
            h("button", { type: "button", class: "btn sm ghost", onclick: (e) => { e.stopPropagation(); state.section = "overview"; setF({ type: ev.type }); location.hash = "#/overview?" + qs(); } }, "Analyser ce type"))));
      }
    };
    li.addEventListener("click", toggle);
    li.addEventListener("keydown", (e) => { if (e.key === "Enter") toggle(); });
    return li;
  }
  function renderChips() {
    const counts = {};
    for (const ev of state.events) counts[ev.cat] = (counts[ev.cat] || 0) + 1;
    const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    const all = h("button", { type: "button", class: "chip" + (state.filter.size ? "" : " on"), onclick: () => { state.filter.clear(); renderChips(); renderFeed(); } }, "Tout ", h("span", {}, fmt(state.events.length)));
    chips.replaceChildren(all, ...cats.map((c) => {
      const b = h("button", { type: "button", class: "chip" + (state.filter.has(c) ? " on" : ""), onclick: () => { if (state.filter.has(c)) state.filter.delete(c); else state.filter.add(c); renderChips(); renderFeed(); } }, catIcon(c) + " " + catLabel(c) + " ", h("span", {}, fmt(counts[c])));
      b.style.setProperty("--c", catColor(c));
      return b;
    }));
  }
  function renderFeed() {
    const list = state.events.filter(matches).slice(-150).reverse();
    feed.replaceChildren(...(list.length ? list.map((ev) => feedItem(ev, false)) : [h("li", { class: "empty" }, "Aucune activité pour ce filtre.")]));
  }
  let chipTimer = 0;
  function addEvent(ev) {
    if (state.events.length && state.events[state.events.length - 1].id >= ev.id) return;
    state.events.push(ev);
    if (state.events.length > 2000) state.events.splice(0, state.events.length - 2000);
    clearTimeout(chipTimer); chipTimer = setTimeout(renderChips, 400);
    if (state.paused) { state.buffer.push(ev); bufBadge.textContent = state.buffer.length + " nouveau" + (state.buffer.length > 1 ? "x" : ""); bufBadge.classList.add("show"); return; }
    if (!matches(ev)) return;
    const em = feed.querySelector(".empty"); if (em) em.remove();
    feed.prepend(feedItem(ev, true));
    while (feed.children.length > 150) feed.lastChild.remove();
    if (ev.cat === "signup" || ev.type === "engagement.post" || ev.cat === "elite") { if (!reduced()) { hero.classList.remove("flash"); void hero.offsetWidth; hero.classList.add("flash"); } }
  }
  pauseBtn.onclick = () => {
    state.paused = !state.paused;
    pauseBtn.textContent = state.paused ? "▶ Reprendre" : "⏸ Pause"; pauseBtn.classList.toggle("on", state.paused);
    if (!state.paused) { state.buffer = []; bufBadge.classList.remove("show"); renderFeed(); }
  };
  feedSearch.addEventListener("input", () => { state.feedQ = feedSearch.value.trim().toLowerCase(); renderFeed(); });
  setInterval(() => { for (const t of feed.querySelectorAll(".ev.fresh")) t.classList.remove("fresh"); }, 4000);

  // ---------- Tiroirs : événement, joueur/visiteur, page ----------
  function openEvent(ev) {
    openDrawer(ev.label, [h("span", { class: "tag" }, catIcon(ev.cat) + " " + catLabel(ev.cat)), " ", fdate(ev.ts)],
      h("div", {}, kv([["Type", h("code", {}, ev.type)], ["Catégorie", catLabel(ev.cat)], ["Heure (Paris)", fdate(ev.ts)], ["Acteur", ev.actor.name], ["Clé pseudonyme", ev.actor.key ? h("code", {}, ev.actor.key) : null], ["Page", ev.view ? vname(ev.view) : null], ["Appareil", ev.device ? (ev.device === "mobile" ? "📱 Mobile" : "🖥 Ordinateur") : null], ["Détail", ev.detail], ["N° de séquence", String(ev.id)]]),
        h("div", { class: "ev-act" }, ev.actor.key ? h("button", { type: "button", class: "btn", onclick: () => openUser(ev.actor.key) }, "Ouvrir la fiche") : null,
          h("button", { type: "button", class: "btn ghost", onclick: () => { closeDrawer(); setF({ type: ev.type }); } }, "Filtrer sur ce type"))));
  }
  async function openUser(key) {
    openDrawer("Chargement…", key, h("p", { class: "empty" }, "Chargement de la fiche…"));
    let d;
    try { const r = await fetch("/api/user?key=" + encodeURIComponent(key), { credentials: "same-origin", cache: "no-store" }); d = await r.json(); if (!r.ok || !d.ok) throw new Error(d.message || "Introuvable"); }
    catch (e) { return openDrawer("Fiche introuvable", key, empty(e.message || "Aucune donnée pour cette clé.")); }
    const today = new Date();
    const days = new Set(d.activeDays ? d.activeDays.last30 : []);
    const strip = h("div", { class: "days" }, Array.from({ length: 30 }, (_, i) => {
      const dt = new Date(today.getTime() - (29 - i) * 86400000); const key2 = new Intl.DateTimeFormat("fr-CA", { timeZone: TZ }).format(dt);
      const c = h("span", { class: "dy" + (days.has(key2) ? " on" : "") });
      hoverTip(c, () => ({ title: dt.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }), rows: [days.has(key2) ? "Actif" : "Inactif"] }));
      return c;
    }));
    const sessList = h("div", { class: "sess" }, d.sessions.length ? d.sessions.map((s1) => {
      const det = h("details", { class: "se" },
        h("summary", {}, h("b", {}, fdate(s1.st).replace(/:\d\d$/, "")), s1.live ? h("span", { class: "tag user" }, "en cours") : null,
          h("span", { class: "muted" }, ` · ${fmtDur(s1.durSec)} · ${fmt(s1.pv)} page${s1.pv > 1 ? "s" : ""} · ${fmt(s1.ev)} action${s1.ev > 1 ? "s" : ""} · ${s1.d === "mobile" ? "📱" : "🖥"} ${s1.br} / ${s1.os} · ${s1.src}${s1.cc ? " · " + cname(s1.cc) : ""}`)),
        h("ol", { class: "path" }, s1.views.map((v) => h("li", {}, h("span", { class: "pv" }, vname(v.v)), h("span", { class: "muted" }, hmFmt.format(new Date(v.at)) + (v.du ? " · " + fmtDur(v.du) : ""))))));
      return det;
    }) : empty("Aucune session enregistrée."));
    const evList = h("ul", { class: "mini-feed" }, d.events.length ? d.events.slice(0, 120).map((e) => {
      const li = h("li", { class: "ev compact" }); li.style.setProperty("--c", catColor(e.cat));
      li.append(h("div", { class: "ev-row" }, h("span", { class: "ev-ic" }, catIcon(e.cat)), h("div", { class: "ev-main" }, h("div", { class: "ev-top" }, h("span", { class: "ev-lbl" }, e.label), e.view ? h("span", { class: "muted sm" }, vname(e.view)) : null, e.gax != null ? h("span", { class: "muted sm" }, fmtGax(e.gax)) : null), h("div", { class: "ev-detail" }, e.detail)), h("time", { class: "ev-time" }, fdate(e.t).replace(/^\S+ /, ""))));
      return li;
    }) : [empty("Aucun événement.")]);
    const sm = d.sessionsSummary;
    openDrawer(d.name, [h("span", { class: "tag " + d.kind }, d.kind === "user" ? "Joueur" : "Visiteur"), " ", h("code", {}, d.key)],
      h("div", {},
        h("div", { class: "mini-kpis" },
          h("div", {}, h("span", {}, "Actions"), h("b", {}, fmt(d.totals.events))),
          h("div", {}, h("span", {}, "Pages vues"), h("b", {}, fmt(d.totals.pageviews))),
          h("div", {}, h("span", {}, "Sessions"), h("b", {}, fmt(sm.n))),
          h("div", {}, h("span", {}, "Durée moy."), h("b", {}, fmtDur(sm.avgSec))),
          h("div", {}, h("span", {}, "Pages / session"), h("b", {}, fmt(sm.pagesPerSession))),
          h("div", {}, h("span", {}, "Rebond"), h("b", {}, fmtPct(sm.bounceRate)))),
        kv([["Première visite", fdate(d.firstSeen)], ["Dernière activité", fdate(d.lastSeen) + " (" + ago(d.lastSeen) + ")"],
          d.kind === "user" ? ["Inscription", fdate(d.signupAt)] : null,
          d.kind === "user" ? ["Vidéo de bienvenue", d.welcome ? fdate(d.welcome.at) + " · " + fmtPct(d.welcome.pct) + " vue" : "non vue"] : null,
          d.kind === "user" ? ["Première action", d.firstActionAt ? fdate(d.firstActionAt) : "aucune"] : null,
          d.activeDays ? ["Jours actifs", fmt(d.activeDays.total) + " au total · " + fmt(d.activeDays.last30.length) + " sur 30 j"] : null,
          ["Volume converti", fmtGax(d.totals.convGax)], ["Volume swappé", fmtGax(d.totals.swapGax)],
          ["Contextes", d.contexts && d.contexts.length ? d.contexts.join(" | ") : null]]),
        d.activeDays ? [h("h3", {}, "Activité sur 30 jours"), strip] : null,
        grid("g2 tight", h("div", {}, h("h3", {}, "Appareils"), barList(d.devices.map((x) => ({ ...x, label: x.k === "mobile" ? "📱 Mobile" : "🖥 Ordinateur" })))), h("div", {}, h("h3", {}, "Actions par catégorie"), barList(d.byCat.map((x) => ({ ...x, label: catIcon(x.k) + " " + catLabel(x.k) })), { color: (it) => catColor(it.k) }))),
        grid("g2 tight", h("div", {}, h("h3", {}, "Navigateurs"), barList(d.browsers)), h("div", {}, h("h3", {}, "Sources"), barList(d.sources))),
        h("h3", {}, "Sessions (parcours)"), sessList,
        h("h3", {}, "Chronologie des actions"), evList));
  }
  async function openPage(view) {
    const D0 = state.data;
    const row = D0 && D0.pages.find((p) => p.view === view);
    openDrawer(vname(view), "Chargement…", h("p", { class: "empty" }, "Chargement…"));
    let D;
    try { const r = await fetch("/api/analytics?" + qs({ view }), { credentials: "same-origin", cache: "no-store" }); D = await r.json(); if (!r.ok || !D.ok) throw new Error(); }
    catch { return openDrawer(vname(view), "", empty("Détail indisponible.")); }
    const p = D.pages.find((x) => x.view === view) || row || {};
    openDrawer(vname(view), [h("code", {}, "#/" + view), " · " + D.rangeLabel],
      h("div", {},
        h("div", { class: "mini-kpis" },
          h("div", {}, h("span", {}, "Vues"), h("b", {}, fmt(p.views))), h("div", {}, h("span", {}, "Sessions"), h("b", {}, fmt(p.sessions))),
          h("div", {}, h("span", {}, "Temps moyen"), h("b", {}, fmtDur(p.avgTimeSec))), h("div", {}, h("span", {}, "Entrées"), h("b", {}, fmt(p.entries))),
          h("div", {}, h("span", {}, "Taux de sortie"), h("b", {}, fmtPct(p.exitRate))), h("div", {}, h("span", {}, "Rebond"), h("b", {}, fmtPct(p.bounceRate)))),
        h("h3", {}, "Vues de la page dans le temps"),
        timeChart(D.timeline, { step: D.step, range: D.range, height: 180, series: [{ label: "Vues", color: "rgba(139,92,246,.8)", type: "bar", get: (b) => b.pv }, { label: "Actions sur la page", color: "#ff4fd8", type: "line", get: (b) => b.ev }] }),
        grid("g2 tight", h("div", {}, h("h3", {}, "Appareils"), donut(D.tech.devices.map((x) => ({ ...x, label: x.k === "mobile" ? "📱 Mobile" : "🖥 Ordinateur" })), { label: "sessions" })), h("div", {}, h("h3", {}, "Sources"), barList(D.acquisition.sources, { max: 8 }))),
        h("h3", {}, "Pages vues dans les mêmes sessions"), barList(D.pages.filter((x) => x.view !== view).map((x) => ({ k: x.view, label: vname(x.view), n: x.views })), { max: 8, color: "#60a5fa" }),
        h("div", { class: "ev-act" }, h("button", { type: "button", class: "btn", onclick: () => { closeDrawer(); setF({ view }); } }, "Filtrer tout le tableau sur cette page"))));
  }

  // ---------- Rendu et navigation ----------
  const TITLES = Object.fromEntries(SECTIONS.map(([k, l, i]) => [k, [l, i]]));
  const SUBS = {
    overview: "Synthèse de l'activité, de l'audience et de l'économie sur la période choisie.", realtime: "Présence et actions en direct, sans délai.",
    audience: "Qui visite GAX, combien de temps, sur quelles pages et avec quels appareils.", acquisition: "D'où viennent les visiteurs.",
    funnel: "Du premier passage à la première action dans GAX Arena.", retention: "Les joueurs reviennent-ils ?", economy: "Conversions, swaps, transferts et coffres.",
    market: "Activité de la Marketplace entre joueurs.", airdrops: "Publications sociales soumises et vérifiées.", users: "Tous les joueurs et visiteurs actifs, avec leur fiche détaillée.",
    health: "Disponibilité, latence, erreurs et sauvegarde des données.",
  };
  function render() {
    for (const [k, a] of Object.entries(navLinks)) { a.classList.toggle("on", k === state.section); if (k === state.section) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    const [title, icon] = TITLES[state.section];
    const D = state.data;
    pageHead.replaceChildren(...[h("div", {}, h("h1", {}, h("span", { class: "ph-i" }, icon), title), h("p", { class: "muted" }, SUBS[state.section])),
      state.section !== "realtime" && D ? h("div", { class: "ph-r" }, h("span", { class: "pill" }, D.rangeLabel), h("span", { class: "muted sm" }, "comparé aux " + prevLabel())) : null].filter(Boolean));
    toolbar.classList.toggle("hide", state.section === "realtime");
    tip.hide();
    if (state.section === "realtime") { main.replaceChildren(realtimeNode); renderRtChart(); return; }
    if (state.error && !D) return main.replaceChildren(h("section", { class: "card" }, empty("⚠ " + state.error + " — nouvel essai automatique.")));
    if (!D) return main.replaceChildren(h("div", { class: "skeleton" }, Array.from({ length: 8 }, () => h("div", { class: "sk" }))));
    overviewOnline = null;
    let nodes;
    try { nodes = S[state.section](D); } catch (e) { console.error(e); nodes = [h("section", { class: "card" }, empty("Erreur d'affichage de la section."))]; }
    if (state.error) nodes.unshift(h("p", { class: "warn" }, "⚠ Dernière actualisation impossible : " + state.error));
    main.replaceChildren(...nodes);
  }
  addEventListener("hashchange", () => { const before = JSON.stringify(state.f); readHash(); document.body.classList.remove("nav-open"); if (JSON.stringify(state.f) !== before) load(); else { syncToolbar(); render(); } });
  let rz = 0;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { for (const c of document.querySelectorAll(".tchart")) if (c._redraw) c._redraw(); }, 200); });

  // ---------- Flux SSE (via le serveur Live, même origine) ----------
  let es = null, lastMsg = 0, fails = 0;
  function setConn(kind, text) { dot.className = "conn-dot " + kind; connTxt.textContent = text; state.connected = kind === "on"; }
  function applySnapshot(snap) {
    state.cats = snap.cats || state.cats;
    state.events = (snap.events || []).slice();
    state.series = snap.series || [];
    renderOnline(snap.online); renderToday(snap.today); renderChips(); renderFeed();
    if (state.section === "realtime") renderRtChart();
    if (!state.data) return;
    if (state.section === "overview") render();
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
  setInterval(() => { if (lastMsg && Date.now() - lastMsg > 40_000) { lastMsg = Date.now(); fails++; connect(); } }, 10_000);

  readHash();
  syncToolbar();
  render();
  connect();
  load();
})();
