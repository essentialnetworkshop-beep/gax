// ============================================================
// Marché mondial — hub d'analyse ultra-détaillé (Phase 9)
//  • Héro global (données réelles + 3D)
//  • Macro & géopolitique : régime objectif + événements + overlays secteurs
//  • Suggestions (4 buckets, raisons chiffrées) — objectif, jamais subjectif
//  • Méthode transparente (pondérations + sources + disclaimer)
//  • Table 250 actifs (score, 30 j, gap ATH, vol/mcap) + filtres/tri
//  • Fiche détaillée au clic : bougies 4 h + décomposition du score + géopolitique
// ============================================================
const AN_VERDICT_TONE = { "BON PROFIL": "ok", "À SUIVRE": "warn", "MI-FIGURE": "", "PROFIL FAIBLE": "danger", "MIEUX L'ÉVITER": "danger" };
const AN_BUCKET_LABEL = { opportunities: "🎯 Bons rebonds possibles", momentum: "⚡ En bonne forme", watch: "👁️ À surveiller", avoid: "⛔ À éviter pour l'instant" };

function anScoreBadge(score, verdict) {
  const tone = AN_VERDICT_TONE[verdict] || "";
  return h("span", { class: "score-badge " + tone, title: verdict }, h("b", {}, String(score)), h("span", {}, verdict));
}

function anPillarBar(label, part, w) {
  const friendly = { momentum: "Élan du prix", quality: "Solidité", liquidity: "Facilité à vendre", stability: "Calme du prix", opportunity: "Potentiel de rebond" }[label.toLowerCase()] || label;
  return h("div", { class: "an-pillar" },
    h("div", { class: "row", style: "gap:8px;align-items:center" },
      h("span", { class: "an-pillar-l", style: "width:150px" }, friendly + " (" + w + " pts max)"),
      h("div", { class: "mine-bar", style: "flex:1;height:6px" }, h("div", { class: "fill", style: "width:" + Math.round(part.raw * 100) + "%" })),
      h("span", { class: "hint mono", style: "width:52px;text-align:right" }, part.pts + " / " + w)),
  );
}

async function viewCrypto() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:240px" }));

  let an, global, status;
  try {
    [an, global, status] = await Promise.all([
      api("/analysis"),
      api("/trade/global"),
      api("/trade/status"),
    ]);
  } catch (e) {
    wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message)));
    return;
  }
  wrap.children[0].remove();
  wrap.classList.add("view-enter");

  const src = an.source || "sim";
  const modeBadge = src === "sim" ? h("span", { class: "badge warn" }, "HORS LIGNE") : h("span", { class: "badge src-live" }, h("span", { class: "live-dot" }), " DONNÉES RÉELLES");

  // ---------- Héro global ----------
  const g = global && !global.null ? global : {};
  const hero = h("div", { class: "panel card-3d persp", "data-tilt": "1" },
    h("div", { class: "mh fx" },
      h("div", { class: "coin3d", title: "GAX" }, h("div", { class: "face front" }, "G"), h("div", { class: "face back" }, "Ξ")),
      h("div", {},
        h("div", { style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px" },
          h("h3", { style: "margin:0" }, "Marché crypto mondial — analyse simple et objective"), modeBadge,
          g.mode === "replay" ? h("span", { class: "badge src-replay" }, "DERNIÈRE SAUVEGARDE LUE") : null,
          h("span", { class: "hint" }, g.asOf ? "Mis à jour à " + new Date(g.asOf).toLocaleTimeString("fr-FR") : "en attente…")),
        h("div", { class: "mh-chips" },
          heroStat("Valeur totale du marché", g.totalMarketCap != null ? GAX.fmtMcap(g.totalMarketCap) : "…", g.change24h, "v"),
          heroStat("Échangé sur 24 h", g.volume24h != null ? GAX.fmtMcap(g.volume24h) : "…", null, "v"),
          heroStat("Part du Bitcoin", g.btcDominance != null ? g.btcDominance.toFixed(1) + " %" : "…", null, "v"),
          heroStat("Cryptos suivies", g.activeCryptos != null ? fmtNum(g.activeCryptos) : "…", null, "v"),
          heroStat("Coins notés ici", String(an.top.length) + " · " + (src === "sim" ? "cours de secours" : "vraies données"), null, "v")))));
  function heroStat(l, v, chg, cls) {
    const el = h("div", { class: "mh-stat" }, h("span", { class: "l" }, l), h("span", { class: "v " + (cls || "") }, v));
    const c = Number(chg);
    if (chg != null && chg !== "" && isFinite(c)) el.append(h("span", { class: "s " + (c >= 0 ? "up" : "down") }, (c >= 0 ? "▲ +" : "▼ ") + c.toFixed(2) + " % (24 h)"));
    return el;
  }
  wrap.append(hero);

  // ---------- Macro & géopolitique ----------
  const reg = an.regime;
  const regTone = reg.regime === "risk-on" ? "ok" : reg.regime === "risk-off" ? "danger" : "warn";

  const eventRow = (ev) => {
    const tone = ev.sentiment > 0 ? "up" : ev.sentiment < 0 ? "down" : "mute";
    return h("div", { class: "an-event" },
      h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
        h("b", {}, ev.label),
        h("span", { class: "hint" }, ev.horizon),
        h("span", { class: "chip " + tone }, (ev.sentiment > 0 ? "+" : "") + ev.sentiment + " impact est.")),
      h("p", { class: "hint", style: "margin:4px 0" }, ev.note),
      h("div", { style: "display:flex;gap:5px;flex-wrap:wrap" }, ...ev.sectors.map((s) => h("span", { class: "chip", style: "font-size:.68rem" }, s))));
  };
  const sectorRow = (s) => {
    const w = s.overlay === 0 ? 0 : Math.min(100, Math.abs(s.overlay) / 30 * 100);
    const friendlySec = { "Majeurs": "Grands coins", "Stables": "Cryptos stables", "L1 / Smart-contract": "Blockchain de base", "L2 / Scaling": "Réseaux rapides (L2)", "DeFi": "Finance décentralisée (DeFi)", "Oracles & Infra": "Infra & données (IA)", "Gaming / Meme / RWA": "Jeu, meme & immobilier", "Autres": "Autres" }[s.id] || s.id;
    return h("div", { class: "an-sector" },
      h("div", { style: "display:flex;justify-content:space-between;gap:8px" },
        h("span", {}, friendlySec),
        h("span", { class: "mono " + (s.overlay > 0 ? "up" : s.overlay < 0 ? "down" : "hint") }, (s.overlay > 0 ? "+" : "") + s.overlay)),
      h("div", { class: "mine-bar", style: "height:5px;margin-top:4px" }, h("div", { class: "fill", style: "width:" + w + "%;" + (s.overlay >= 0 ? "background:var(--ok)" : "background:var(--danger)") })));
  };

  const HORIZON_LABEL = { court: "court terme", moyen: "moyen terme", long: "long terme" };
  const colLeft = h("div", { style: "min-width:0" },
    h("h4", { class: "an-sub" }, "L'actualité que l'on suit (avis de l'équipe, mis à jour régulièrement)"),
    h("div", { class: "an-events" }, ...an.events.map((ev) => {
      const evFriendly = { fed: "Taux d'intérêt", etf: "Argent des grands investisseurs", mining: "Coût de l'énergie", china: "Tensions Chine–USA", sanctions: "Sanctions & conflits", regulation: "Lois & règles", ai: "Vague de l'IA", elections: "Élections 2026" }[ev.id] || ev.label;
      const tone = ev.sentiment > 0 ? "up" : ev.sentiment < 0 ? "down" : "mute";
      const impTxt = ev.sentiment === 0 ? "impact neutre" : "impact " + (ev.sentiment > 0 ? "positif" : "négatif") + " (" + Math.abs(ev.sentiment) + " / 15)";
      return h("div", { class: "an-event" },
        h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
          h("b", {}, evFriendly),
          h("span", { class: "hint" }, HORIZON_LABEL[ev.horizon] || ev.horizon),
          h("span", { class: "chip " + tone }, impTxt)),
        h("p", { class: "hint", style: "margin:4px 0" }, ev.note),
        h("div", { style: "display:flex;gap:5px;flex-wrap:wrap" }, ...ev.sectors.map((s) => h("span", { class: "chip", style: "font-size:.68rem" }, s))));
    })));
  const colRight = h("div", { style: "min-width:0" },
    h("h4", { class: "an-sub" }, "Impact net par famille de coins (de −30 à +30)"),
    h("div", { class: "an-sectors" }, ...an.sectors.map(sectorRow)),
    h("p", { class: "hint", style: "margin-top:10px" }, "En clair : les prix et volumes ci-dessous sont de vraies données. L'actualité est un avis choisi par l'équipe, clairement séparé des chiffres : elle ne change que le critère « potentiel » du score."));
  const regExplain = { "risk-on": "L'argent cherche les actifs risqués : climat favorable à la hausse.", "risk-off": "L'argent fuit vers les valeurs sûres : climat défavorable.", "neutre": "Aucun signal net dans les données réelles." }[reg.regime] || "";
  const geoCard = h("div", { class: "card an-geo" },
    h("div", { class: "section-head" },
      h("h3", {}, "Climat du marché (macro & géopolitique)"),
      h("span", { class: "badge " + regTone }, h("b", {}, "Climat : " + (reg.regime === "risk-on" ? "optimiste" : reg.regime === "risk-off" ? "défensif" : "neutre") + " (" + (reg.score > 0 ? "+" : "") + reg.score + ")")),
      reg.drivers && reg.drivers.length ? h("span", { class: "hint" }, reg.drivers.join(" · ")) : null,
      regExplain ? h("span", { class: "hint", style: "width:100%" }, "En clair : " + regExplain) : null),
    h("div", { class: "an-geo-cols" }, colLeft, colRight));
  wrap.append(geoCard);

  // ---------- Suggestions (4 buckets, raisons chiffrées) ----------
  const sugItem = (s) => h("div", { class: "an-sug-item" },
    s.imgLocal ? h("img", { src: s.imgLocal, alt: s.symbol, class: "an-sug-img" }) : h("span", { class: "glogo an-sug-img" }, (s.symbol || "?")[0]),
    h("div", { style: "flex:1;min-width:0" },
      h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
        h("b", {}, s.name || s.symbol),
        h("span", { class: "hint" }, "#" + s.rank + " · " + s.sector),
        s.change24h != null ? h("span", { class: "pct " + (s.change24h >= 0 ? "up" : "down") }, (s.change24h >= 0 ? "+" : "") + s.change24h.toFixed(1) + " %") : null),
      ...s.reasons.map((r) => h("div", { class: "an-reason" }, "• " + r))),
    anScoreBadge(s.score, s.verdict));
  const sugCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Ce que les données montrent"), h("span", { class: "hint" }, "listes calculées automatiquement à partir des prix réels — ce n'est pas un conseil d'investissement")),
    h("div", { class: "an-sugs" }, ...Object.entries(AN_BUCKET_LABEL).map(([key, label]) => {
      const items = an.suggestions[key] || [];
      const subHint = { opportunities: "coins loin de leur plus haut, avec un signal de reprise", momentum: "coins qui montent bien en ce moment", watch: "coins corrects à surveiller", avoid: "coins en forme difficile, prudence conseillée" }[key] || "";
      return h("div", { class: "an-sug" },
        h("h4", { class: "an-sub" }, label + (items.length ? " (" + items.length + ")" : ""), h("span", { class: "hint", style: "display:block;font-weight:400" }, subHint)),
        items.length
          ? h("div", { class: "an-sug-list" }, ...items.map(sugItem))
          : h("p", { class: "muted" }, "Aucun coin ne répond à ce critère pour l'instant."));
    })),
    h("p", { class: "hint" }, an.method.disclaimer));
  wrap.append(sugCard);

  // ---------- Méthode (repliable, langage simple) ----------
  const PILLAR_NAME = { momentum: "Élan du prix", quality: "Solidité", liquidity: "Facilité à vendre", stability: "Calme du prix", opportunity: "Potentiel de rebond" };
  const methodBody = h("div", {},
    h("p", { class: "hint" }, an.method.formula),
    h("table", { class: "tbl method-table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Critère"), h("th", {}, "Poids"), h("th", {}, "Ce qu'on mesure (toujours de la même façon)"))),
      h("tbody", {}, ...an.method.pillars.map((p) => h("tr", {}, h("td", {}, h("b", {}, PILLAR_NAME[p.key] || p.key)), h("td", { class: "mono" }, p.weight + " / 100"), h("td", { class: "hint" }, p.how))))),
    h("p", { class: "hint" }, "Où viennent les chiffres : " + an.method.dataSources));
  const methodEl = h("details", { class: "an-method" }, h("summary", {}, "Comment est calculé le score ? (cliquer pour voir la méthode complète)"), methodBody);
  wrap.append(methodEl);

  // ---------- Table des 250 coins ----------
  const SEC_FRIENDLY = { "Majeurs": "Grands coins (BTC, ETH…)", "Stables": "Cryptos stables", "L1 / Smart-contract": "Blockchains de base", "L2 / Scaling": "Réseaux rapides (L2)", "DeFi": "Finance décentralisée (DeFi)", "Oracles & Infra": "Infra & données", "Gaming / Meme / RWA": "Jeu, meme & immobilier", "Autres": "Autres" };
  const search = h("input", { class: "input", placeholder: "Rechercher (symbole ou nom)…" });
  const sectorSel = h("select", { class: "input" }, h("option", { value: "" }, "Toutes les familles"), ...an.sectors.map((s) => h("option", { value: s.id }, SEC_FRIENDLY[s.id] || s.id)));
  const sortSel = h("select", { class: "input" }, ...[
    ["score", "Trier : meilleur score"], ["rank", "Trier : plus grands coins"], ["change24h", "Trier : hausse 24 h"], ["change30d", "Trier : hausse 30 jours"], ["athChange", "Trier : distance au plus haut"], ["liquidity", "Trier : liquidité"],
  ].map(([v, l]) => h("option", { value: v }, l)));
  const tableCard = h("div", { class: "card", style: "margin-top:16px" },
    h("div", { class: "row", style: "margin-bottom:12px;flex-wrap:wrap" },
      h("div", { style: "flex:2;min-width:180px" }, h("div", { class: "field" }, h("label", {}, "Rechercher"), search)),
      h("div", { style: "min-width:160px" }, h("div", { class: "field" }, h("label", {}, "Famille"), sectorSel)),
      h("div", { style: "min-width:190px" }, h("div", { class: "field" }, h("label", {}, "Trier"), sortSel)),
      h("div", { style: "display:flex;align-items:flex-end" }, h("span", { class: "hint", id: "an-count" }, an.top.length + " coins notés"))),
    h("p", { class: "hint" }, "Cliquez sur une ligne pour voir la fiche détaillée : graphique de prix, notes critère par critère et actualité du secteur."));
  const tableEl = h("div", { style: "overflow-x:auto;max-height:560px;overflow-y:auto" });
  tableCard.append(tableEl);
  wrap.append(tableCard);

  function renderTable() {
    const filter = search.value.trim().toLowerCase();
    const sec = sectorSel.value;
    const sort = sortSel.value || "rank";
    let rows = an.top.filter((m) => {
      if (sec && m.score.sector !== sec) return false;
      if (filter && !(m.symbol.toLowerCase().includes(filter) || String(m.name || "").toLowerCase().includes(filter))) return false;
      return true;
    });
    const valOf = {
      score: (m) => m.score.score,
      rank: (m) => -((m.rank || 999)),
      change24h: (m) => m.change24h ?? -999,
      change30d: (m) => m.change30d ?? -999,
      athChange: (m) => m.athChange ?? -999,
      liquidity: (m) => m.score.parts.liquidity.raw,
    }[sort];
    rows = [...rows].sort((a, b) => (valOf(b) || -999) - (valOf(a) || -999));
    const maxVol = Math.max(...an.top.map((r) => r.volume24h || 0), 1);
    const head = h("thead", {}, h("tr", {},
      h("th", {}, "#"), h("th", {}, "Coin"), h("th", {}, "Score (sur 100)"), h("th", {}, "Prix"), h("th", {}, "24 h"), h("th", {}, "30 jours"), h("th", {}, "Écart vs plus haut"), h("th", {}, "Liquidité"), h("th", {}, "Valeur du coin")));
    const body = h("tbody", {}, ...rows.map((m) => {
      const c24 = m.change24h, c30 = m.change30d;
      const volmcap = m.marketCap ? ((m.volume24h / m.marketCap) * 100) : null;
      const tr = h("tr", { class: "an-row", onclick: () => openAsset(m.symbol) },
        h("td", { class: "rk" }, "#" + (m.rank || "—")),
        h("td", {}, coinCell(m)),
        h("td", {}, anScoreBadge(m.score.score, m.score.verdict)),
        h("td", { class: "num" }, GAX.fmtPrice(m.price)),
        c24 != null ? h("td", { class: "num " + (c24 >= 0 ? "up" : "down") }, (c24 >= 0 ? "+" : "") + c24.toFixed(2) + "%") : h("td", { class: "num" }, "—"),
        c30 != null ? h("td", { class: "num " + (c30 >= 0 ? "up" : "down") }, (c30 >= 0 ? "+" : "") + c30.toFixed(1) + "%") : h("td", { class: "num" }, "—"),
        m.athChange != null ? h("td", { class: "num " + (m.athChange >= -5 ? "up" : m.athChange <= -50 ? "down" : "") }, m.athChange.toFixed(0) + " %") : h("td", { class: "num" }, "—"),
        volmcap != null ? h("td", { class: "num" }, h("span", {}, volmcap.toFixed(1) + " %"), h("div", { style: "height:4px;border-radius:2px;background:var(--panel);margin-top:3px" }, h("div", { style: "height:100%;width:" + Math.max(2, Math.min(100, (m.volume24h / maxVol) * 100)).toFixed(1) + "%;border-radius:2px;background:linear-gradient(90deg,var(--accent-2),var(--accent))" }))) : h("td", { class: "num" }, "—"),
        m.marketCap != null ? h("td", { class: "num" }, GAX.fmtMcap(m.marketCap)) : h("td", { class: "num" }, "—"));
      tr.title = "Fiche " + m.symbol + " — " + m.score.sector + (m.score.flags.length ? " · ⚑ " + m.score.flags.join(" · ") : "");
      return tr;
    }));
    const cnt = $("#an-count"); if (cnt) cnt.textContent = rows.length + " / " + an.top.length + " actifs";
    tableEl.replaceChildren(h("table", { class: "mkt-table" }, head, body));
  }
  function coinCell(m) {
    const img = m.imgLocal || m.image;
    const sym = h("div", { class: "cn" },
      img ? h("img", { src: img, alt: m.symbol }) : h("span", { class: "glogo", style: "width:26px;height:26px;font-size:.7rem" }, (m.symbol || "?")[0]),
      h("div", {}, h("b", {}, m.symbol), h("div", { class: "sub" }, m.name || m.symbol)));
    return sym;
  }
  renderTable();
  let debounce;
  [search].forEach((i) => i.addEventListener("input", () => { clearTimeout(debounce); debounce = setTimeout(renderTable, 120); }));
  [sectorSel, sortSel].forEach((i) => i.addEventListener("change", renderTable));

  // ---------- Fiche détaillée au clic (bougies + décomposition + géo) ----------
  async function openAsset(sym) {
    if (window.__anDrawer) { window.__anDrawer.remove(); window.__anDrawer = null; }
    const modal = h("div", { class: "an-drawer-wrap", onclick: (e) => { if (e.target === modal) modal.remove(); } },
      h("div", { class: "an-drawer", style: "max-height:86vh;overflow:auto" },
        h("div", { class: "skeleton", style: "height:160px;margin-bottom:10px" })));
    document.body.append(modal);
    window.__anDrawer = modal;
    let d;
    try { d = await api("/analysis/asset/" + encodeURIComponent(sym)); }
    catch (e) { modal.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, e.message))); return; }
    const a = d.asset;
    const W = d.method.pillars.reduce((o, p) => (o[p.key] = p.weight, o), {});
    const content = h("div", {},
      h("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px" },
        a.imgLocal ? h("img", { src: a.imgLocal, alt: a.symbol, style: "width:38px;height:38px;border-radius:8px" }) : null,
        h("div", { style: "flex:1;min-width:140px" },
          h("div", {}, h("b", { style: "font-size:1.05rem" }, (a.name || a.symbol) + " " + a.symbol), h("div", { class: "hint" }, "#" + a.rank + " · " + (SEC_FRIENDLY[d.score.sector] || d.score.sector) + " · " + (src === "sim" ? "cours de secours" : "vraies données"))),
          h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px" },
            anScoreBadge(d.score.score, d.score.verdict),
            a.athChange != null ? h("span", { class: "chip" }, a.athChange.toFixed(0) + " % sous son plus haut") : null,
            a.marketCap ? h("span", { class: "chip" }, "Valeur du coin : " + GAX.fmtMcap(a.marketCap)) : null)),
        h("button", { class: "btn ghost sm", onclick: () => { modal.remove(); window.__anDrawer = null; } }, "✕ Fermer")),
      d.klines && typeof GAX.makeProChart === "function"
        ? (() => {
          const host = h("div", { class: "pro-chart", style: "height:240px" });
          const ch = GAX.makeProChart(host, { type: "candles", height: 240, showVolume: true });
          ch.setData(d.klines.candles);
          return h("div", {}, h("h4", { class: "an-sub" }, "Prix toutes les 4 h (90 dernières périodes) — " + d.klines.pair), host);
        })()
        : null,
      h("h4", { class: "an-sub" }, "Note détaillée, critère par critère"),
      h("div", { class: "an-parts" }, ...Object.entries(d.score.parts).map(([k, p]) => anPillarBar(k.charAt(0).toUpperCase() + k.slice(1), p, W[k] || 0))),
      h("h4", { class: "an-sub" }, "Pourquoi cette note ? (chiffres à l'appui)"),
      d.reasons.length ? h("div", { class: "an-reasons" }, ...d.reasons.map((r) => h("div", { class: "an-reason" }, "• " + r))) : h("p", { class: "muted" }, "Profil neutre : aucun signal net."),
      d.score.flags.length ? h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;margin-top:10px" }, ...d.score.flags.map((f) => h("span", { class: "chip warn" }, "⚑ " + f))) : null,
      d.sectorEvents.length ? (() => {
        const geoEv = h("div", { class: "an-events" }, ...d.sectorEvents.map((ev) => {
          const tone = ev.sentiment > 0 ? "up" : ev.sentiment < 0 ? "down" : "mute";
          const evFriendly = { fed: "Taux d'intérêt", etf: "Argent des grands investisseurs", mining: "Coût de l'énergie", china: "Tensions Chine–USA", sanctions: "Sanctions & conflits", regulation: "Lois & règles", ai: "Vague de l'IA", elections: "Élections 2026" }[ev.id] || ev.label;
          const impTxt = ev.sentiment === 0 ? "impact neutre" : "impact " + (ev.sentiment > 0 ? "positif" : "négatif") + " (" + Math.abs(ev.sentiment) + " / 15)";
          return h("div", { class: "an-event" },
            h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap" },
              h("b", {}, evFriendly),
              h("span", { class: "chip " + tone }, impTxt)),
            h("p", { class: "hint", style: "margin:4px 0" }, ev.note));
        }));
        return h("div", {}, h("h4", { class: "an-sub" }, "Actualité qui touche cette famille de coins — " + (SEC_FRIENDLY[d.score.sector] || d.score.sector)), geoEv);
      })()
        : null,
      h("p", { class: "hint", style: "margin-top:12px" }, d.method.disclaimer));
    const drawer = modal.querySelector(".an-drawer");
    if (drawer) drawer.replaceChildren(content);
  }

  // ---------- Rafraîchissement live (60 s) : re-scoring + re-tri ----------
  addLive(60000, async () => {
    try {
      const fresh = await api("/analysis");
      const sec = sectorSel.value, q = search.value, sort = sortSel.value;
      an = fresh;
      renderTable();
      sectorSel.value = sec; search.value = q; sortSel.value = sort;
    } catch { /* le prochain tick reprendra */ }
  });

  GAX.applyTilt(wrap);
}
