"use strict";
// GAX — Service Airdrop (mode virtuel, zéro dépendance).
//
// Une campagne d'airdrop = une distribution de GAX / gemmes, avec :
//   • un pool total et une part par réclamation (le pool est décrémenté à
//     chaque réclamation : il peut s'épuiser → la campagne passe en "épuisé") ;
//   • une fenêtre de réclamation (compte à rebours : pas encore ouverte /
//     ouverte / expirée) ;
//   • des critères de qualification (niveau minimum, preuve convertie,
//     plateau de connexion) évalués côté serveur ;
//   • une réclamation UNIQUE par utilisateur (double-claim impossible) ;
//   • un historique (qui a réclamé, quand, montant).
//
// Règles : le GAX/gemmes crédités sont la monnaie virtuelle
// (credit via rewards.grant, transaction wallet tracée). La création de
// campagne est ouverte à tout utilisateur en mode virtuel, marquée demo:true.

const { uid, now, cleanString } = require("./util");

const MAX_POOL = 1_000_000;        // plafond du pool par campagne (virtuel)
const MAX_PER_CLAIM = 100_000;     // plafond de la part par bénéficiaire
const MAX_CAMPAIGNS_PER_USER = 10; // nombre de campagnes créées par un même user

class AirdropError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; this.message = message; }
}

class AirdropService {
  constructor(db, rewards) {
    this.db = db;
    this.rewards = rewards;
  }

  _campaign(id) {
    const c = this.db.get("airdrops", id);
    if (!c) throw new AirdropError(404, "not_found", "Campagne introuvable.");
    return c;
  }

  _statusOf(c) {
    const t = Date.now();
    const openAt = new Date(c.openAt).getTime();
    const endAt = new Date(c.endsAt).getTime();
    let status = c.status === "closed" ? "closed" : "upcoming";
    if (t >= openAt && t < endAt) status = "open";
    else if (t >= endAt) status = "ended";
    if (c.distributed >= c.pool) status = c.status === "closed" ? "closed" : "exhausted";
    return {
      status, openAt, endsAt: c.endsAt,
      secondsToOpen: Math.max(0, Math.ceil((openAt - t) / 1000)),
      secondsToEnd: Math.max(0, Math.ceil((endAt - t) / 1000)),
      remaining: c.pool - c.distributed,
    };
  }

  /** Liste publique des campagnes (avec statut courant). */
  list() {
    const rows = Object.values(this.db.read("airdrops")).sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    return rows.map((c) => {
      const st = this._statusOf(c);
      return {
        id: c.id, name: c.name, description: c.description,
        gaxPerClaim: c.gaxPerClaim, gemsPerClaim: c.gemsPerClaim,
        pool: c.pool, remaining: st.remaining, status: st.status,
        secondsToOpen: st.secondsToOpen, secondsToEnd: st.secondsToEnd,
        criteria: c.criteria, creator: c.creator, demo: c.demo,
        claimedCount: Object.keys(c.claims || {}).length,
        createdAt: c.createdAt,
      };
    });
  }

  get(id) {
    const c = this._campaign(id);
    const st = this._statusOf(c);
    return { ...c, ...st, status: st.status };
  }

  /** Évalue les critères pour un utilisateur donné. */
  eligibility(userId, c) {
    const u = this.db.get("users", userId);
    const level = Math.floor((u?.xp || 0) / 500) + 1;
    const eng = u?.engagement || {};
    const totalPoints = eng.totalPoints || 0;
    const cr = c.criteria || {};
    const problems = [];
    if (cr.minLevel && level < cr.minLevel) problems.push("ton niveau est " + level + " et le minimum demandé est " + cr.minLevel);
    if (cr.minPoints && totalPoints < cr.minPoints) problems.push("il te manque " + (cr.minPoints - totalPoints) + " points de participation (min " + cr.minPoints + ")");
    if (cr.proofRequired) {
      const t = this.db.read("proofs");
      const hasProof = Object.values(t).some((p) => p.userId === userId && p.status === "converted");
      if (!hasProof) problems.push("il faut d'abord convertir une preuve d'écran de jeu");
    }
    if (cr.platform) {
      const conns = Object.values(this.db.read("real_conns")).filter((x) => x.userId === userId && x.platform === cr.platform);
      if (!conns.length) problems.push("il faut relier ton compte sur la plateforme demandée");
    }
    return { level, ok: !problems.length, problems };
  }

  /** Création d'une campagne (virtuel) — plafonds, validation stricte. */
  create(userId, b = {}) {
    const name = cleanString(b.name, 60);
    if (!name) throw new AirdropError(400, "name_required", "Nom de campagne requis.");
    const gax = Math.max(0, Number(b.gaxPerClaim) || 0);
    const gems = Math.max(0, Number(b.gemsPerClaim) || 0);
    if (gax === 0 && gems === 0) throw new AirdropError(400, "reward_required", "Au moins un reward (GAX ou gemmes) requis.");
    if (gax > MAX_PER_CLAIM || gems > MAX_PER_CLAIM) throw new AirdropError(400, "per_claim_cap", "Part par réclamation plafonnée (" + MAX_PER_CLAIM + ").");
    const claimsTarget = Math.max(1, Math.min(MAX_POOL, Number(b.claimsTarget) || 1));
    const pool = gax * claimsTarget;
    if (pool === 0) throw new AirdropError(400, "pool_required", "Le pool doit être positif (GAX par réclamation × nombre de réclamations).");
    if (pool > MAX_POOL) throw new AirdropError(400, "pool_cap", "Plafond de pool dépassé (" + MAX_POOL + " GAX).");
    const mineCount = Object.values(this.db.read("airdrops")).filter((a) => a.creator === userId).length;
    if (mineCount >= MAX_CAMPAIGNS_PER_USER) throw new AirdropError(429, "campaign_cap", "Nombre de campagnes créé atteint (" + MAX_CAMPAIGNS_PER_USER + ").");

    const hoursOpen = Math.max(0, Math.min(24 * 30, Number(b.hoursOpen) || 48));
    const openInMin = Math.max(0, Math.min(7 * 24 * 60, Number(b.openInMin) || 0));
    const t = Date.now();
    const openAt = new Date(t + openInMin * 60_000).toISOString();
    const endsAt = new Date(t + openInMin * 60_000 + hoursOpen * 3_600_000).toISOString();
    const criteria = {
      minLevel: Math.max(0, Math.min(99, Number(b.minLevel) || 0)),
      minPoints: Math.max(0, Math.min(9999, Number(b.minPoints) || 0)),
      proofRequired: b.proofRequired === true,
      platform: ["steam", "epic", "rockstar", "wizard"].includes(b.platform) ? b.platform : null,
    };
    const rec = this.db.insert("airdrops", {
      id: "ad_" + uid(10), name, description: cleanString(b.description, 300) || "",
      gaxPerClaim: gax, gemsPerClaim: gems, pool: +pool, distributed: 0,
      criteria, openAt, endsAt, status: "open", claims: {},
      creator: userId, demo: true,
    });
    this.db.insert("events", { userId, type: "airdrop.created", detail: "Campagne « " + name + " » créée (pool " + pool + " GAX, " + claimsTarget + " parts)." });
    this.db.insert("notifications", { userId, type: "airdrop", title: "Airdrop créé", body: "« " + name + " » — pool " + pool + " GAX, " + hoursOpen + " h d'ouverture.", demo: true, read: false });
    return { campaign: this.get(rec.id) };
  }

  /** Réclamation : qualification + un seul claim + décrément atomique du pool. */
  claim(userId, id) {
    const c0 = this._campaign(id);
    const st = this._statusOf(c0);
    if (st.status !== "open") {
      const why = st.status === "upcoming" ? "pas encore ouverte" : st.status === "exhausted" ? "épuisée" : st.status === "ended" ? "expirée" : "clôturée";
      throw new AirdropError(409, "not_open", "Campagne " + why + ".");
    }
    if (c0.claims && c0.claims[userId]) throw new AirdropError(409, "already_claimed", "Déjà réclamé pour cette campagne.");
    const elig = this.eligibility(userId, c0);
    if (!elig.ok) throw new AirdropError(403, "not_eligible", "Critères non remplis : " + elig.problems.join(" · ") + ".");

    // Décrément atomique du pool + écriture du claim (table unique), sous update().
    let claimed = false;
    this.db.update("airdrops", (t) => {
      const c = t[id];
      const remaining = c.pool - c.distributed;
      if (remaining <= 0) return;
      c.distributed += Math.min(c.gaxPerClaim, remaining);
      if (!c.claims) c.claims = {};
      c.claims[userId] = { at: now(), gax: c.gaxPerClaim, gems: c.gemsPerClaim, level: elig.level };
      if (c.distributed >= c.pool && c.status !== "closed") c.status = "exhausted";
      claimed = true;
    });
    if (!claimed) throw new AirdropError(409, "exhausted", "Pool épuisé.");

    const r = this.rewards.grant(userId, { gax: c0.gaxPerClaim, gems: c0.gemsPerClaim, xp: 40, reason: "Airdrop « " + c0.name + " »" });
    this.db.insert("events", { userId, type: "airdrop.claimed", detail: "Airdrop « " + c0.name + " » : +" + c0.gaxPerClaim + " GAX, +" + c0.gemsPerClaim + " gemmes." });
    this.db.insert("notifications", { userId, type: "airdrop", title: "Airdrop réclamé", body: "« " + c0.name + " » : +" + c0.gaxPerClaim + " GAX, +" + c0.gemsPerClaim + " gemmes.", demo: true, read: false });
    return { claimed: true, campaign: c0.name, gax: c0.gaxPerClaim, gems: c0.gemsPerClaim, level: elig.level, after: r };
  }

  /** Historique personnel des réclamations. */
  history(userId) {
    const rows = Object.values(this.db.read("airdrops"));
    const out = [];
    for (const c of rows) {
      const cl = c.claims && c.claims[userId];
      if (cl) out.push({ campaign: c.id, name: c.name, at: cl.at, gax: cl.gax, gems: cl.gems });
    }
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }

  /**
   * Campagne MEGA GXC (seed au premier lancement, virtuel).
   * Ultra-grande distribution : pool 100 000 GAX, réclamable UNIQUEMENT si
   * l'utilisateur a accumulé des points d'engagement social (critère minPoints)
   * — participation quotidienne à la communauté, fairplay, bienveillance.
   * Le plus de points d'engagement = meilleure position au leaderboard + accès.
   */
  seedMegaCampaign(userId = "gax") {
    if (this.db.get("airdrops", "ad_mega")) return null;
    const pool = 100_000; // 500 parts à 200 GAX
    const rec = this.db.insert("airdrops", {
      id: "ad_mega", name: "Mega Airdrop GXC — Genesis",
      description: "La grande campagne de lancement du token GXC : 200 GAX + 100 gemmes pour chaque participant qui a fait vivre la communauté (avec au moins 20 points de participation). Chaque compte ne peut la réclamer qu'une fois. Plus tu publies régulièrement, plus tu grimpes au classement.",
      gaxPerClaim: 200, gemsPerClaim: 100, pool: pool, distributed: 0,
      criteria: { minLevel: 0, minPoints: 20, proofRequired: false, platform: null },
      openAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 60 * 24 * 3_600_000).toISOString(),
      status: "open", claims: {}, creator: userId, demo: true,
    });
    return rec;
  }

  /** Campagne de bienvenue (seed au premier lancement, virtuel). */
  seedWelcome(userId = "gax") {
    if (Object.keys(this.db.read("airdrops")).length) return null;
    const pool = 5000; // 50 parts × 100 GAX
    const rec = this.db.insert("airdrops", {
      id: "ad_welcome", name: "Airdrop de bienvenue GAX", description: "Distribution de lancement : 100 GAX pour chaque compte inscrit. Une seule réclamation par utilisateur.",
      gaxPerClaim: 100, gemsPerClaim: 50, pool: pool, distributed: 0,
      criteria: { minLevel: 0, proofRequired: false, platform: null },
      openAt: new Date(Date.now() - 60_000).toISOString(),
      endsAt: new Date(Date.now() + 30 * 24 * 3_600_000).toISOString(),
      status: "open", claims: {}, creator: userId, demo: true,
    });
    return rec;
  }

  /** Vue agrégée pour l'UI. */
  summary(userId) {
    const mine = this.history(userId);
    return {
      campaigns: this.list(),
      myClaims: mine,
      totalClaimedGax: mine.reduce((s, m) => s + m.gax, 0),
      totalClaimedGems: mine.reduce((s, m) => s + m.gems, 0),
      demo: true,
      note: "Airdrop en mode virtuel : GAX/gemmes virtuels, pool décrémenté par réclamation, une seule fois par utilisateur.",
    };
  }
}

module.exports = { AirdropService, MAX_POOL, MAX_PER_CLAIM, MAX_CAMPAIGNS_PER_USER };
