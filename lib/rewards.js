"use strict";
// GAX — Service de récompenses (mode virtuel).
//  - XP et niveaux : toute action gagnante rapporte de l'XP.
//  - Battle pass : 12 paliers libres + piste premium, réclamables progressivement.
//  - Récompense quotidienne : streak (série de jours) avec bonus croissant.
//  - Roue de chance : tirage pondéré avec cooldown de 15 min (virtuel).
//  - Minage : 3 rigs mode virtuel maximum, production au fil de l'eau, bonus payant en gemmes.
//  Les gemmes et le GAX crédité sont de la monnaie virtuelle.
const { now } = require("./util");

const GAX = "GAX";
const XP_PER_LEVEL = 500;
const PASS_TIERS = 12;
const WHEEL_COOLDOWN_MS = 15 * 60 * 1000;
const MINE_DURATION_MS = 10 * 60 * 1000; // mode virtuel : 10 minutes par session de minage
const RIG_TYPES = [
  { id: "eco", name: "Rig Éco", powerPerSec: 0.2, costGems: 0 },
  { id: "pro", name: "Rig Pro", powerPerSec: 0.5, costGems: 100 },
  { id: "turbine", name: "Rig Turbine", powerPerSec: 1.2, costGems: 250 },
];

// Prix pondérés de la roue (probabilité relative sur 1000)
const WHEEL_PRIZES = [
  { label: "10 GAX", gax: 10, gems: 0, xp: 10, weight: 300, color: "#2ee6a6" },
  { label: "20 gemmes", gax: 0, gems: 20, xp: 10, weight: 200, color: "#37d3ff" },
  { label: "25 GAX", gax: 25, gems: 0, xp: 15, weight: 180, color: "#2ee6a6" },
  { label: "50 XP", gax: 0, gems: 5, xp: 50, weight: 140, color: "#a78bfa" },
  { label: "50 GAX", gax: 50, gems: 10, xp: 20, weight: 100, color: "#2ee6a6" },
  { label: "100 gemmes", gax: 0, gems: 100, xp: 30, weight: 45, color: "#ffb03a" },
  { label: "100 GAX", gax: 100, gems: 25, xp: 40, weight: 20, color: "#ff5d6c" },
  { label: "500 GAX !", gax: 500, gems: 100, xp: 100, weight: 15, color: "#ffb03a" },
];

class RewardsService {
  constructor(db, wallet) {
    this.db = db;
    this.wallet = wallet;
  }

  // ---------- État utilisateur ----------
  state(userId) {
    const u = this.db.get("users", userId) || {};
    return {
      userId,
      xp: u.xp || 0,
      gems: u.gems || 0,
      level: Math.floor((u.xp || 0) / XP_PER_LEVEL) + 1,
      intoLevel: (u.xp || 0) % XP_PER_LEVEL,
      outOfLevel: XP_PER_LEVEL,
      daily: u.daily || { streak: 0, lastDay: null, lastClaimAt: null },
      wheel: u.wheel || { lastSpinAt: null },
      miners: u.miners || [],
      battlepass: u.battlepass || { premium: false, premiumAt: null, claimedFree: {}, claimedPremium: {} },
      starterGiftClaimed: !!u.starterGiftClaimedAt,
      todayGax: 0,
    };
  }

  // ---------- Coffret de démarrage (pour commencer sans rien) ----------
  starterGiftStatus(userId) {
    const u = this.db.get("users", userId) || {};
    return {
      claimed: !!u.starterGiftClaimedAt,
      rewards: { gax: 500, gems: 200, xp: 100 },
      note: "Coffre offert à l'inscription — pour fructifier sans rien apporter (virtuel).",
      demo: true,
    };
  }

  claimStarterGift(userId) {
    const u = this.db.get("users", userId) || {};
    if (u.starterGiftClaimedAt) throw { code: "already", status: 409, message: "Coffre de démarrage déjà réclamé." };
    this.db.patch("users", userId, { starterGiftClaimedAt: now() });
    this.db.insert("events", { userId, type: "rewards.gift", detail: "Coffre de démarrage réclamé (virtuel)." });
    this.db.insert("notifications", {
      userId, type: "rewards", title: "Coffre de démarrage 🎀",
      body: "+500 GAX, +200 gemmes et +100 XP offerts pour commencer (virtuel).", demo: true, read: false,
    });
    return this.grant(userId, { gax: 500, gems: 200, xp: 100, reason: "Coffre de démarrage" });
  }

  grant(userId, { gax = 0, gems = 0, xp = 0, reason = "" } = {}) {
    const u = this.db.patch("users", userId, {});
    const base = { xp: u.xp || 0, gems: u.gems || 0 };
    const changes = { xp: base.xp + xp, gems: base.gems + gems };
    if (gax > 0) {
      const credited = this.creditGax(userId, gax, reason);
      changes.pendingGax = (u.pendingGax || 0) + (credited ? 0 : gax);
    }
    this.db.patch("users", userId, changes);
    this.db.insert("events", { userId, type: "rewards.grant", detail: `${reason} (+${gax} GAX, +${gems} gemmes, +${xp} XP) — virtuel.` });
    return { ...this.state(userId) };
  }

  creditGax(userId, amount, reason) {
    const wallets = this.wallet.walletsOf(userId);
    if (!wallets.length) return false;
    const w = wallets[0];
    this.wallet.adjust(userId, w.id, GAX, amount, amount * 0.42);
    this.wallet.recordTransaction(userId, w.id, {
      type: "rewards", symbol: GAX, amount, usd: +(amount * 0.42).toFixed(2),
      direction: "in", status: "confirmed", note: reason || "Récompense GAX (virtuel).",
    });
    return true;
  }

  // ---------- Quotidien (streak) ----------
  dailyStatus(userId) {
    const s = this.state(userId);
    const today = new Date().toISOString().slice(0, 10);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let streak = s.daily.streak || 0;
    let claimable = false;
    if (s.daily.lastDay === today) claimable = false;
    else {
      streak = s.daily.lastDay === yesterday ? streak + 1 : 1;
      claimable = true;
    }
    const cap = Math.min(streak, 7);
    const rewardGax = 20 + cap * 5; // 25..55 GAX selon la série
    return { claimable, streak, nextStreak: streak, rewardGax, rewardGems: cap, xp: 25, today, lastClaimAt: s.daily.lastClaimAt };
  }

  claimDaily(userId) {
    const st = this.dailyStatus(userId);
    if (!st.claimable) throw { code: "already_claimed", status: 409, message: "Déjà réclamé aujourd'hui. Reviens demain !" };
    this.db.patch("users", userId, {
      daily: { streak: st.nextStreak, lastDay: st.today, lastClaimAt: now() },
    });
    this.db.insert("notifications", {
      userId, type: "rewards", title: `Récompense quotidienne ×${st.nextStreak} 🔥`,
      body: `+${st.rewardGax} GAX et +${st.rewardGems} gemmes (streak ${st.nextStreak} jour${st.nextStreak > 1 ? "s" : ""}) (virtuel).`,
      demo: true, read: false,
    });
    return this.grant(userId, { gax: st.rewardGax, gems: st.rewardGems, xp: st.xp, reason: `Quotidien streak ${st.nextStreak}` });
  }

  // ---------- Roue de chance ----------
  wheelStatus(userId) {
    const s = this.state(userId);
    const endsAt = s.wheel.lastSpinAt ? new Date(s.wheel.lastSpinAt).getTime() + WHEEL_COOLDOWN_MS : 0;
    const available = Date.now() >= endsAt;
    return { available, cooldownEndsAt: available ? null : new Date(endsAt).toISOString(), prizes: WHEEL_PRIZES, demo: true };
  }

  spinWheel(userId) {
    const st = this.wheelStatus(userId);
    if (!st.available) throw { code: "cooldown", status: 409, message: `La roue recharge : ${Math.ceil((st.cooldownEndsAt && new Date(st.cooldownEndsAt).getTime() - Date.now()) / 60000)} min restantes.` };
    const total = WHEEL_PRIZES.reduce((a, p) => a + p.weight, 0);
    let r = Math.random() * total;
    let prize = WHEEL_PRIZES[0];
    for (const p of WHEEL_PRIZES) { r -= p.weight; if (r <= 0) { prize = p; break; } }
    const index = WHEEL_PRIZES.indexOf(prize);
    const angle = 360 - index * (360 / WHEEL_PRIZES.length) - 22.5; // centre de la tranche (8 segments)
    this.db.patch("users", userId, { wheel: { lastSpinAt: now() } });
    this.db.insert("events", { userId, type: "rewards.wheel", detail: `Roue : ${prize.label} (virtuel).` });
    this.db.insert("notifications", {
      userId, type: "rewards", title: "Roue de chance 🎡",
      body: `Vous avez remporté : ${prize.label}  ! (virtuel)`, demo: true, read: false,
    });
    const after = this.grant(userId, { gax: prize.gax, gems: prize.gems, xp: prize.xp, reason: `Roue : ${prize.label}` });
    return { prize, index, angle, after, demo: true };
  }

  // ---------- Battle pass ----------
  battlepassStatus(userId) {
    const s = this.state(userId);
    const bp = s.battlepass;
    const tiers = [];
    for (let i = 0; i < PASS_TIERS; i++) {
      const unlocked = s.level >= i + 1;
      tiers.push({
        tier: i,
        unlocked,
        free: { gax: 15 * (i + 1), gems: 10 + 5 * i, claimed: !!bp.claimedFree[i] },
        premium: { gax: 40 * (i + 1), gems: 30 + 10 * i, claimed: !!bp.claimedPremium[i], title: i === PASS_TIERS - 1 ? "Gardien de GAX" : null },
      });
    }
    const highestUnlocked = tiers.filter((t) => t.unlocked).length - 1;
    return {
      tiers,
      highestUnlocked: Math.max(0, highestUnlocked),
      premium: bp.premium,
      level: s.level,
      xp: s.xp,
      intoLevel: s.intoLevel,
      outOfLevel: s.outOfLevel,
    };
  }

  claimTier(userId, tier, track) {
    const s = this.state(userId);
    const bp = s.battlepass;
    if (tier < 0 || tier >= PASS_TIERS) throw { code: "bad_tier", status: 400, message: "Palier invalide." };
    if (s.level < tier + 1) throw { code: "locked", status: 403, message: `Palier ${tier + 1} verrouillé (niveau ${tier + 1} requis).` };
    if (track === "premium" && !bp.premium) throw { code: "premium_locked", status: 403, message: "Piste premium verrouillée." };
    const key = track === "premium" ? "claimedPremium" : "claimedFree";
    if (bp[key][tier]) throw { code: "already", status: 409, message: "Palier déjà réclamé." };
    const t = tier;
    const reward = track === "premium"
      ? { gax: 40 * (t + 1), gems: 30 + 10 * t }
      : { gax: 15 * (t + 1), gems: 10 + 5 * t };
    this.db.patch("users", userId, { battlepass: { ...bp, [key]: { ...bp[key], [tier]: now() } } });
    this.db.insert("notifications", {
      userId, type: "rewards", title: `Battle pass — palier ${tier + 1} (${track})`,
      body: `+${reward.gax} GAX et +${reward.gems} gemmes (virtuel).`, demo: true, read: false,
    });
    return this.grant(userId, { ...reward, xp: 20, reason: `Battle pass ${tier + 1} (${track})` });
  }

  unlockPremium(userId, payWith = "gax") {
    const s = this.state(userId);
    if (s.battlepass.premium) throw { code: "already_premium", status: 409, message: "Premium déjà débloqué." };
    if (payWith === "gems") {
      if ((s.gems || 0) < 500) throw { code: "insufficient", status: 400, message: "500 gemmes requises." };
      this.db.patch("users", userId, { gems: s.gems - 500 });
    } else {
      const credited = this.creditGaxToWallet(userId, -300); // débit de 300 GAX
      if (!credited) throw { code: "insufficient", status: 400, message: "300 GAX requis (solde insuffisant)." };
    }
    this.db.patch("users", userId, { battlepass: { ...s.battlepass, premium: true, premiumAt: now() } });
    this.db.insert("events", { userId, type: "rewards.bp_premium", detail: `Premium débloqué via ${payWith} (virtuel).` });
    this.db.insert("notifications", { userId, type: "rewards", title: "Battle pass PREMIUM débloqué 👑", body: "La piste premium est ouverte (virtuel).", demo: true, read: false });
    return { ok: true };
  }

  creditGaxToWallet(userId, delta) {
    const wallets = this.wallet.walletsOf(userId);
    if (!wallets.length) return false;
    const w = wallets[0];
    const bal = w.balances[GAX] || { amount: 0 };
    if (delta < 0 && bal.amount < Math.abs(delta)) return false;
    this.wallet.adjust(userId, w.id, GAX, delta, delta * 0.42);
    return true;
  }

  // ---------- Minage (virtuel) ----------
  miningStatus(userId) {
    const s = this.state(userId);
    const miners = (s.miners || []).map((m) => {
      const done = m.startedAt + MINE_DURATION_MS <= Date.now();
      const progress = Math.min(100, Math.round(((Date.now() - m.startedAt) / MINE_DURATION_MS) * 100));
      const yieldNow = RIG_TYPES.find((r) => r.id === m.type);
      const total = (yieldNow ? yieldNow.powerPerSec : 0.2) * (MINE_DURATION_MS / 1000) * (m.boost ? 2 : 1);
      return { ...m, done, progress, total, perSec: yieldNow ? yieldNow.powerPerSec : 0.2, claimable: done };
    });
    const active = miners.filter((m) => !m.done).length;
    const claimable = miners.filter((m) => m.done).length;
    const totalPerSec = miners.filter((m) => !m.done).reduce((a, m) => a + m.perSec * (m.boost ? 2 : 1), 0);
    return { miners, active, claimable, totalPerSec, slotsLeft: 3 - active, rigTypes: RIG_TYPES, demo: true };
  }

  startMining(userId, rigId) {
    const st = this.miningStatus(userId);
    if (st.slotsLeft <= 0) throw { code: "no_slots", status: 400, message: "3 rigs maximum en parallèle." };
    const rig = RIG_TYPES.find((r) => r.id === rigId) || RIG_TYPES[0];
    const s = this.state(userId);
    if ((s.gems || 0) < rig.costGems) throw { code: "insufficient_gems", status: 400, message: `${rig.name} coûte ${rig.costGems} gemmes (vous en avez ${s.gems || 0}).` };
    const changes = { gems: (s.gems || 0) - rig.costGems };
    changes.miners = [...(s.miners || []), { id: `m_${Date.now()}_${Math.floor(Math.random() * 1e5)}`, type: rig.id, startedAt: Date.now(), boost: false, claimed: false }];
    this.db.patch("users", userId, changes);
    this.db.insert("notifications", { userId, type: "rewards", title: "Minage lancé ⛏️", body: `${rig.name} tourne (10 min — virtuel, ${rig.powerPerSec} GAX/s).`, demo: true, read: false });
    return this.miningStatus(userId);
  }

  boostMining(userId, minerId) {
    const s = this.state(userId);
    if ((s.gems || 0) < 100) throw { code: "insufficient_gems", status: 400, message: "100 gemmes requises pour un boost ×2." };
    const miners = (s.miners || []).map((m) => (m.id === minerId ? { ...m, boost: true } : m));
    if (!miners.some((m) => m.id === minerId)) throw { code: "not_found", status: 404, message: "Rig introuvable." };
    this.db.patch("users", userId, { gems: s.gems - 100, miners });
    return this.miningStatus(userId);
  }

  claimMining(userId) {
    const st = this.miningStatus(userId);
    const ready = st.miners.filter((m) => m.claimable && !m.claimed);
    if (!ready.length) throw { code: "nothing", status: 400, message: "Aucun rig à récupérer pour l'instant." };
    const totalGax = ready.reduce((a, m) => a + m.total, 0);
    const totalGems = ready.length * 25;
    const s = this.state(userId);
    const miners = s.miners.map((m) => (m.id && ready.some((r) => r.id === m.id) ? { ...m, claimed: true } : m));
    this.db.patch("users", userId, { miners });
    this.db.insert("events", { userId, type: "rewards.mined", detail: `Minage réclamé : +${totalGax} GAX (virtuel).` });
    this.db.insert("notifications", { userId, type: "rewards", title: "Minage réclamé ⛏️", body: `+${totalGax} GAX et +${totalGems} gemmes (virtuel).`, demo: true, read: false });
    return this.grant(userId, { gax: totalGax, gems: totalGems, xp: 30, reason: "Minage" });
  }

  // ---------- Résumé agrégé ----------
  summary(userId) {
    const s = this.state(userId);
    return {
      demo: true,
      xp: s.xp, gems: s.gems, level: s.level, intoLevel: s.intoLevel, outOfLevel: s.outOfLevel,
      daily: this.dailyStatus(userId),
      wheel: this.wheelStatus(userId),
      mining: this.miningStatus(userId),
      battlepass: this.battlepassStatus(userId),
      starterGift: this.starterGiftStatus(userId),
      note: "Toutes les récompenses de GAX sont virtuelles (virtuel) et créditées dans votre wallet en mode virtuel.",
    };
  }
}

module.exports = { RewardsService, WHEEL_PRIZES, PASS_TIERS, XP_PER_LEVEL };
