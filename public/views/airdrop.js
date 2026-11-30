// ============================================================
// Airdrop — campagnes de distribution GAX/gemmes :
// compte à rebours, pool restant, critères, réclamation unique,
// création de campagne + historique personnel.
// ============================================================
function fmtCountdown(secs) {
  if (secs <= 0) return "0 s";
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60), s = secs % 60;
  const p = [];
  if (d) p.push(d + " j");
  if (h) p.push(h + " h");
  if (m) p.push(m + " min");
  p.push(s + " s");
  return p.slice(0, 3).join(" ");
}
const AIR_PLATFORMS = { steam: "Steam", epic: "Epic Games", rockstar: "Rockstar", wizard: "Wizard101" };

// Copie dans le presse-papiers (fallback execCommand si le contexte n'est pas sécurisé).
async function copyText(txt, btn) {
  try { await navigator.clipboard.writeText(txt); }
  catch { const ta = document.createElement("textarea"); ta.value = txt; document.body.append(ta); ta.select(); try { document.execCommand("copy"); } catch {} ta.remove(); }
  const old = btn.textContent; btn.textContent = "Copié ✓"; setTimeout(() => { btn.textContent = old; }, 1500);
}

// Carte d'un réseau social : publication, texte à copier, vérification EN LIGNE côté serveur.
const VERIF_LABEL = { auto: ["VÉRIFICATION AUTO", "on"], best_effort: ["VÉRIF. SI PUBLIC", "warn"], manual: ["VÉRIF. MANUELLE", ""] };
function socCard(n) {
  const urlInput = h("input", { class: "input soc-url", type: "url", inputmode: "url", placeholder: "Lien de ta publication " + n.name + " (obligatoire)", "aria-label": "Lien de la publication " + n.name });
  const handleInput = n.handle ? null : h("input", { class: "input soc-handle", placeholder: "Ton pseudo " + n.name + " (ex. @neonplayer)", "aria-label": "Pseudo " + n.name });
  const btnPub = h("a", { href: n.shareUrl, target: "_blank", rel: "noopener noreferrer", class: "btn primary sm" }, "Publier sur " + n.name + " ↗");
  const btnCopy = h("button", { class: "btn ghost sm", type: "button" }, "Copier le texte");
  const btnVerify = h("button", { class: "btn ghost sm soc-verify", type: "button" }, "✓ Vérifier ma publication");
  const msg = h("div", { class: "soc-msg", role: "status", "aria-live": "polite" });
  const vl = VERIF_LABEL[n.verification] || VERIF_LABEL.auto;
  const showMsg = (kind, title, text) => {
    msg.className = "soc-msg show " + kind;
    msg.replaceChildren(h("b", {}, title), h("span", {}, text));
  };
  btnCopy.onclick = () => copyText(n.copyText, btnCopy);
  btnVerify.onclick = async () => {
    const url = urlInput.value.trim();
    if (!url) { showMsg("err", "Lien manquant", "Publie d'abord sur " + n.name + ", puis colle ici le lien de ta publication."); urlInput.focus(); card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake"); return; }
    btnVerify.disabled = true; btnVerify.innerHTML = '<span class="spin"></span> Vérification en ligne…';
    card.classList.add("checking");
    try {
      const r = await api("/engagement/verify", { method: "POST", body: { network: n.id, postUrl: url, handle: handleInput ? handleInput.value.trim() || undefined : undefined } });
      card.classList.remove("checking");
      if (r.status === "pending") {
        showMsg("warn", "En attente de vérification", r.message);
        toast("Publication en attente", r.message, "warn");
        setTimeout(viewAirdrop, 2200);
        return;
      }
      showMsg("ok", "Publication vérifiée ✅", "+" + r.points + " points · série " + r.streak + " j · " + r.totalPoints + " pts au total.");
      card.classList.add("verified", "pop");
      if (GAX.celebrate) GAX.celebrate({ icon: "🪂", title: "Publication vérifiée !", text: "Ta publication " + n.name + " est bien en ligne : +" + r.points + " points Genesis.", cta: "Super !", level: "small", autoClose: 3200 });
      else if (typeof confettiBurst === "function") confettiBurst(card);
      setTimeout(viewAirdrop, 1800);
    } catch (e) {
      card.classList.remove("checking");
      showMsg("err", "Publication non validée", e.message);
      card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
      btnVerify.disabled = false; btnVerify.textContent = "✓ Vérifier ma publication";
    }
  };
  let state = null;
  if (n.verified) state = h("span", { class: "soc-ok" }, "Vérifiée aujourd'hui ✓");
  else if (n.pending) state = h("div", { class: "soc-pending" },
    h("span", { class: "pulse-dot" }), h("span", {}, "En attente de vérification" + (n.pending.nextCheckAt ? " · prochain essai " + new Date(n.pending.nextCheckAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "")),
    h("button", { class: "btn ghost sm", type: "button", onclick: async (ev) => {
      ev.target.disabled = true;
      try { const r = await api("/engagement/recheck", { method: "POST" }); const s = (r.results || [])[0]; toast("Revérification", s ? ({ verified: "Publication confirmée ✅", rejected: "Publication refusée", expired: "Non vérifiable", pending: "Toujours illisible, nouvel essai plus tard" }[s.status]) : "Rien à revérifier.", s && s.status === "verified" ? "ok" : "warn"); viewAirdrop(); }
      catch (e) { toast("Revérification", e.message, "err"); ev.target.disabled = false; }
    } }, "Revérifier"));
  const done = n.verified || n.pending;
  const card = h("div", { class: "card soc-card" + (n.verified ? " verified" : "") + (n.pending ? " pending" : ""), "data-network": n.id },
    h("div", { class: "soc-head", style: "border-left:3px solid " + n.color + ";padding-left:12px" },
      h("span", { class: "soc-glyph", style: "background:" + n.color + "22;color:" + n.color + ";border:1px solid " + n.color + "66" }, n.glyph),
      h("div", { style: "min-width:0;flex:1" },
        h("div", { class: "soc-title" }, h("b", {}, n.name), h("span", { class: "badge " + vl[1], title: n.verification === "manual" ? "Ce réseau ne permet pas de lire les messages sans connexion : aucune validation automatique." : n.verification === "best_effort" ? "Vérifiée si la publication est publique ; sinon en attente." : "Lecture publique officielle (oEmbed)." }, vl[0])),
        h("div", { class: "hint", style: "font-size:11.5px" }, n.note))),
    n.handle ? h("div", { class: "hint soc-handle-on" }, "Compte vérifié : @" + n.handle) : null,
    state,
    done ? null : urlInput,
    done ? null : handleInput,
    msg,
    h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;margin-top:8px" }, btnPub, btnCopy, done ? null : btnVerify));
  return card;
}

// Hub Mega Airdrop Genesis : post du jour, réseaux sociaux, paliers, classement, fairplay.
function buildMegaHub(eng, mega, timers) {
  const megaStatus = mega ? ({ open: ["ok", "EN COURS"], upcoming: ["warn", "À VENIR"], exhausted: ["", "ÉPUISÉ"], ended: ["", "EXPIRÉ"], closed: ["", "CLÔTURÉ"] }[mega.status] || ["", "INCONNU"]) : null;
  const kpiRow = h("div", { class: "mega-kpis" },
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Points Genesis"), h("span", { class: "v" }, String(eng.my.totalPoints))),
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Publications"), h("span", { class: "v" }, String(eng.my.totalPosts))),
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Série de jours"), h("span", { class: "v" }, "🔥 " + eng.my.streak + " j")),
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Aujourd'hui"), h("span", { class: "v" }, eng.my.postsToday + " / " + eng.fairplay.maxDaily)),
    mega ? h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Récompense restante"), h("span", { class: "v" }, fmtNum(mega.remaining))) : null);
  let poolRow = null;
  if (mega) {
    const poolPct = Math.min(100, Math.round((mega.pool - mega.remaining) / mega.pool * 100));
    poolRow = h("div", { class: "air-pool" },
      h("div", {}, h("span", { class: "hint" }, "Récompense totale"), h("b", {}, fmtNum(mega.remaining) + " / " + fmtNum(mega.pool) + " GAX restants · accessible dès " + ((mega.criteria && mega.criteria.minPoints) || 0) + " points de participation")),
      h("div", { class: "mine-bar" }, h("div", { class: "fill", style: "width:" + poolPct + "%" })));
  }
  const cdEl = (mega && mega.status === "open") ? h("div", { class: "hint mono mega-cd" }, "Se termine dans " + fmtCountdown(mega.secondsToEnd)) : null;
  const hub = h("div", { class: "card card-3d mega-hub", "data-tilt": "1" },
    h("div", { class: "section-head" },
      h("div", {},
        h("h3", {}, "Mega Airdrop Genesis", " ", h("span", { class: "badge warn" }, "GENESIS")),
        h("div", { class: "sub" }, "Gagne un maximum de points Genesis : publie chaque jour sur les réseaux, garde ta série, reste fair-play avec la communauté et débloque des paliers de GAX et de gemmes.")),
      mega ? h("span", { class: "badge " + megaStatus[0] }, megaStatus[1]) : h("span", { class: "badge" }, "GENESIS")),
    kpiRow,
    mega ? poolRow : null,
    h("div", { class: "mega-cols" },
      // Colonne 1 : post du jour + réseaux
      h("div", {},
        h("div", { class: "mega-post" },
          h("div", { class: "section-head" }, h("h4", {}, "Post du jour n°" + eng.template.dayNum), h("span", { class: "hint" }, "même texte sur chaque réseau")),
          h("p", { class: "mega-post-text" }, eng.template.text + " " + eng.template.hashtags),
          h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;align-items:center" },
            h("button", { class: "btn ghost sm", onclick: (ev) => copyText(eng.template.text + " " + eng.template.hashtags, ev.target) }, "Copier le post"),
            h("span", { class: "hint" }, "Publie, puis colle le lien de ta publication dans la carte du réseau : GAX vérifie qu'elle est bien en ligne et mentionne GAX (+10 pts)."))),
        h("div", { class: "soc-grid" }, ...eng.networks.map(socCard))),
      // Colonne 2 : paliers + classement + fairplay
      h("div", {},
        h("div", { class: "card" },
          h("div", { class: "section-head" }, h("h4", {}, "Récompenses à débloquer"), h("span", { class: "hint" }, "tu ne peux la réclamer qu'une fois")),
          ...eng.my.tiers.map((t) => {
            const pct = Math.min(100, Math.round((eng.my.totalPoints / t.threshold) * 100));
            const status = t.claimed
              ? h("span", { class: "badge on" }, "Reçu ✓")
              : t.reachable
                ? h("button", { class: "btn primary sm", onclick: async (ev) => {
                  ev.target.disabled = true; ev.target.textContent = "Réclamation…";
                  try { await api("/engagement/claim-tier/" + t.tier, { method: "POST" }); toast("Récompense reçue", "+" + t.reward.gax + " GAX, +" + t.reward.gems + " gemmes.", "ok"); if (typeof confettiBurst === "function") confettiBurst(ev.target.closest(".card")); viewAirdrop(); }
                  catch (e2) { toast("Récompense", e2.message, "err"); ev.target.disabled = false; ev.target.textContent = "Réclamer"; }
                } }, "Réclamer")
                : h("span", { class: "hint" }, "encore " + t.need + " pts");
            return h("div", { class: "tier-row" },
              h("span", { class: "tier-no" }, "T" + t.tier),
              h("div", { class: "tier-main" },
                h("div", {}, h("b", {}, t.name), h("span", { class: "hint" }, "à " + t.threshold + " points · +" + t.reward.gax + " GAX + " + t.reward.gems + " gemmes")),
                h("div", { class: "mine-bar" }, h("div", { class: "fill", style: "width:" + pct + "%" }))),
              status);
          })),
        h("div", { class: "card" },
          h("div", { class: "section-head" }, h("h4", {}, "Classement communautaire"), h("span", { class: "hint" }, "points des 7 derniers jours")),
          h("table", { class: "tbl lb-table" },
            h("thead", {}, h("tr", {}, h("th", {}, "#"), h("th", {}, "Membre"), h("th", {}, "Semaine"), h("th", {}, "Série"), h("th", {}, "Total"))),
            h("tbody", {}, eng.leaderboard.map((r, i) => h("tr", { class: i === 0 ? "lb-top" : "" },
              h("td", {}, (i === 0 ? "🥇 " : i === 1 ? "🥈 " : i === 2 ? "🥉 " : "") + (i + 1)),
              h("td", {}, r.username),
              h("td", { class: "up" }, String(r.weekPoints)),
              h("td", {}, "🔥" + r.streak),
              h("td", {}, String(r.totalPoints))))))),
        h("div", { class: "card" },
          h("div", { class: "section-head" }, h("h4", {}, "Fairplay & bienveillance"), h("span", { class: "badge on" }, "RÈGLES SIMPLES")),
          h("ul", { class: "rules-list" }, ...eng.fairplay.rules.map((r) => h("li", {}, r)))))));
  if (cdEl) { hub.append(cdEl); timers.set(cdEl, mega.secondsToEnd); }
  return hub;
}

async function viewAirdrop() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:220px" }));

  let sum, eng, mega = null;
  try {
    [sum, eng] = await Promise.all([api("/airdrops/summary"), api("/engagement")]);
    const megaList = sum.campaigns.find((c) => c.id === "ad_mega");
    if (megaList) { try { mega = await api("/airdrops/" + megaList.id); } catch {} }
  }
  catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0].remove();
  wrap.classList.add("view-enter");

  const timers = new Map();
  function armTimer(el, secs, dir) {
    timers.set(el, secs);
  }
  function tickCountdowns() {
    for (const [el, secs0] of timers) {
      const s = secs0 - Math.floor((Date.now() - tickCountdowns.t0) / 1000);
      if (el.isConnected) el.textContent = s > 0 ? fmtCountdown(s) : "terminé";
      if (s <= 0) timers.delete(el);
    }
    tickCountdowns.t0 = Date.now();
  }
  tickCountdowns.t0 = Date.now();

  // ---------- Héro : mes airdrops ----------
  const phImg = h("div", { class: "mk-ph air-ph", style: "flex:0 0 150px" },
    h("img", { src: "/marketing/web3-gamer.png", alt: "Membre de la communauté GAX", loading: "lazy" }));
  const heroTxt = h("div", { style: "flex:1;min-width:220px" },
    h("div", { class: "section-head" },
      h("h3", {}, "Air drop", " ", h("span", { class: "badge on" }, "COMMUNAUTÉ"), h("span", { class: "badge info" }, "ARENA")),
      h("p", { class: "hint" }, "Fais grandir la communauté GAX : plus tu participes, plus tes récompenses sont belles. Récompenses plafonnées, une seule réclamation par compte, crédit immédiat et chaque opération est enregistrée.")));
  const heroKpis = h("div", { class: "air-kpis" },
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Campagnes ouvertes"), h("span", { class: "v" }, String(sum.campaigns.filter((c) => c.status === "open").length))),
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "GAX réclamés"), h("span", { class: "v" }, String(sum.totalClaimedGax))),
    h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Gemmes réclamées"), h("span", { class: "v" }, String(sum.totalClaimedGems))));
  const hero = h("div", { class: "panel card-3d persp", "data-tilt": "1", style: "display:flex;gap:24px;align-items:center;flex-wrap:wrap" },
    phImg, heroTxt, heroKpis);
  wrap.append(hero);

  // ---------- Hub Mega Airdrop Genesis ----------
  wrap.append(buildMegaHub(eng, mega ? mega.campaign : null, timers));

  // ---------- Campagnes ----------
  const grid = h("div", { class: "grid cols-2" });
  wrap.append(h("div", { class: "section-head", style: "margin:20px 0 12px" }, h("h3", {}, "Campagnes"), h("span", { class: "hint" }, sum.campaigns.length + " au total")), grid);

  const byId = new Map();
  for (const c of sum.campaigns) {
    byId.set(c.id, c);
    const cr = c.criteria || {};
    const claimsSet = new Set(Object.keys(c.myClaimsMap || {}));
    const mine = sum.myClaims.find((m) => m.campaign === c.id);
    const statusBadge = { open: ["ok", "OUVERT"], upcoming: ["warn", "À VENIR"], ended: ["", "EXPIRÉ"], exhausted: ["", "ÉPUISÉ"], closed: ["", "CLÔTURÉ"] }[c.status] || ["", c.status.toUpperCase()];
    const progress = Math.min(100, c.pool ? Math.round(((c.pool - c.remaining) / c.pool) * 100) : 0);

    const crit = h("div", { class: "air-crit" },
      cr.minLevel ? h("span", { class: "badge" }, "Niveau " + cr.minLevel + " ou plus") : h("span", { class: "badge on" }, "Ouvert à tous"),
      cr.minPoints ? h("span", { class: "badge warn" }, "au moins " + cr.minPoints + " points de participation") : null,
      cr.proofRequired ? h("span", { class: "badge" }, "une capture d'écran convertie est demandée") : null,
      cr.platform ? h("span", { class: "badge" }, "compte " + (AIR_PLATFORMS[cr.platform] || cr.platform) + " relié nécessaire") : null);

    const cdEl = h("div", { class: "hint mono" }, "");
    if (c.status === "upcoming") { cdEl.textContent = "Ouvre dans " + fmtCountdown(c.secondsToOpen); armTimer(cdEl, c.secondsToOpen); }
    else if (c.status === "open") { cdEl.textContent = "Se ferme dans " + fmtCountdown(c.secondsToEnd); armTimer(cdEl, c.secondsToEnd); }

    const body = h("div", {},
      h("p", { class: "hint", style: "margin:6px 0" }, c.description || "Aucune description."),
      crit,
      h("div", { class: "air-pool" },
        h("div", {}, h("span", { class: "hint" }, "Récompense totale"), h("b", {}, c.remaining + " / " + c.pool + " GAX restants (" + progress + "%)")),
        h("div", { class: "mine-bar" }, h("div", { class: "fill", style: "width:" + progress + "%" }))),
      cdEl,
      h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:10px" },
        c.status === "open"
          ? (mine
            ? h("span", { class: "badge on" }, "✔ Reclamé le " + new Date(mine.at).toLocaleString("fr-FR") + " (+" + mine.gax + " GAX, +" + mine.gems + " gemmes)")
            : h("button", { class: "btn primary", onclick: async (ev) => {
              ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Vérification…';
              try {
                const r = await api("/airdrops/" + c.id + "/claim", { method: "POST" });
                toast("Airdrop réclamé", "+" + r.gax + " GAX, +" + r.gems + " gemmes crédités.", "ok");
                if (typeof confettiBurst === "function") confettiBurst(ev.target.closest(".card") || wrap);
                viewAirdrop();
              } catch (e) {
                toast("Réclamation", e.message, "err");
                ev.target.disabled = false; ev.target.textContent = "Réclamer";
              }
            } }, "Réclamer")
          )
          : h("span", { class: "badge" }, statusBadge[0] + " " + statusBadge[1]),
        h("a", { href: "#/airdrop/" + c.id, class: "btn ghost sm" }, "Détails")));

    grid.append(h("div", { class: "card card-3d", "data-tilt": "1" },
      h("div", { class: "section-head" },
        h("div", {}, h("b", {}, c.name), h("div", { class: "sub" }, "Créée le " + new Date(c.createdAt).toLocaleDateString("fr-FR"))),
        h("span", { class: "badge " + statusBadge[0] }, statusBadge[1])),
      body));
  }
  if (!sum.campaigns.length) grid.append(h("div", { class: "card", style: "grid-column:1/-1" }, h("p", { class: "muted" }, "Aucune campagne pour l'instant. Créez-en une ci-dessous.")));

  // ---------- Historique ----------
  if (sum.myClaims.length) {
    wrap.append(h("div", { class: "card", style: "margin-top:18px" },
      h("div", { class: "section-head" }, h("h3", {}, "Mes réclamations (" + sum.myClaims.length + ")")),
      h("table", { class: "tbl" },
        h("thead", {}, h("tr", {}, h("th", {}, "Campagne"), h("th", {}, "Date"), h("th", {}, "GAX"), h("th", {}, "Gemmes"))),
        h("tbody", {}, ...sum.myClaims.map((m) => h("tr", {},
          h("td", {}, m.name),
          h("td", { class: "hint" }, new Date(m.at).toLocaleString("fr-FR")),
          h("td", { class: "up" }, "+" + m.gax),
          h("td", { class: "up" }, "+" + m.gems)))))));
  }

  // ---------- Création de campagne ----------
  const nName = h("input", { class: "input", placeholder: "Nom de la campagne (ex. Distribution GAX Saison 2)" });
  const nGax = h("input", { class: "input", type: "number", min: "1", placeholder: "100" });
  const nGems = h("input", { class: "input", type: "number", min: "0", placeholder: "0" });
  const nTarget = h("input", { class: "input", type: "number", min: "1", placeholder: "50" });
  const nHours = h("input", { class: "input", type: "number", min: "0", placeholder: "48" });
  const nMin = h("select", { class: "input" }, h("option", { value: "0" }, "Sans niveau minimum"), h("option", { value: "2" }, "Niveau 2+"), h("option", { value: "3" }, "Niveau 3+"), h("option", { value: "5" }, "Niveau 5+"));
  const nPoints = h("input", { class: "input", type: "number", min: "0", placeholder: "0 (ex. 20 pts Genesis)" });
  const nProof = h("input", { class: "input", type: "checkbox", style: "width:auto" });
  const poolLine = h("p", { class: "hint" }, "");
  function updPool() { poolLine.textContent = "Récompense totale : " + ((Number(nGax.value) || 0) * (Number(nTarget.value) || 1)).toLocaleString("fr-FR") + " GAX (part de " + (Number(nGax.value) || 0) + " GAX + " + (Number(nGems.value) || 0) + " gemmes × " + (Number(nTarget.value) || 1) + " parts)"; }
  [nGax, nGems, nTarget].forEach((i) => i.addEventListener("input", updPool)); updPool();

  const createCard = h("div", { class: "card", style: "margin-top:18px" },
    h("div", { class: "section-head" }, h("h3", {}, "Créer une campagne"), h("span", { class: "badge info" }, "GAX, montants plafonnés")),
    h("div", { class: "row" },
      h("div", { style: "flex:2" }, h("div", { class: "field" }, h("label", {}, "Nom"), nName)),
      h("div", { style: "flex:1" }, h("div", { class: "field" }, h("label", {}, "GAX par part"), nGax))),
    h("div", { class: "row" },
      h("div", { style: "flex:1" }, h("div", { class: "field" }, h("label", {}, "Gemmes par part"), nGems)),
      h("div", { style: "flex:1" }, h("div", { class: "field" }, h("label", {}, "Nombre de parts"), nTarget)),
      h("div", { style: "flex:1" }, h("div", { class: "field" }, h("label", {}, "Durée d'ouverture (heures)"), nHours))),
    h("div", { class: "row" },
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Niveau minimum"), nMin)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Points de participation minimum"), nPoints)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Exiger une capture convertie"), nProof))),
    poolLine,
    h("button", { class: "btn primary", onclick: async () => {
      this.disabled = true; this.innerHTML = '<span class="spin"></span> Création…';
      try {
        const r = await api("/airdrops", { method: "POST", body: {
          name: nName.value.trim(), gaxPerClaim: Number(nGax.value), gemsPerClaim: Number(nGems.value),
          claimsTarget: Number(nTarget.value), hoursOpen: Number(nHours.value),
          minLevel: Number(nMin.value), minPoints: Number(nPoints.value) || 0, proofRequired: nProof.checked,
        } });
        toast("Campagne créée", "« " + r.campaign.name + " » — pool " + r.campaign.pool + " GAX.", "ok");
        viewAirdrop();
      } catch (e) {
        toast("Création", e.message, "err");
        this.disabled = false; this.textContent = "Créer la campagne";
      }
    } }, "Créer la campagne"));
  wrap.append(createCard);

  // ---------- Fiche campagne (#/airdrop/:id) ----------
  const detId = (state.params && state.params[1]) || null;
  if (detId) {
    let det;
    try { det = await api("/airdrops/" + encodeURIComponent(detId)); }
    catch { viewAirdrop(); return; }
    const c = det.campaign;
    const detail = h("div", { class: "card", style: "margin-top:18px" },
      h("div", { class: "section-head" }, h("h3", {}, "Fiche — " + c.name), h("span", { class: "hint" }, c.id)),
      h("p", { class: "muted" }, c.description || "Aucune description."),
      h("div", { class: "row" },
        h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Part GAX"), h("span", { class: "v" }, c.gaxPerClaim + " GAX")),
        h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Gemmes"), h("span", { class: "v" }, String(c.gemsPerClaim))),
        h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Restantes"), h("span", { class: "v" }, String(c.remaining))),
        h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Réclamées"), h("span", { class: "v" }, String(c.claimedCount)))),
      h("p", { class: "hint" }, "Conditions pour y participer : " + (det.eligibility.ok ? "✔ tu y as accès" : "✘ " + det.eligibility.problems.join(" · "))));
    wrap.append(detail);
  }

  GAX.applyTilt(wrap);
  addLive(1000, tickCountdowns);
}
