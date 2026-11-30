// GAX — Espace « Jeux » : tous les jeux pris en charge (mondes GAX Arena + plateformes liables),
// soldes de monnaies de jeu et convertisseur intégré (monnaie de jeu ⇄ GAX / actifs du wallet).
// Tout reste un solde interne GAX Arena, sans valeur monétaire.
"use strict";

// ---------- Illustrations SVG (aucune image externe) ----------
function gxArt(w) {
  const t = w.theme || { c1: "#8b5cf6", c2: "#22d3ff", art: "realm" };
  const id = "gx" + w.id.replace(/[^a-z0-9]/gi, "");
  const defs = `<defs><linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.c1}" stop-opacity=".55"/><stop offset="1" stop-color="${t.c2}" stop-opacity=".25"/></linearGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.c2}"/><stop offset="1" stop-color="${t.c1}"/></linearGradient>
    <radialGradient id="${id}g" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${t.c2}" stop-opacity=".9"/><stop offset="1" stop-color="${t.c2}" stop-opacity="0"/></radialGradient></defs>`;
  const bg = `<rect width="320" height="150" fill="#070816"/><rect width="320" height="150" fill="url(#${id}b)"/>
    <g class="gx-grid" stroke="${t.c2}" stroke-opacity=".18">${Array.from({ length: 9 }, (_, i) => `<line x1="${i * 40}" y1="150" x2="${160 + (i - 4) * 90}" y2="96"/>`).join("")}<line x1="0" y1="118" x2="320" y2="118"/><line x1="0" y1="134" x2="320" y2="134"/></g>`;
  const S = `url(#${id}s)`;
  const motifs = {
    realm: `<circle class="gx-glow" cx="236" cy="52" r="46" fill="url(#${id}g)"/><path d="M40 112 L76 58 L96 84 L128 34 L168 104 Z" fill="${S}" opacity=".85"/><path d="M128 34 l6 18 -6 -4 -6 4z" fill="#fff" opacity=".7"/>
      <g class="gx-sword"><path d="M236 24 L242 30 L212 92 L206 86 Z" fill="#fff" opacity=".9"/><path d="M200 88 l14 10 -4 4 -14 -10z" fill="${t.c1}"/></g>`,
    tactics: `<g class="gx-hex" fill="none" stroke="${S}" stroke-width="2.5">${[[70, 60], [110, 60], [90, 94], [130, 94], [50, 94], [150, 60]].map(([x, y], i) => `<path style="animation-delay:${i * .3}s" d="M${x} ${y - 18} l16 9 v18 l-16 9 l-16 -9 v-18z"/>`).join("")}</g>
      <circle class="gx-glow" cx="240" cy="70" r="40" fill="url(#${id}g)"/><path d="M226 92 v-34 l14 -8 14 8 v34" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>`,
    race: `<g class="gx-speed" stroke="${t.c2}" stroke-width="3" stroke-linecap="round">${[40, 60, 80, 100].map((y, i) => `<line style="animation-delay:${i * .15}s" x1="20" y1="${y}" x2="${120 - i * 14}" y2="${y}"/>`).join("")}</g>
      <path class="gx-car" d="M150 98 q10 -26 40 -28 h40 q22 2 40 22 l12 4 v12 h-142z" fill="${S}"/><circle cx="182" cy="110" r="11" fill="#0b0c1c" stroke="#fff" stroke-width="3"/><circle cx="252" cy="110" r="11" fill="#0b0c1c" stroke="#fff" stroke-width="3"/>`,
    forge: `<circle class="gx-glow" cx="160" cy="70" r="56" fill="url(#${id}g)"/><path d="M160 22 q34 40 10 70 q-6 -18 -18 -22 q8 24 -8 40 q-30 -34 16 -88z" fill="${S}" class="gx-flame"/>
      ${[0, 1, 2, 3, 4].map((i) => `<circle class="gx-ember" style="animation-delay:${i * .5}s" cx="${120 + i * 20}" cy="120" r="2.5" fill="${t.c2}"/>`).join("")}`,
    arena: `<circle cx="160" cy="76" r="48" fill="none" stroke="${S}" stroke-width="3" class="gx-ring"/><circle cx="160" cy="76" r="30" fill="none" stroke="${t.c2}" stroke-opacity=".6" stroke-dasharray="6 6" class="gx-ring2"/>
      <path d="M160 46 l22 10 v20 q0 22 -22 32 q-22 -10 -22 -32 v-20z" fill="${S}" opacity=".9"/><path d="M150 76 l8 8 16 -18" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/>`,
    orbit: `<circle cx="160" cy="76" r="26" fill="${S}"/><ellipse cx="160" cy="76" rx="70" ry="20" fill="none" stroke="${t.c2}" stroke-opacity=".7" stroke-width="2" transform="rotate(-14 160 76)"/>
      <g class="gx-orbit"><circle cx="230" cy="62" r="6" fill="#fff"/></g>${[[40, 30], [280, 40], [60, 120], [260, 120], [110, 20]].map(([x, y], i) => `<circle class="gx-star" style="animation-delay:${i * .4}s" cx="${x}" cy="${y}" r="1.6" fill="#fff"/>`).join("")}`,
  };
  return `<svg class="gx-art-svg" viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs}${bg}${motifs[t.art] || motifs.realm}</svg>`;
}
const PLATFORM_ART = {
  steam: { glyph: "♨", c1: "#1b2838", c2: "#66c0f4" },
  epic: { glyph: "◆", c1: "#1a1a1a", c2: "#f5f5f5" },
  rockstar: { glyph: "★", c1: "#3a2a00", c2: "#fcaf17" },
  wizard: { glyph: "✧", c1: "#2a1452", c2: "#c084fc" },
};

const fmtG = (n, d) => (Number(n) || 0).toLocaleString("fr-FR", { maximumFractionDigits: d == null ? ((Math.abs(n) >= 100) ? 0 : (Math.abs(n) >= 1 ? 2 : 6)) : d });

async function viewJeux() {
  const wrap = h("div", { class: "gx-space" });
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:180px" }), h("div", { class: "grid cols-3", style: "margin-top:16px" }, ...[0, 1, 2].map(() => h("div", { class: "skeleton", style: "height:300px" }))));
  let cat;
  try { cat = await api("/games/catalog"); }
  catch (e) {
    wrap.replaceChildren(h("div", { class: "card empty" }, h("span", { class: "ei" }, "🎮"), h("p", {}, "Impossible de charger les jeux : " + e.message), h("button", { class: "btn primary sm", onclick: viewJeux }, "Réessayer")));
    return;
  }
  wrap.replaceChildren();

  // ---------- Héro ----------
  const linked = cat.platforms.filter((p) => p.connected).length;
  const hero = h("div", { class: "gx-hero" },
    h("div", { class: "gx-hero-fx", "aria-hidden": "true" }, ...["✦", "⬢", "⚡", "🜂", "⛨", "◆"].map((g, i) => h("span", { class: "gx-orb o" + i }, g))),
    h("div", { class: "gx-hero-copy" },
      h("span", { class: "badge virtual" }, "🎮 ESPACE JEUX"),
      h("h2", {}, "Tous tes jeux. ", h("span", { class: "grad-text" }, "Une seule monnaie : le GAX.")),
      h("p", { class: "muted" }, "Retrouve chaque monde GAX Arena et tes plateformes liées, suis tes monnaies de jeu et convertis-les en GAX en un geste — taux et frais affichés avant de valider.")),
    h("div", { class: "gx-hero-stats" },
      h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Mondes rejoints"), h("span", { class: "v" }, cat.totals.joined + " / " + cat.totals.worlds)),
      h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Convertible"), h("span", { class: "v gold" }, "≈ " + fmtG(cat.totals.valueGax, 2) + " GAX")),
      h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Plateformes liées"), h("span", { class: "v" }, linked + " / " + cat.platforms.length))));
  wrap.append(hero);

  // ---------- Recherche & filtres ----------
  const q = h("input", { class: "input gx-search", type: "search", placeholder: "Rechercher un jeu, une monnaie (ex. AXR, Nitro)…", "aria-label": "Rechercher un jeu" });
  const FILTERS = [["all", "Tous"], ["joined", "Rejoints"], ["discover", "À découvrir"], ["balance", "Avec solde"], ["platforms", "Plateformes"]];
  let filter = "all";
  const chips = h("div", { class: "gx-chips", role: "tablist" }, ...FILTERS.map(([k, l]) => h("button", { class: "gx-chip" + (k === filter ? " on" : ""), type: "button", role: "tab", "data-f": k, onclick: (e) => { filter = k; chips.querySelectorAll(".gx-chip").forEach((c) => c.classList.toggle("on", c.dataset.f === k)); apply(); } }, l)));
  wrap.append(h("div", { class: "gx-toolbar card" }, h("span", { class: "gx-search-ico" }, "⌕"), q, chips));

  // ---------- Mondes ----------
  const worldsHead = h("div", { class: "section-head gx-sec" }, h("h3", {}, "Mondes GAX Arena"), h("span", { class: "hint" }, "Monnaie de jeu convertible en GAX · 0,5 % de frais"));
  const grid = h("div", { class: "gx-grid" });
  const cards = cat.worlds.map((w) => worldCard(w, cat));
  grid.append(...cards.map((c) => c.el));
  const empty = h("div", { class: "card empty gx-empty", hidden: "" }, h("span", { class: "ei" }, "🔍"), h("p", { style: "margin:0" }, "Aucun jeu ne correspond à ta recherche."));
  wrap.append(worldsHead, grid, empty);

  // ---------- Plateformes liables ----------
  const platHead = h("div", { class: "section-head gx-sec" }, h("h3", {}, "Plateformes liables"), h("a", { href: "#/integrations", class: "hint" }, "Gérer mes liaisons →"));
  const platGrid = h("div", { class: "gx-grid gx-plat-grid" }, ...cat.platforms.map((p) => platformCard(p)));
  const platNote = h("p", { class: "hint gx-plat-note" }, "Steam et Epic Games se lient avec tes propres identifiants d'API (lecture seule de ta bibliothèque) ; Rockstar et Wizard101 en liaison manuelle. Ces jeux n'exposent pas de monnaie lisible par GAX : ils ne sont pas convertibles.");
  wrap.append(platHead, platGrid, platNote);
  wrap.append(h("p", { class: "hint", style: "margin-top:14px;text-align:center" }, "Monnaies de jeu, GAX et objets : soldes internes GAX Arena sans valeur monétaire, convertibles uniquement à l'intérieur de GAX. ", h("a", { href: "#/gamehub" }, "Game Hub détaillé →")));

  function apply() {
    const s = q.value.trim().toLowerCase();
    let shown = 0;
    for (const c of cards) {
      const w = c.w;
      const txt = [w.name, w.genre, w.currency.code, w.currency.name, w.theme && w.theme.tagline].join(" ").toLowerCase();
      let ok = !s || txt.includes(s);
      if (filter === "joined") ok = ok && w.joined;
      if (filter === "discover") ok = ok && !w.joined;
      if (filter === "balance") ok = ok && w.balance > 0;
      if (filter === "platforms") ok = false;
      c.el.hidden = !ok; if (ok) shown++;
    }
    let pShown = 0;
    [...platGrid.children].forEach((el, i) => {
      const p = cat.platforms[i];
      const ok = (filter === "all" || filter === "platforms") && (!s || (p.name + " " + p.games.map((g) => g.name).join(" ")).toLowerCase().includes(s));
      el.hidden = !ok; if (ok) pShown++;
    });
    worldsHead.hidden = grid.hidden = filter === "platforms";
    platHead.hidden = platGrid.hidden = platNote.hidden = pShown === 0;
    empty.hidden = shown + pShown > 0;
  }
  q.addEventListener("input", apply);
}

function worldCard(w, cat) {
  const t = w.theme || {};
  const balEl = h("span", { class: "gx-bal-v", "data-mx-count": "1" }, fmtG(w.balance));
  const el = h("article", { class: "gx-card" + (w.joined ? " joined" : ""), "data-world": w.id, tabindex: "-1" });
  el.style.setProperty("--c1", t.c1 || "#8b5cf6");
  el.style.setProperty("--c2", t.c2 || "#22d3ff");
  const art = h("div", { class: "gx-art", html: gxArt(w) },
    h("span", { class: "gx-status " + (w.joined ? "on" : "") }, w.joined ? "● REJOINT" : "○ À REJOINDRE"),
    w.featured ? h("span", { class: "gx-feat" }, "★ POPULAIRE") : null,
    h("span", { class: "gx-coin", title: w.currency.name }, w.currency.icon));
  const actions = h("div", { class: "gx-actions" });
  const btnConv = h("button", { class: "btn primary sm gx-conv", type: "button", onclick: () => openConverter(w, cat) }, "⇄ Convertir");
  if (w.joined) {
    const btnExp = h("button", { class: "btn ghost sm", type: "button" }, "🧭 Expédition");
    btnExp.onclick = async () => {
      btnExp.disabled = true; btnExp.innerHTML = '<span class="spin"></span> En route…';
      try {
        const r = await api("/games/" + w.id + "/sync", { method: "POST" });
        const rw = (r.rewards || [])[0];
        toast("Expédition réussie", (rw ? "+" + fmtG(rw.amount) + " " + w.currency.code + " · " : "") + (r.assets || []).length + " objets récoltés.");
        if (GAX.sparks) GAX.sparks(el, { count: 18, radius: 60 });
        setTimeout(viewJeux, 900);
      } catch (e) { toast("Expédition", e.message, "err"); btnExp.disabled = false; btnExp.textContent = "🧭 Expédition"; }
    };
    actions.append(btnConv, btnExp);
  } else {
    const btnJoin = h("button", { class: "btn primary sm", type: "button" }, "＋ Rejoindre");
    btnJoin.onclick = async () => {
      btnJoin.disabled = true;
      try {
        await api("/games/" + w.id + "/connect", { method: "POST", body: { method: "arena" } });
        toast("Bienvenue dans " + w.name, "Lance une expédition pour gagner tes premiers " + w.currency.name + ".");
        if (GAX.successBurst) GAX.successBurst(el);
        setTimeout(viewJeux, 700);
      } catch (e) { toast("Rejoindre", e.message, "err"); btnJoin.disabled = false; }
    };
    actions.append(btnJoin);
    if (w.balance > 0) actions.append(h("button", { class: "btn ghost sm gx-conv", type: "button", onclick: () => openConverter(w, cat) }, "⇄ Convertir"));
  }
  el.append(art,
    h("div", { class: "gx-body" },
      h("div", { class: "gx-title" }, h("h4", {}, w.name), h("span", { class: "gx-genre" }, w.genre)),
      h("p", { class: "gx-tag" }, (t.tagline ? t.tagline + " · " : "") + w.description),
      h("div", { class: "gx-cur" },
        h("span", { class: "gx-cur-chip" }, w.currency.icon + " " + w.currency.code), h("span", {}, w.currency.name),
        h("span", { class: "gx-rate" }, "1 " + w.currency.code + " = " + fmtG(w.currency.gaxRate, 4) + " GAX")),
      h("div", { class: "gx-bal" },
        h("div", {}, h("span", { class: "gx-lbl" }, "Ton solde"), h("div", { class: "gx-bal-row" }, balEl, h("span", { class: "gx-bal-code" }, w.currency.code))),
        h("div", { class: "gx-bal-gax" }, h("span", { class: "gx-lbl" }, "≈ en GAX"), h("b", {}, fmtG(w.valueGax, 2)))),
      actions));
  return { el, w };
}

function platformCard(p) {
  const a = PLATFORM_ART[p.id] || { glyph: "◎", c1: "#20223a", c2: "#8b5cf6" };
  const el = h("article", { class: "gx-platform" + (p.connected ? " joined" : "") });
  el.style.setProperty("--c1", a.c1); el.style.setProperty("--c2", a.c2);
  el.append(
    h("div", { class: "gx-plat-logo", "aria-hidden": "true" }, a.glyph),
    h("div", { class: "gx-plat-body" },
      h("div", { class: "gx-title" }, h("h4", {}, p.name), h("span", { class: "gx-status " + (p.connected ? "on" : "") }, p.connected ? "● LIÉ" : "○ NON LIÉ")),
      h("p", { class: "gx-tag" }, p.connected
        ? (p.label ? "Compte : " + p.label + " · " : "") + (p.gameCount ? p.gameCount + " jeux lus" : "liaison active")
        : p.level === "manual" ? "Liaison manuelle (pseudo), aucune API publique." : "Lie ton compte avec tes propres identifiants (lecture seule)."),
      p.games.length ? h("div", { class: "gx-plat-games" }, ...p.games.slice(0, 6).map((g) => h("span", { class: "gx-cur-chip" }, g.name))) : null,
      h("div", { class: "gx-actions" },
        h("a", { href: "#/integrations", class: "btn sm " + (p.connected ? "ghost" : "primary") }, p.connected ? "Gérer" : "Lier mon compte"),
        h("span", { class: "hint" }, "Non convertible"))));
  return el;
}

// ---------- Convertisseur ----------
function openConverter(w, cat) {
  const code = w.currency.code;
  let dir = w.balance > 0 || !w.joined ? "toGax" : "fromGax"; // toGax : monnaie du monde -> actif ; fromGax : actif -> monnaie du monde
  const targets = cat.targets;
  const sel = h("select", { class: "input gxc-target", "aria-label": "Actif du wallet" }, ...targets.map((t) => h("option", { value: t.symbol }, t.symbol + " — " + t.name)));
  sel.value = "GAX";
  const amount = h("input", { class: "input gxc-amount", type: "number", min: "0", step: "any", inputmode: "decimal", placeholder: "0", "aria-label": "Montant à convertir" });
  const fromLbl = h("span", { class: "gxc-sym" }), toLbl = h("span", { class: "gxc-sym" });
  const availEl = h("span", { class: "hint" });
  const outEl = h("div", { class: "gxc-out" }, "0");
  const details = h("div", { class: "gxc-details" });
  const warn = h("div", { class: "gxc-warn", role: "alert" });
  const confirm = h("button", { class: "btn primary full gxc-confirm", type: "button", disabled: "" }, "Convertir");
  const flip = h("button", { class: "gxc-flip", type: "button", "aria-label": "Inverser le sens de conversion", title: "Inverser" }, "⇅");
  const pctBtns = h("div", { class: "gxc-pcts" }, ...[25, 50, 100].map((p) => h("button", { class: "gx-chip", type: "button", onclick: () => { const av = avail(); if (av > 0) { amount.value = String(+(av * p / 100).toFixed(6)); refresh(); } } }, p === 100 ? "MAX" : p + " %")));
  const fromSym = () => (dir === "toGax" ? code : sel.value);
  const toSym = () => (dir === "toGax" ? sel.value : code);
  const avail = () => dir === "toGax" ? w.balance : ((targets.find((t) => t.symbol === sel.value) || {}).balance || 0);
  const box = h("div", { class: "modal gxc", role: "dialog", "aria-modal": "true", "aria-label": "Convertir " + w.currency.name });
  box.style.setProperty("--c1", (w.theme || {}).c1 || "#8b5cf6"); box.style.setProperty("--c2", (w.theme || {}).c2 || "#22d3ff");
  const close = () => { m.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const m = h("div", { class: "modal-wrap gxc-wrap", onclick: (e) => { if (e.target === m) close(); } }, box);
  const fromRow = h("div", { class: "gxc-row" }, h("div", { class: "gxc-row-head" }, h("span", { class: "gx-lbl" }, "Tu donnes"), availEl), h("div", { class: "gxc-field" }, amount, fromLbl), pctBtns);
  const toRow = h("div", { class: "gxc-row to" }, h("div", { class: "gxc-row-head" }, h("span", { class: "gx-lbl" }, "Tu reçois (estimation)")), h("div", { class: "gxc-field" }, outEl, toLbl));
  const form = h("div", { class: "gxc-form" },
    h("div", { class: "gxc-head" }, h("span", { class: "gxc-coin mx-float" }, w.currency.icon), h("div", {}, h("h3", {}, "Convertir — " + w.name), h("span", { class: "hint" }, w.currency.name + " (" + code + ") ⇄ actifs de ton wallet")),
      h("button", { class: "gxc-x", type: "button", "aria-label": "Fermer", onclick: close }, "×")),
    h("div", { class: "field" }, h("label", {}, "Actif du wallet"), sel),
    fromRow, flip, toRow, details, warn, confirm,
    h("p", { class: "hint", style: "margin:10px 0 0;text-align:center" }, "Solde interne GAX Arena, sans valeur monétaire · frais 0,5 % · aucune exécution sur un marché réel."));
  box.append(form);
  document.body.append(m);
  document.addEventListener("keydown", onKey);
  setTimeout(() => amount.focus(), 50);

  let seq = 0, timer = 0, lastQuote = null;
  function labels() {
    const f = fromSym(), t = toSym();
    fromLbl.textContent = f; toLbl.textContent = t;
    availEl.textContent = "Disponible : " + fmtG(avail()) + " " + f;
    confirm.textContent = "Convertir " + f + " → " + t;
  }
  function setWarn(msg) { warn.textContent = msg || ""; warn.classList.toggle("show", !!msg); }
  function refresh() {
    labels();
    clearTimeout(timer);
    const n = Number(amount.value);
    lastQuote = null; confirm.disabled = true;
    if (!(n > 0)) { outEl.textContent = "0"; details.replaceChildren(); setWarn(""); return; }
    if (dir === "fromGax" && !w.joined) { setWarn("Rejoins d'abord " + w.name + " pour recevoir des " + w.currency.name + "."); return; }
    outEl.classList.add("loading");
    timer = setTimeout(async () => {
      const my = ++seq;
      try {
        const r = await api("/games/" + w.id + "/convert/quote", { method: "POST", body: { from: fromSym(), to: toSym(), amount: n } });
        if (my !== seq) return;
        const qt = r.quote; lastQuote = qt;
        outEl.classList.remove("loading");
        GAX.countUp(outEl, qt.out, { format: (v) => fmtG(v), duration: 500, from: Number(String(outEl.textContent).replace(/[\s\u202f\u00a0]/g, "").replace(",", ".")) || 0 });
        details.replaceChildren(
          h("div", {}, h("span", {}, "Taux"), h("b", {}, "1 " + qt.from + " = " + fmtG(qt.rate, qt.rate < 1 ? 6 : 4) + " " + qt.to)),
          h("div", {}, h("span", {}, "Frais (0,5 %)"), h("b", {}, fmtG(qt.feeIn) + " " + qt.from)),
          h("div", {}, h("span", {}, "Contre-valeur"), h("b", {}, "≈ " + fmtG(qt.valueGax, 4) + " GAX")));
        if (!r.sufficient) setWarn("Solde " + qt.from + " insuffisant : " + fmtG(r.available) + " disponible.");
        else { setWarn(""); confirm.disabled = false; }
      } catch (e) {
        if (my !== seq) return;
        outEl.classList.remove("loading"); outEl.textContent = "—"; details.replaceChildren(); setWarn(e.message);
      }
    }, 260);
  }
  amount.addEventListener("input", refresh);
  sel.addEventListener("change", refresh);
  flip.onclick = () => { dir = dir === "toGax" ? "fromGax" : "toGax"; flip.classList.remove("spin-once"); void flip.offsetWidth; flip.classList.add("spin-once"); amount.value = ""; refresh(); };
  confirm.onclick = async () => {
    if (!lastQuote) return;
    confirm.disabled = true; confirm.innerHTML = '<span class="spin"></span> Conversion…';
    try {
      const r = await api("/games/" + w.id + "/convert", { method: "POST", body: { from: lastQuote.from, to: lastQuote.to, amount: lastQuote.amount } });
      showSuccess(r);
    } catch (e) { setWarn(e.message); confirm.disabled = false; labels(); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); }
  };
  function showSuccess(r) {
    const qt = r.quote;
    const fromIco = qt.from === code ? w.currency.icon : (targets.find((t) => t.symbol === qt.from) || {}).icon || "G";
    const toIco = qt.to === code ? w.currency.icon : (targets.find((t) => t.symbol === qt.to) || {}).icon || "G";
    const check = '<svg viewBox="0 0 52 52" class="gxc-check" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27 l7 7 15 -16"/></svg>';
    const got = h("b", { class: "gxc-got" }, "0");
    const done = h("div", { class: "gxc-done" },
      h("div", { class: "gxc-flow", "aria-hidden": "true" },
        h("span", { class: "gxc-node from" }, fromIco),
        h("span", { class: "gxc-track" }, ...[0, 1, 2, 3, 4].map((i) => h("i", { style: "animation-delay:" + (i * 0.12) + "s" }, fromIco))),
        h("span", { class: "gxc-node to" }, toIco)),
      h("div", { html: check }),
      h("h3", {}, "Conversion réussie !"),
      h("p", { class: "muted" }, fmtG(qt.amount) + " " + qt.from + " → ", got, " " + qt.to),
      h("div", { class: "gxc-details" },
        h("div", {}, h("span", {}, "Nouveau solde " + qt.from), h("b", {}, fmtG(r.balances[qt.from]))),
        h("div", {}, h("span", {}, "Nouveau solde " + qt.to), h("b", {}, fmtG(r.balances[qt.to])))),
      h("button", { class: "btn primary full", type: "button", onclick: () => { close(); viewJeux(); } }, "Terminé"));
    form.replaceWith(done);
    GAX.countUp(got, qt.out, { format: (v) => fmtG(v), duration: 1200 });
    if (GAX.successBurst) setTimeout(() => GAX.successBurst(done.querySelector(".gxc-node.to")), 650);
  }
  labels();
}
