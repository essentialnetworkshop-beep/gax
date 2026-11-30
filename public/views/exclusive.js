/* GAX — Services exclusifs (UI) : GAX Elite, Coffre d'objets rares, Saison & classement, Profil joueur.
   API : /api/exclusive/*. Toutes les valeurs (gemmes, objets, points) sont virtuelles. */

function exTabs(active) {
  const t = [["elite", "👑 GAX Elite"], ["vault", "🎁 Coffre"], ["season", "🏆 Saison"], ["player", "🪪 Profil joueur"]];
  return h("nav", { class: "tabs", "aria-label": "Services exclusifs" }, ...t.map(([r, l]) => h("a", { href: "#/" + r, class: r === active ? "active" : "" }, l)));
}
function exLoading(wrap) {
  wrap.append(h("div", { class: "grid cols-3" }, ...[1, 2, 3].map(() => h("div", { class: "card" }, h("div", { class: "skeleton", style: "height:120px" })))));
}
function exError(wrap, e, retry) {
  wrap.replaceChildren(h("div", { class: "card empty" }, h("span", { class: "ei" }, "⚠️"), h("h3", {}, "Chargement impossible"), h("p", {}, e.message || "Erreur réseau."), h("button", { class: "btn", onclick: retry }, "Réessayer")));
}
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "—");
const fmtTime = (iso) => (iso ? new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : "—");

// ============================================================ GAX Elite
async function viewElite() {
  const wrap = h("div", {});
  appShell(wrap);
  const body = h("div", {});
  wrap.append(exTabs("elite"), body);
  exLoading(body);
  let d;
  try { d = await api("/exclusive/elite"); } catch (e) { return exError(body, e, viewElite); }
  const act = async (path, btn, okMsg) => {
    btn.disabled = true; const label = btn.textContent; btn.innerHTML = `<span class="spin"></span>`;
    try {
      const r = await api(path, { method: "POST" });
      state.elite = r.active;
      GAX.celebrate({ icon: "👑", title: "Bienvenue dans GAX Elite !", text: okMsg + " Vos avantages sont actifs jusqu'au " + fmtDate(r.until) + ".", cta: "Profiter de mes avantages", level: "big" });
      viewElite();
    } catch (e) {
      if (e.code === "payment_unavailable") toast("Bientôt disponible", e.message, "warn");
      else toast("GAX Elite", e.message, "err");
      btn.disabled = false; btn.textContent = label;
    }
  };
  const card = h("div", { class: "elite-card" },
    h("div", { style: "display:flex;justify-content:space-between;align-items:flex-start;gap:12px" },
      h("div", {}, h("div", { class: "ec-title" }, "GAX ELITE"), h("div", { style: "opacity:.8;margin-top:4px" }, state.user?.username || "")),
      h("div", { style: "font-size:2.6rem" }, "👑")),
    h("div", { style: "margin-top:34px;font-size:1.05rem;font-weight:700" }, d.active ? "Membre actif — " + d.daysLeft + " jour" + (d.daysLeft > 1 ? "s" : "") + " restant" + (d.daysLeft > 1 ? "s" : "") : "Statut non activé"),
    h("div", { style: "opacity:.8;font-size:.86rem" }, d.active ? "Jusqu'au " + fmtDate(d.until) + " · formule " + (d.plan === "trial" ? "essai gratuit" : "gemmes") : "Débloquez des avantages exclusifs dès maintenant."));
  const tBtn = h("button", { class: "btn primary full", disabled: d.offers.trial.available ? null : "" }, d.offers.trial.available ? "Activer mon essai gratuit" : "Essai déjà utilisé");
  tBtn.addEventListener("click", () => act("/exclusive/elite/trial", tBtn, "Votre essai de 7 jours commence."));
  const gBtn = h("button", { class: "btn gold full", disabled: d.offers.gems.affordable ? null : "" }, d.offers.gems.affordable ? (d.active ? "Prolonger de 30 jours" : "Débloquer avec mes gemmes") : "Gemmes insuffisantes");
  gBtn.addEventListener("click", () => act("/exclusive/elite/gems", gBtn, "30 jours d'Elite ajoutés."));
  const sBtn = h("button", { class: "btn full" }, "Être prévenu du lancement");
  sBtn.addEventListener("click", async () => { try { await api("/exclusive/elite/checkout", { method: "POST" }); } catch (e) { toast("Bientôt disponible", e.message, "warn"); } });
  body.replaceChildren(
    h("section", { class: "x-head card" }, h("div", { class: "xi" }, "👑"),
      h("div", { style: "flex:1" }, h("h2", {}, "GAX Elite"), h("p", {}, "Le statut des joueurs qui veulent plus : plus de coffres, de meilleures chances, plus de gemmes et un profil qui brille.")),
      d.active ? h("span", { class: "badge elite" }, "ACTIF") : null),
    h("div", { class: "grid cols-2", style: "align-items:stretch" },
      card,
      h("div", { class: "card" }, h("div", { class: "section-head", style: "margin-top:0" }, h("h3", {}, "Vos avantages")),
        h("div", { class: "perk-grid" }, ...d.perks.map((p) => h("div", { class: "perk card" }, h("span", { class: "pi" }, p.icon), h("div", {}, h("b", {}, p.title), h("span", {}, p.desc))))))),
    h("div", { class: "offer-grid" },
      h("div", { class: "offer card" }, h("span", { class: "badge real", style: "align-self:flex-start" }, "Offert"), h("div", { class: "price" }, "0 € ", h("small", {}, "/ " + d.offers.trial.days + " jours")), h("p", {}, "Essai gratuit unique, sans carte bancaire. Tous les avantages Elite pendant une semaine."), tBtn),
      h("div", { class: "offer card featured" }, h("span", { class: "badge soon", style: "align-self:flex-start" }, "Gemmes virtuelles"), h("div", { class: "price" }, fmtNum(d.offers.gems.cost) + " 💎 ", h("small", {}, "/ " + d.offers.gems.days + " jours")), h("p", {}, "Vous avez " + fmtNum(d.gems) + " gemmes. Gagnez-en avec les quêtes de saison, le bonus quotidien et le minage."), gBtn),
      h("div", { class: "offer card" }, h("span", { class: "badge soon", style: "align-self:flex-start" }, "Bientôt disponible"), h("div", { class: "price" }, String(d.offers.subscription.plannedPriceEur).replace(".", ",") + " € ", h("small", {}, "/ mois")), h("p", {}, d.offers.subscription.note), sBtn)),
    h("p", { class: "hint" }, "Les gemmes sont une monnaie virtuelle de jeu, sans valeur monétaire. Aucun paiement réel n'est collecté aujourd'hui."));
  if (d.active) GAX.confetti({ count: 40, origin: { x: 0.3, y: 0.35 }, colors: ["#ffd76a", "#ff9f43", "#fff"] });
}

// ============================================================ Coffre d'objets rares
function chestSvg(id) {
  const c = { daily: ["#22d3ff", "#8b5cf6"], neon: ["#ff4fd8", "#8b5cf6"], elite: ["#ffd76a", "#ff9f43"] }[id] || ["#22d3ff", "#8b5cf6"];
  return `<svg class="chest-art" viewBox="0 0 120 110" aria-hidden="true"><defs><linearGradient id="cg-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs>
    <ellipse cx="60" cy="102" rx="44" ry="6" fill="#000" opacity=".4"/>
    <rect x="14" y="46" width="92" height="52" rx="8" fill="#15173a" stroke="url(#cg-${id})" stroke-width="3"/>
    <path d="M14 50 Q14 18 60 18 Q106 18 106 50 Z" fill="#1d2050" stroke="url(#cg-${id})" stroke-width="3"/>
    <rect x="52" y="40" width="16" height="22" rx="4" fill="url(#cg-${id})"/><circle cx="60" cy="50" r="3" fill="#0b0c1f"/>
    <path d="M30 46 V98 M90 46 V98" stroke="url(#cg-${id})" stroke-width="3" opacity=".6"/>
    <g fill="${c[0]}"><circle cx="24" cy="14" r="2"><animate attributeName="opacity" values="0;1;0" dur="1.8s" repeatCount="indefinite"/></circle><circle cx="98" cy="22" r="2.5"><animate attributeName="opacity" values="1;0;1" dur="2.2s" repeatCount="indefinite"/></circle></g></svg>`;
}
function itemCard(it, missing) {
  return h("div", { class: "item rar-" + it.rarity + (missing ? " missing" : ""), title: missing ? "Objet non découvert" : it.name },
    !missing && it.count > 1 ? h("span", { class: "cnt" }, "×" + it.count) : null,
    h("div", { class: "ie" }, missing ? "❔" : it.icon),
    h("b", {}, missing ? "???" : it.name),
    h("div", { class: "r" }, missing ? "À découvrir" : (it.rarityLabel || rarLabel(it.rarity))),
    !missing ? h("div", { class: "hint" }, fmtNum(it.valueGax) + " GAX") : null);
}
const RAR = { common: "Commun", rare: "Rare", epic: "Épique", legendary: "Légendaire", mythic: "Mythique" };
const rarLabel = (r) => RAR[r] || r;

async function viewVault() {
  const wrap = h("div", {});
  appShell(wrap);
  const body = h("div", {});
  wrap.append(exTabs("vault"), body);
  exLoading(body);
  let d;
  try { d = await api("/exclusive/vault"); } catch (e) { return exError(body, e, viewVault); }
  renderVault(body, d);
}

function renderVault(body, d) {
  const rarColors = Object.fromEntries(d.rarities.map((r) => [r.id, r.color]));
  const chestEls = d.chests.map((c) => {
    const btn = h("button", { class: "btn " + (c.id === "elite" ? "gold" : "primary") + " full", disabled: c.available ? null : "" },
      c.locked ? "🔒 Réservé Elite" : c.readyAt ? "Prêt à " + fmtTime(c.readyAt) : !c.affordable ? "Gemmes insuffisantes" : c.costGems ? "Ouvrir · " + c.costGems + " 💎" : "Ouvrir gratuitement");
    const el = h("div", { class: "chest card" + (c.locked ? " locked" : "") + (c.id === "elite" ? " glow-border" : "") },
      h("div", { html: chestSvg(c.id) }),
      h("h3", {}, c.name), h("p", { class: "muted", style: "margin:0;font-size:.86rem;min-height:2.6em" }, c.desc),
      h("div", { class: "odds", title: "Probabilités par rareté" }, ...d.rarities.map((r) => h("i", { style: `width:${c.odds[r.id]}%;background:${r.color}` }))),
      h("div", { class: "hint" }, d.rarities.map((r) => r.label + " " + String(c.odds[r.id]).replace(".", ",") + " %").join(" · ")),
      btn);
    btn.addEventListener("click", async () => {
      btn.disabled = true; el.classList.add("opening");
      try {
        const [r] = await Promise.all([api("/exclusive/vault/open", { method: "POST", body: { chestId: c.id } }), new Promise((ok) => setTimeout(ok, GAX.reducedMotion() ? 0 : 1000))]);
        el.classList.remove("opening");
        const it = r.item;
        GAX.celebrate({ icon: it.icon, title: (r.celebrate === "big" ? "INCROYABLE ! " : "") + it.name, text: it.rarityLabel + " · " + fmtNum(it.valueGax) + " GAX de valeur de collection" + (r.duplicate ? " · doublon ajouté" : " · nouvel objet !") + " · +" + r.xpGained + " XP", color: it.color, level: r.celebrate === "small" ? "small" : "big", cta: "Ajouter à ma collection" });
        renderVault(body, r.vault);
      } catch (e) { el.classList.remove("opening"); toast("Coffre", e.message, "err"); btn.disabled = false; }
    });
    return el;
  });
  const owned = new Map(d.collection.map((i) => [i.id, i]));
  body.replaceChildren(
    h("section", { class: "x-head card" }, h("div", { class: "xi" }, "🎁"),
      h("div", { style: "flex:1" }, h("h2", {}, "Coffre d'objets rares"), h("p", {}, "Ouvrez des coffres, découvrez des objets du commun au mythique et complétez votre collection. Les probabilités sont publiées et le tirage est réalisé côté serveur.")),
      h("div", { style: "text-align:right" }, h("div", { class: "hint" }, "Vos gemmes"), h("div", { style: "font-family:var(--display);font-size:1.6rem;font-weight:700" }, fmtNum(d.gems) + " 💎"))),
    h("div", { class: "grid cols-4", style: "margin-bottom:18px" },
      kpiBox("Coffres ouverts", fmtNum(d.stats.opens)), kpiBox("Collection", d.stats.unique + " / " + d.stats.total),
      kpiBox("Valeur de collection", fmtNum(d.stats.valueGax) + " GAX"), kpiBox("Meilleure rareté", d.stats.bestRarity ? rarLabel(d.stats.bestRarity) : "—")),
    h("div", { class: "chest-grid" }, ...chestEls),
    h("div", { class: "section-head" }, h("h3", {}, "Ma collection"), h("span", { class: "pill-virtual" }, "Objets virtuels")),
    d.collection.length
      ? h("div", { class: "item-grid" }, ...d.collection.map((i) => itemCard(i)))
      : h("div", { class: "card empty" }, h("span", { class: "ei" }, "🗝️"), h("h3", {}, "Votre collection est vide"), h("p", {}, "Ouvrez votre coffre quotidien gratuit pour obtenir votre premier objet !")),
    h("p", { class: "hint", style: "margin-top:16px" }, d.note));
  void owned;
}
function kpiBox(label, value) {
  return h("div", { class: "card kpi" }, h("div", { class: "lbl" }, label), h("div", { class: "val" }, value));
}

// ============================================================ Saison & classement
async function viewSeason() {
  const wrap = h("div", {});
  appShell(wrap);
  const body = h("div", {});
  wrap.append(exTabs("season"), body);
  exLoading(body);
  let d;
  try { d = await api("/exclusive/season"); } catch (e) { return exError(body, e, viewSeason); }
  renderSeason(body, d);
}

function renderSeason(body, d) {
  const quests = d.quests.map((q) => {
    const pct = Math.min(100, (q.progress / q.target) * 100);
    const btn = q.claimed ? h("span", { class: "badge real" }, "✓ Réclamée")
      : h("button", { class: "btn " + (q.done ? "primary" : "") + " sm", disabled: q.done ? null : "" }, q.done ? "Réclamer" : q.progress + " / " + q.target);
    if (!q.claimed && q.done) btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        const r = await api("/exclusive/season/claim", { method: "POST", body: { questId: q.id } });
        GAX.celebrate({ icon: q.icon, title: "Quête accomplie !", text: "« " + q.title + " » · +" + r.reward.sp + " points de saison · +" + r.reward.gems + " 💎 · +" + r.reward.xp + " XP", level: "big", cta: "Continuer" });
        renderSeason(body, r.status);
      } catch (e) { toast("Quête", e.message, "err"); btn.disabled = false; }
    });
    return h("div", { class: "quest card" + (q.claimed ? " claimed" : "") },
      h("div", { class: "qi" }, q.icon),
      h("div", {}, h("b", {}, q.title), h("div", { class: "muted", style: "font-size:.86rem" }, q.desc),
        h("div", { class: "bar" }, h("i", { style: "width:" + pct + "%" })),
        h("div", { class: "rw" }, "+" + q.reward.sp + " pts · +" + q.reward.gems + " 💎 · +" + q.reward.xp + " XP")),
      btn);
  });
  const lb = d.leaderboard;
  const medal = (r) => (r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : "#" + r);
  const board = lb.top.length
    ? h("table", { class: "lb" }, h("tbody", {}, ...lb.top.map((r) => h("tr", { class: r.me ? "me" : "" },
        h("td", {}, h("span", { class: "medal" }, medal(r.rank))),
        h("td", {}, h("b", {}, r.username), r.elite ? h("span", { class: "badge elite", style: "margin-left:8px" }, "ELITE") : null, h("div", { class: "hint" }, "Niveau " + r.level)),
        h("td", {}, fmtNum(r.points) + " pts")))))
    : h("div", { class: "empty" }, h("span", { class: "ei" }, "🏁"), h("h3", {}, "Le classement vous attend"), h("p", {}, "Aucun joueur n'a encore marqué de points cette saison. Terminez une quête pour prendre la tête !"));
  body.replaceChildren(
    h("section", { class: "x-head card" }, h("div", { class: "xi" }, "🏆"),
      h("div", { style: "flex:1" }, h("h2", {}, d.season.name), h("p", {}, "Des quêtes basées sur vos vraies actions dans GAX. Chaque quête rapporte des points de saison pour grimper au classement" + (d.elite ? " — bonus Elite +25 % de gemmes actif." : "."))),
      h("div", { style: "text-align:right" }, h("div", { class: "hint" }, "Fin dans"), h("div", { style: "font-family:var(--display);font-size:1.6rem;font-weight:700" }, d.season.daysLeft + " j"))),
    h("div", { class: "grid cols-4", style: "margin-bottom:18px" },
      kpiBox("Points de saison", fmtNum(d.points)), kpiBox("Quêtes terminées", d.completed + " / " + d.quests.length),
      kpiBox("Mon rang", lb.me && lb.me.rank ? "#" + lb.me.rank : "—"), kpiBox("Joueurs classés", fmtNum(lb.players))),
    h("div", { class: "grid cols-2", style: "align-items:start" },
      h("div", {}, h("div", { class: "section-head", style: "margin-top:0" }, h("h3", {}, "Quêtes de saison")), h("div", { class: "quest-list" }, ...quests)),
      h("div", { class: "card" }, h("div", { class: "section-head", style: "margin-top:0" }, h("h3", {}, "Classement"), h("span", { class: "hint" }, "Joueurs inscrits uniquement")), board)),
    h("p", { class: "hint", style: "margin-top:16px" }, "Points de saison et gemmes virtuels, sans valeur monétaire."));
}

// ============================================================ Profil joueur + estimation d'inventaire
async function viewPlayer() {
  const wrap = h("div", {});
  appShell(wrap);
  const body = h("div", {});
  wrap.append(exTabs("player"), body);
  exLoading(body);
  let p, v;
  try { [p, v] = await Promise.all([api("/exclusive/profile"), api("/exclusive/valuation")]); } catch (e) { return exError(body, e, viewPlayer); }
  const pct = Math.round((p.intoLevel / p.outOfLevel) * 100);
  const totalEl = h("div", { class: "val-total grad-text" }, fmtUsd(0));
  const row = (label, value, src) => h("tr", {}, h("td", {}, label), h("td", {}, src ? h("span", { class: "src " + src }, src === "real" ? "COURS RÉEL" : "VIRTUEL") : ""), h("td", { style: "text-align:right", class: "mono" }, value));
  body.replaceChildren(
    h("section", { class: "player-card card glow-border" },
      h("div", { class: "pav" + (p.elite ? " elite" : "") }, (p.username || "?")[0].toUpperCase()),
      h("div", {},
        h("div", { style: "display:flex;gap:10px;align-items:center;flex-wrap:wrap" }, h("h2", { style: "margin:0;font-size:1.7rem" }, p.username), p.elite ? h("span", { class: "badge elite" }, "👑 ELITE") : null, h("span", { class: "badge" }, p.title)),
        h("div", { class: "muted", style: "margin-top:4px" }, "Niveau " + p.level + " · membre depuis le " + fmtDate(p.memberSince) + (p.nextTitle ? " · prochain titre « " + p.nextTitle.title + " » au niveau " + p.nextTitle.level : "")),
        h("div", { class: "xpbar", title: p.intoLevel + " / " + p.outOfLevel + " XP" }, h("i", { style: "width:0%" })),
        h("div", { class: "hint", style: "margin-top:4px" }, p.intoLevel + " / " + p.outOfLevel + " XP vers le niveau " + (p.level + 1)))),
    h("div", { class: "grid cols-4", style: "margin:18px 0" },
      kpiBox("Badges", p.badgesEarned + " / " + p.badges.length), kpiBox("Collection", p.stats.collectionUnique + " / " + p.stats.collectionTotal),
      kpiBox("Points de saison", fmtNum(p.stats.seasonPoints) + (p.stats.seasonRank ? " · #" + p.stats.seasonRank : "")), kpiBox("Série quotidienne", p.stats.streak + " 🔥")),
    h("div", { class: "section-head" }, h("h3", {}, "Badges")),
    h("div", { class: "badge-grid" }, ...p.badges.map((b) => h("div", { class: "bdg card" + (b.earned ? " earned" : ""), title: b.earned ? "Obtenu" : "À débloquer" }, h("span", { class: "bi" }, b.icon), h("b", {}, b.name), h("span", {}, b.desc)))),
    h("div", { class: "section-head" }, h("h3", {}, "Estimation de la valeur de mon inventaire")),
    h("div", { class: "grid cols-2", style: "align-items:start" },
      h("div", { class: "card" },
        h("div", { class: "hint" }, "Valeur totale estimée"), totalEl,
        v.change ? h("div", { style: "color:" + (v.change.usd >= 0 ? "var(--ok)" : "var(--danger)") }, (v.change.usd >= 0 ? "▲ " : "▼ ") + fmtUsd(Math.abs(v.change.usd)) + (v.change.pct != null ? " (" + v.change.pct + " %)" : "") + " depuis le " + new Date(v.change.since).toLocaleDateString("fr-FR")) : h("div", { class: "hint" }, "Revenez demain pour suivre l'évolution."),
        h("div", { style: "display:flex;gap:10px;flex-wrap:wrap;margin-top:12px" },
          h("span", { class: "src real" }, "Au cours réel : " + fmtUsd(v.realPricedUsd)), h("span", { class: "src virtual" }, "Virtuel : " + fmtUsd(v.virtualUsd))),
        v.history.length > 1 ? h("div", { html: sparkline(v.history.map((x) => x.totalUsd), "#8b5cf6"), style: "margin-top:12px" }) : null,
        h("p", { class: "hint", style: "margin-top:12px" }, v.note)),
      h("div", { class: "card" },
        (v.crypto.length || v.games.length || v.collection.items)
          ? h("table", { class: "table" }, h("tbody", {},
              ...v.crypto.map((c) => row(c.symbol + " · " + fmtNum(c.amount), fmtUsd(c.usd), c.source)),
              ...v.games.map((g) => row("🎮 " + g.name, fmtUsd(g.usd), "virtual")),
              v.collection.items ? row("🎁 Collection (" + v.collection.items + " objets · " + fmtNum(v.collection.gax) + " GAX)", fmtUsd(v.collection.usd), "virtual") : null))
          : h("div", { class: "empty" }, h("span", { class: "ei" }, "📦"), h("h3", {}, "Inventaire vide"), h("p", {}, "Réclamez votre coffre de bienvenue dans Récompenses pour commencer."), h("a", { href: "#/rewards", class: "btn sm primary" }, "Aller aux récompenses")))));
  requestAnimationFrame(() => { const bar = $(".xpbar i", body); if (bar) bar.style.width = pct + "%"; });
  GAX.countUp(totalEl, v.totalUsd, { format: (x) => fmtUsd(x), duration: 1600 });
}
