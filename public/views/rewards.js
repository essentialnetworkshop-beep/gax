// ============================================================
// Récompenses : quotidien (streak), roue, battle pass, minage
// ============================================================
function buildWheelSvg(prizes) {
  const n = prizes.length, seg = 360 / n;
  const size = 240, c = size / 2, r = c - 4;
  let paths = "";
  for (let i = 0; i < n; i++) {
    const a0 = (-90 + i * seg) * Math.PI / 180;
    const a1 = (-90 + (i + 1) * seg) * Math.PI / 180;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0);
    const x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    const am = (-90 + (i + 0.5) * seg) * Math.PI / 180;
    const lx = c + r * 0.62 * Math.cos(am), ly = c + r * 0.62 * Math.sin(am);
    paths += `<path d="M ${c} ${c} L ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z" fill="${prizes[i].color}" opacity=".9"/>`;
    paths += `<text class="lbl" x="${lx.toFixed(1)}" y="${(ly + 3).toFixed(1)}" text-anchor="middle" transform="rotate(${i * seg} ${lx.toFixed(1)} ${ly.toFixed(1)})">${prizes[i].label}</text>`;
  }
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="wheel-seg" id="gax-wheel">${paths}</svg>`;
}

async function viewRewards() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:240px" }));
  let d;
  try { d = await api("/rewards/summary"); }
  catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0]?.remove();

  // ---------- Héro niveau / XP / gemmes ----------
  const xpPct = Math.min(100, Math.round((d.intoLevel / d.outOfLevel) * 100));
  wrap.append(
    h("div", { class: "rewards-hero" },
      h("div", { style: "display:grid;grid-template-columns:140px 1fr;gap:20px;align-items:center;position:relative" },
        h("div", {},
          h("div", { class: "level-ring", style: `--p:${xpPct}` },
            h("div", { class: "inner" },
              h("b", {}, "Nv " + d.level),
              h("span", {}, d.intoLevel + "/" + d.outOfLevel + " XP"))),
          h("p", { class: "hint center", style: "margin-top:8px" }, "Chaque action rapporte de l'XP : swap, ordre, sync jeu, récompenses… (démo)")),
        h("div", {},
          h("h2", {}, "Récompenses GAX"),
          h("p", { class: "muted", style: "margin:6px 0 12px;max-width:560px" }, "Un système de récompenses ultra-complet pour démarrer sans rien : quotidien, roue de chance, battle pass et minage. Tout est virtuel et crédité dans votre wallet de démonstration."),
          h("div", { class: "pill-row" },
            h("span", { class: "badge" }, "💎 " + d.gems + " gemmes"),
            h("span", { class: "badge " + (d.daily.claimable ? "ok" : "") }, d.daily.claimable ? "🎁 Quotidien prêt !" : "✅ Quotidien réclamé"),
            h("span", { class: "badge " + (d.wheel.available ? "demo" : "warn") }, d.wheel.available ? "🎡 Roue dispo" : "🎡 Roue en recharge"),
            h("span", { class: "badge " + (d.mining.claimable ? "ok" : d.mining.active ? "info" : "") }, "⛏️ " + (d.mining.claimable ? d.mining.claimable + " rig(s) prêt(s)" : d.mining.active + " rig(s) actifs")))))));

  // ---------- Coffret de démarrage (commencer sans rien) ----------
  const gift = d.starterGift;
  const giftCard = h("div", { class: "card", id: "gift-card", style: "margin-top:16px;border-color:" + (gift.claimed ? "var(--line)" : "rgba(46,230,166,.45)") },
    h("div", { class: "section-head" }, h("h3", {}, "🎀 Coffret de démarrage"), h("span", { class: "badge " + (gift.claimed ? "ok" : "demo") }, gift.claimed ? "RECLAMÉ" : "GRATUIT — À DÉCOUCHER")),
    h("div", { style: "display:flex;gap:14px;align-items:center;flex-wrap:wrap" },
      h("div", { style: "font-size:2.4rem" }, "🎁"),
      h("div", { style: "flex:1;min-width:200px" },
        h("b", {}, "Offre de bienvenue pour fructifier sans rien apporter"),
        h("p", { class: "hint" }, gift.note),
        h("div", { class: "pill-row", style: "margin-top:8px" },
          h("span", { class: "badge " + (gift.claimed ? "" : "ok") }, "🟢 " + gift.rewards.gax + " GAX"),
          h("span", { class: "badge " + (gift.claimed ? "" : "ok") }, "💎 " + gift.rewards.gems + " gemmes"),
          h("span", { class: "badge " + (gift.claimed ? "" : "ok") }, "⭐ " + gift.rewards.xp + " XP"))),
      h("div", {},
        gift.claimed
          ? h("span", { class: "badge on" }, "✓ Reçu")
          : h("button", { class: "btn primary", onclick: async () => {
              try {
                const r = await api("/rewards/gift/claim", { method: "POST" });
                confettiBurst(giftCard);
                toast("Coffre ouvert 🎀", `+${gift.rewards.gax} GAX, +${gift.rewards.gems} 💎 et +${gift.rewards.xp} XP crédités (démo).`);
                viewRewards();
              } catch (e) { toast("Coffre", e.message, "err"); }
            } }, "Ouvrir le coffre"))));
  wrap.append(giftCard);

  // ---------- Quotidien (streak) + Roue ----------
  const dayGrid = h("div", { class: "streak-days" }, ...[1, 2, 3, 4, 5, 6, 7].map((i) =>
    h("div", { class: "day " + (i <= d.daily.streak ? "on" : "") + (i === d.daily.streak + 1 ? " today" : "") },
      h("div", { class: "fire" }, i <= d.daily.streak ? "🔥" : "·"),
      "J" + i)));
  const dailyCard = h("div", { class: "card", id: "daily-card" },
    h("div", { class: "section-head" }, h("h3", {}, "🎁 Récompense quotidienne"), h("span", { class: "badge " + (d.daily.claimable ? "ok" : "") }, "STREAK " + d.daily.streak)),
    dayGrid,
    h("p", { class: "hint" }, "Retournez chaque jour pour faire grimper votre série : +5 GAX / jour (jusqu'à 55 GAX à 7 jours) + gemmes bonus."),
    h("div", { class: "row", style: "margin-top:10px" },
      h("div", { style: "flex:0 0 auto" }, h("button", { class: "btn primary full", id: "daily-btn", disabled: d.daily.claimable ? undefined : "", onclick: async () => {
        try {
          const r = await api("/rewards/daily", { method: "POST" });
          confettiBurst(dailyCard);
          toast("Streak ×" + r.daily.streak + " !", `+${r.daily.rewardGax} GAX et +${r.daily.rewardGems} gemmes (démo).`);
          viewRewards();
        } catch (e) { toast("Quotidien", e.message, "err"); }
      } }, d.daily.claimable ? `Réclamer +${d.daily.rewardGax} GAX` : "Déjà réclamé aujourd'hui")),
      h("div", { style: "display:flex;align-items:flex-end" }, h("span", { class: "hint" }, "Le compteur se réinitialise si vous manquez 24 h."))));
  wrap.append(dailyCard);

  // Roue de chance
  const wheelWrap = h("div", { class: "card center" },
    h("div", { class: "section-head", style: "justify-content:center" }, h("h3", {}, "🎡 Roue de chance"), h("span", { class: "badge demo" }, "COOLDOWN 15 MIN")),
    h("div", { class: "wheel-wrap" },
      h("div", { class: "wheel-needle" }),
      h("div", { html: buildWheelSvg(d.wheel.prizes) }),
      h("div", { class: "wheel-hub" }, h("span", {}, "🎯"))),
    h("button", { class: "btn cyan spin-btn", id: "spin-btn", disabled: d.wheel.available ? undefined : "", onclick: async () => {
      const btn = $("#spin-btn");
      const svg = $("#gax-wheel");
      if (!d.wheel.available) {
        btn.classList.add("shake");
        setTimeout(() => btn.classList.remove("shake"), 500);
        const min = Math.ceil((new Date(d.wheel.cooldownEndsAt).getTime() - Date.now()) / 60000);
        toast("Roue en recharge", min + " min restantes avant le prochain tirage (démo).", "warn");
        return;
      }
      btn.disabled = true;
      btn.textContent = "Rotation…";
      const r = await api("/rewards/wheel/spin", { method: "POST" }).catch((e) => { toast("Roue", e.message, "err"); btn.disabled = false; btn.textContent = "Lancer la roue"; return null; });
      if (r) {
        const target = 5 * 360 + (360 - r.angle - 22.5) - 180; // aligne l'aiguille sur la tranche gagnante
        svg.style.transform = `rotate(${target}deg)`;
        svg.classList.add("mine-glow");
        setTimeout(() => {
          confettiBurst(wheelWrap);
          const box = h("div", { class: "wheel-result pop" }, r.prize.label, h("small", {}, "Gagné et crédité (" + (r.prize.gax ? r.prize.gax + " GAX · " : "") + (r.prize.gems ? r.prize.gems + " gemmes · " : "") + r.prize.xp + " XP) — démo"));
          wheelWrap.after(box);
          toast("Roue : " + r.prize.label, "Récompense créditée (démo).");
          viewRewards();
        }, 4300);
      }
    } }, d.wheel.available ? "Lancer la roue" : "En recharge…"),
    d.wheel.available ? null : h("p", { class: "hint" }, "Rejouable dans " + Math.max(1, Math.ceil((new Date(d.wheel.cooldownEndsAt).getTime() - Date.now()) / 60000)) + " min — 8 prix pondérés, jusqu'à 500 GAX !"));
  wrap.append(wheelWrap);

  // ---------- Battle pass ----------
  const bp = d.battlepass;
  const bpBanner = h("div", { class: "bp-premium-banner" + (bp.premium ? " on" : "") },
    h("div", {}, h("b", {}, bp.premium ? "👑 Premium actif — piste or débloquée" : "👑 Battle pass PREMIUM"),
      h("div", { class: "hint" }, bp.premium ? "Toutes les récompenses premium sont réclamables." : "Débloquez la piste premium : +160 à +1200 GAX par palier, +30 à +130 gemmes, et le titre « Gardien de GAX » au palier 12.")),
    bp.premium
      ? h("button", { class: "btn ghost sm", onclick: () => viewRewards() }, "Actif")
      : h("div", { style: "display:flex;gap:8px" },
          h("button", { class: "btn sm", onclick: async () => { try { await api("/rewards/battlepass/premium", { method: "POST", body: { payWith: "gax" } }); toast("Premium débloqué !", "Piste or ouverte (démo)."); viewRewards(); } catch (e) { toast("Premium", e.message, "err"); } } }, "300 GAX"),
          h("button", { class: "btn sm", onclick: async () => { try { await api("/rewards/battlepass/premium", { method: "POST", body: { payWith: "gems" } }); toast("Premium débloqué !", "Piste or ouverte via gemmes (démo)."); viewRewards(); } catch (e) { toast("Premium", e.message, "err"); } } }, "500 💎")));
  const bpCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "🎖 Battle pass"), h("span", { class: "badge" }, "NIVEAU " + bp.level), h("span", { class: "badge " + (bp.premium ? "on" : "") }, bp.premium ? "PREMIUM" : "GRATUIT")),
    bpBanner,
    h("div", { class: "bp-track" }, ...bp.tiers.map((t) => {
      const cls = "bp-tier " + (t.unlocked ? "unlocked" : "locked");
      const freeBtn = t.free.claimed ? h("span", { class: "hint" }, "✓ réclamé") : (t.unlocked ? h("button", { class: "btn sm full", onclick: () => claimTier(t.tier, "free") }, "Réclamer") : h("span", { class: "hint" }, "Nv " + (t.tier + 1) + " requis"));
      const premBtn = !bp.premium ? h("span", { class: "hint" }, "verrouillé 👑") : (t.premium.claimed ? h("span", { class: "hint" }, "✓ réclamé") : (t.unlocked ? h("button", { class: "btn primary sm full", onclick: () => claimTier(t.tier, "premium") }, "Réclamer") : h("span", { class: "hint" }, "Nv " + (t.tier + 1))));
      const isFinal = t.tier === bp.tiers.length - 1;
      return h("div", { class: cls },
        h("div", { class: "num" }, "T" + (t.tier + 1)),
        h("div", { class: "tr" }, "GRATUIT"),
        h("div", { class: "row-reward" }, h("span", {}, "GAX"), h("span", { class: "v" }, t.free.gax)),
        h("div", { class: "row-reward" }, h("span", {}, "💎"), h("span", { class: "v" }, t.free.gems)),
        h("div", { class: "claim" }, freeBtn),
        h("div", { style: "margin-top:10px;padding-top:8px;border-top:1px dashed var(--line-2)" },
          h("div", { class: "tr prem" }, isFinal ? "👑 PRIME FINALE" : "PREMIUM"),
          h("div", { class: "row-reward" }, h("span", {}, "GAX"), h("span", { class: "v" }, t.premium.gax + (isFinal ? " + titre" : 0))),
          h("div", { class: "row-reward" }, h("span", {}, "💎"), h("span", { class: "v" }, t.premium.gems)),
          h("div", { class: "claim" }, premBtn)));
    })));
  wrap.append(bpCard);

  // ---------- Minage ----------
  const mine = d.mining;
  const rigsGrid = h("div", { class: "grid cols-3" }, ...mine.rigTypes.map((rig) => {
    const afford = (d.gems || 0) >= rig.costGems;
    const slots = mine.slotsLeft > 0;
    const btnLabel = !slots ? "Slots pleins" : !afford ? "Pas assez de 💎" : "Lancer le minage";
    const startBtn = h("button", { class: "btn sm full", disabled: (!afford || !slots) ? "" : "", onclick: async () => {
      try {
        const r = await api("/rewards/mining/start", { method: "POST", body: { rigId: rig.id } });
        toast("Rig " + rig.name + " en route ⛏️", "Production de " + r.totalPerSec + " GAX pendant ~10 min (démo).");
        viewRewards();
      } catch (e) { toast("Minage", e.message, "err"); }
    } }, btnLabel);
    return h("div", { class: "rig-card" + (afford && slots ? "" : " locked") },
      h("div", { style: "display:flex;justify-content:space-between" }, h("b", {}, rig.name), h("span", { class: "pwr" }, rig.powerPerSec + " GAX/s")),
      h("p", { class: "hint" }, rig.costGems ? "Coût : " + rig.costGems + " 💎" : "Gratuit (rig de départ)"),
      startBtn);
  }));

  // Rigs en cours
  const activeRigs = mine.miners.filter((m) => !m.done || m.claimable);
  let activeBlock;
  if (activeRigs.length) {
    const minersCol = activeRigs.map((m) => minerRow(m, mine.rigTypes));
    activeBlock = h("div", { style: "margin-top:14px" }, h("h4", { style: "margin-bottom:8px" }, "Vos rigs"), ...minersCol);
  } else {
    activeBlock = h("p", { class: "hint" }, "Aucun rig en cours — lancez-en un ci-dessus : la barre avance en direct et vous récupérez le GAX au bout (~10 min, démo).");
  }

  const claimAllBtn = mine.claimable
    ? h("button", { class: "btn full", style: "margin-top:10px", onclick: async () => {
        try { const r = await api("/rewards/mining/claim", { method: "POST" }); confettiBurst(mineCard); toast("Minage réclamé", "+" + r.gax + " GAX et +" + r.gems + " gemmes (démo)."); viewRewards(); }
        catch (e) { toast("Minage", e.message, "err"); }
      } }, `Réclamer tous les gains (${mine.claimable} rig(s))`)
    : null;

  const mineCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "⛏️ Miner du GAX"), h("span", { class: "badge" }, mine.active + "/3 RIGS ACTIFS"), h("span", { class: "badge demo" }, mine.totalPerSec + " GAX/s")),
    rigsGrid,
    activeBlock,
    claimAllBtn);
  wrap.append(mineCard);

  function minerRow(m, rigTypes) {
    const rig = rigTypes.find((r) => r.id === m.type) || rigTypes[0];
    const headRow = h("div", { style: "display:flex;justify-content:space-between;align-items:center" },
      h("b", {}, "⚡ " + rig.name + (m.boost ? " (boost ×2)" : "")),
      h("span", { class: "hint" }, m.done ? "✓ Terminé" : m.progress + "%"));
    const bar = h("div", { class: "mine-bar" }, h("div", { class: "fill", style: "width:" + m.progress + "%" }));
    const claimOne = (m.done && !m.claimed)
      ? h("button", { class: "btn primary sm", onclick: async () => {
          try { const r = await api("/rewards/mining/claim", { method: "POST" }); confettiBurst(mineCard); toast("Minage réclamé", "Gains crédités dans votre wallet (démo)."); viewRewards(); }
          catch (e) { toast("Minage", e.message, "err"); }
        } }, "Réclamer")
      : null;
    const footRow = h("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-top:8px" },
      h("span", { class: "hint" }, "Gain total : " + m.total.toFixed(2) + " GAX + 25 💎" + (m.claimed ? " (réclamé)" : "")),
      claimOne);
    return h("div", { class: "rig-card active mine-glow", style: "margin-bottom:10px" }, headRow, bar, footRow);
  }

  // Rafraîchit les barres de minage toutes les 2 s (barres « vivantes »)
  addLive(2000, async () => {
    try {
      const m = await api("/rewards/summary");
      $$(".mine-bar .fill", wrap).forEach((f, i) => {
        const miner = m.mining.miners[i];
        if (miner) f.style.width = miner.progress + "%";
      });
    } catch {}
  });

  async function claimTier(tier, track) {
    try {
      confettiBurst(bpCard);
      await api("/rewards/battlepass/claim", { method: "POST", body: { tier, track } });
      toast("Palier " + (tier + 1) + " (" + track + ")", "Récompenses créditées (démo).");
      viewRewards();
    } catch (e) { toast("Battle pass", e.message, "err"); }
  }
}

function confettiBurst(anchor) {
  const host = anchor.parentElement || anchor;
  const layer = h("div", { class: "confetti" });
  host.style.position = host.style.position || "relative";
  const colors = ["#2ee6a6", "#37d3ff", "#ffd54a", "#a78bfa", "#ff5d6c"];
  for (let i = 0; i < 26; i++) {
    const s = document.createElement("span");
    s.style.left = (10 + Math.random() * 80) + "%";
    s.style.top = "30%";
    s.style.background = colors[i % colors.length];
    s.style.animationDelay = (Math.random() * 0.4) + "s";
    layer.append(s);
  }
  host.append(layer);
  setTimeout(() => layer.remove(), 2000);
}
