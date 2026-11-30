"use strict";
// GAX — Services exclusifs v1.0 : GAX Elite, Coffre d'objets rares, Saison (quêtes + classement),
// Profil joueur (niveaux, titres, badges) et estimation de valeur d'inventaire.
//
// Honnêteté : gemmes, GAX, objets du coffre et points de saison sont des valeurs VIRTUELLES
// (aucune valeur monétaire, non achetables en argent réel, non retirables). Seuls les cours
// crypto utilisés par l'estimation d'inventaire proviennent des flux publics réels
// (Binance / CoinGecko). Aucun paiement réel : l'abonnement Elite payant attend Stripe.
const crypto = require("crypto");
const { now } = require("./util");

const DAY = 86400000;
const XP_PER_LEVEL = 500;

// ---------------------------------------------------------------- GAX Elite
const ELITE = {
  trialDays: 7,
  gemsCost: 1500,
  gemsDays: 30,
  // Tarif indicatif de l'abonnement payant futur (non encaissé tant que Stripe n'est pas branché).
  plannedPriceEur: 4.99,
  perks: [
    { id: "vault_cd", icon: "⏱️", title: "Coffre quotidien toutes les 12 h", desc: "Au lieu de 24 h pour les membres standard." },
    { id: "elite_chest", icon: "👑", title: "Coffre Élite", desc: "Accès au coffre aux meilleures chances d'objets légendaires et mythiques." },
    { id: "quest_boost", icon: "⚡", title: "+25 % de gemmes sur les quêtes", desc: "Chaque quête de saison rapporte davantage." },
    { id: "frame", icon: "💠", title: "Cadre d'avatar holographique", desc: "Un profil qui brille dans le classement." },
    { id: "badge", icon: "🏅", title: "Badge Elite", desc: "Visible sur votre profil joueur et le classement." },
  ],
};

// ---------------------------------------------------------------- Coffre
const RARITIES = [
  { id: "common", label: "Commun", color: "#9aa4b2" },
  { id: "rare", label: "Rare", color: "#37d3ff" },
  { id: "epic", label: "Épique", color: "#a78bfa" },
  { id: "legendary", label: "Légendaire", color: "#ffb03a" },
  { id: "mythic", label: "Mythique", color: "#ff4fd8" },
];
const CHESTS = [
  { id: "daily", name: "Coffre quotidien", desc: "Gratuit, une fois par jour (toutes les 12 h pour les membres Elite).", costGems: 0, cooldownMs: DAY, eliteCooldownMs: DAY / 2, eliteOnly: false,
    odds: { common: 62, rare: 26, epic: 9, legendary: 2.5, mythic: 0.5 } },
  { id: "neon", name: "Coffre Néon", desc: "Ouverture à volonté contre des gemmes virtuelles.", costGems: 120, cooldownMs: 0, eliteOnly: false,
    odds: { common: 45, rare: 32, epic: 15, legendary: 6, mythic: 2 } },
  { id: "elite", name: "Coffre Élite", desc: "Réservé aux membres GAX Elite : meilleures chances.", costGems: 250, cooldownMs: 0, eliteOnly: true,
    odds: { common: 20, rare: 35, epic: 27, legendary: 13, mythic: 5 } },
];
const ITEMS = [
  // commun
  { id: "i_pixel_blade", name: "Lame Pixel", rarity: "common", icon: "🗡️", valueGax: 8 },
  { id: "i_neon_cap", name: "Casquette Néon", rarity: "common", icon: "🧢", valueGax: 6 },
  { id: "i_energy_cell", name: "Cellule d'énergie", rarity: "common", icon: "🔋", valueGax: 5 },
  { id: "i_arcade_token", name: "Jeton d'arcade", rarity: "common", icon: "🪙", valueGax: 4 },
  { id: "i_glow_stick", name: "Bâton lumineux", rarity: "common", icon: "🪄", valueGax: 7 },
  { id: "i_retro_pad", name: "Manette rétro", rarity: "common", icon: "🎮", valueGax: 9 },
  // rare
  { id: "i_cyber_visor", name: "Visière cyber", rarity: "rare", icon: "🥽", valueGax: 28 },
  { id: "i_holo_pet", name: "Familier holographique", rarity: "rare", icon: "🦊", valueGax: 34 },
  { id: "i_turbo_boots", name: "Bottes turbo", rarity: "rare", icon: "👟", valueGax: 30 },
  { id: "i_plasma_shield", name: "Bouclier plasma", rarity: "rare", icon: "🛡️", valueGax: 36 },
  { id: "i_synth_guitar", name: "Guitare synthwave", rarity: "rare", icon: "🎸", valueGax: 32 },
  // épique
  { id: "i_vortex_wings", name: "Ailes du Vortex", rarity: "epic", icon: "🪽", valueGax: 110 },
  { id: "i_quantum_bike", name: "Moto quantique", rarity: "epic", icon: "🏍️", valueGax: 140 },
  { id: "i_aurora_blade", name: "Épée Aurore", rarity: "epic", icon: "⚔️", valueGax: 125 },
  { id: "i_mecha_drone", name: "Drone mécha", rarity: "epic", icon: "🛸", valueGax: 130 },
  // légendaire
  { id: "i_dragon_core", name: "Cœur de dragon", rarity: "legendary", icon: "🐉", valueGax: 480 },
  { id: "i_crown_nexus", name: "Couronne du Nexus", rarity: "legendary", icon: "👑", valueGax: 520 },
  { id: "i_star_forge", name: "Forge stellaire", rarity: "legendary", icon: "🌟", valueGax: 450 },
  // mythique
  { id: "i_genesis_gem", name: "Gemme Genèse", rarity: "mythic", icon: "💎", valueGax: 1600 },
  { id: "i_phoenix_soul", name: "Âme du Phénix", rarity: "mythic", icon: "🔥", valueGax: 1800 },
];

// ---------------------------------------------------------------- Saison & quêtes
// Saisons trimestrielles (hiver = jan-mars, printemps, été, automne).
function seasonAt(date = new Date()) {
  const y = date.getUTCFullYear();
  const q = Math.floor(date.getUTCMonth() / 3);
  const names = ["Hiver", "Printemps", "Été", "Automne"];
  const start = new Date(Date.UTC(y, q * 3, 1));
  const end = new Date(Date.UTC(q === 3 ? y + 1 : y, q === 3 ? 0 : q * 3 + 3, 1));
  return { id: `${y}-S${q + 1}`, name: `Saison ${names[q]} ${y}`, startsAt: start.toISOString(), endsAt: end.toISOString() };
}

// Les quêtes mesurent de VRAIES actions faites dans l'app (journal d'événements), depuis le début de saison.
const QUESTS = [
  { id: "q_vault3", title: "Chasseur de trésors", desc: "Ouvrir 3 coffres", icon: "🎁", target: 3, kind: "events", types: ["vault.opened"], reward: { sp: 120, gems: 60, xp: 80 } },
  { id: "q_streak3", title: "Rituel du joueur", desc: "Atteindre une série quotidienne de 3 jours", icon: "🔥", target: 3, kind: "streak", reward: { sp: 150, gems: 80, xp: 100 } },
  { id: "q_wheel2", title: "Roue de la fortune", desc: "Faire tourner la roue 2 fois", icon: "🎡", target: 2, kind: "events", types: ["rewards.wheel"], reward: { sp: 80, gems: 40, xp: 60 } },
  { id: "q_swap1", title: "Premier échange", desc: "Réaliser un swap en mode entraînement", icon: "🔁", target: 1, kind: "events", types: ["trade.swap"], reward: { sp: 90, gems: 40, xp: 60 } },
  { id: "q_game1", title: "Univers connecté", desc: "Connecter un jeu au Game Hub", icon: "🕹️", target: 1, kind: "events", types: ["game.connected", "integration.steam_connected", "integration.epic_connected"], reward: { sp: 100, gems: 50, xp: 80 } },
  { id: "q_mine1", title: "Mineur néon", desc: "Réclamer une session de minage", icon: "⛏️", target: 1, kind: "events", types: ["rewards.mined"], reward: { sp: 90, gems: 40, xp: 60 } },
  { id: "q_2fa", title: "Forteresse", desc: "Activer la double authentification (2FA)", icon: "🔐", target: 1, kind: "totp", reward: { sp: 200, gems: 100, xp: 120 } },
  { id: "q_collect8", title: "Collectionneur", desc: "Posséder 8 objets différents dans votre collection", icon: "🗃️", target: 8, kind: "collection", reward: { sp: 250, gems: 120, xp: 150 } },
];

// ---------------------------------------------------------------- Titres & badges
const TITLES = [
  { min: 1, title: "Recrue" }, { min: 3, title: "Aventurier" }, { min: 6, title: "Vétéran" },
  { min: 10, title: "Champion" }, { min: 15, title: "Maître du Nexus" }, { min: 25, title: "Légende GAX" },
];

function rarityRank(id) { return RARITIES.findIndex((r) => r.id === id); }
function err(status, code, message, extra) { const e = { status, code, message }; if (extra) e.extra = extra; return e; }

class ExclusiveService {
  /**
   * @param {DB} db
   * @param {{ walletsOf: Function }} wallet
   * @param {RewardsService} rewards
   * @param {(sym:string)=>number|null} priceOf  cours (réel si disponible)
   * @param {(sym:string)=>string} sourceOf      "real" | "virtual"
   */
  constructor(db, wallet, rewards, priceOf, sourceOf) {
    this.db = db;
    this.wallet = wallet;
    this.rewards = rewards;
    this.priceOf = priceOf || (() => null);
    this.sourceOf = sourceOf || (() => "virtual");
    this.random = (maxExclusive) => crypto.randomInt(maxExclusive);
  }

  _user(userId) {
    const u = this.db.get("users", userId);
    if (!u) throw err(404, "not_found", "Utilisateur introuvable.");
    return u;
  }
  _x(u) { return u.exclusive || { vault: { lastDaily: null, opens: 0, collection: {} }, elite: null, season: null, valuationHistory: [] }; }
  _save(userId, x) { this.db.patch("users", userId, { exclusive: x }); }

  // ================================================================ Elite
  isElite(u, at = Date.now()) {
    const e = this._x(u).elite;
    return !!(e && e.until && new Date(e.until).getTime() > at);
  }

  eliteStatus(userId) {
    const u = this._user(userId);
    const x = this._x(u);
    const e = x.elite || {};
    const active = this.isElite(u);
    return {
      active,
      plan: active ? e.plan : null,
      until: active ? e.until : null,
      daysLeft: active ? Math.ceil((new Date(e.until).getTime() - Date.now()) / DAY) : 0,
      trialUsed: !!e.trialUsedAt,
      gems: u.gems || 0,
      offers: {
        trial: { days: ELITE.trialDays, available: !e.trialUsedAt },
        gems: { cost: ELITE.gemsCost, days: ELITE.gemsDays, affordable: (u.gems || 0) >= ELITE.gemsCost },
        subscription: { available: false, plannedPriceEur: ELITE.plannedPriceEur, provider: "stripe", status: "coming_soon",
          note: "L'abonnement par carte bancaire arrive bientôt (paiement sécurisé Stripe). Aucun paiement n'est encaissé aujourd'hui." },
      },
      perks: ELITE.perks,
      virtual: true,
    };
  }

  _extendElite(userId, plan, days, extra = {}) {
    const u = this._user(userId);
    const x = this._x(u);
    const base = this.isElite(u) ? new Date(x.elite.until).getTime() : Date.now();
    x.elite = { ...(x.elite || {}), plan, since: (x.elite && this.isElite(u) && x.elite.since) || now(), until: new Date(base + days * DAY).toISOString(), ...extra };
    this._save(userId, x);
    this.db.insert("events", { userId, type: "elite.activated", detail: `GAX Elite activé (${plan}, ${days} j).` });
    this.db.insert("notifications", { userId, type: "elite", title: "Bienvenue dans GAX Elite 👑", body: `Vos avantages Elite sont actifs pendant ${days} jours.`, read: false });
    return this.eliteStatus(userId);
  }

  startTrial(userId) {
    const u = this._user(userId);
    const x = this._x(u);
    if (x.elite && x.elite.trialUsedAt) throw err(409, "trial_used", "L'essai gratuit GAX Elite a déjà été utilisé sur ce compte.");
    return this._extendElite(userId, "trial", ELITE.trialDays, { trialUsedAt: now() });
  }

  unlockWithGems(userId) {
    const u = this._user(userId);
    if ((u.gems || 0) < ELITE.gemsCost) throw err(402, "insufficient_gems", `${ELITE.gemsCost} gemmes virtuelles requises (vous en avez ${u.gems || 0}).`);
    this.db.patch("users", userId, { gems: (u.gems || 0) - ELITE.gemsCost });
    return this._extendElite(userId, "gems", ELITE.gemsDays);
  }

  // ================================================================ Coffre
  vaultStatus(userId) {
    const u = this._user(userId);
    const x = this._x(u);
    const elite = this.isElite(u);
    const t = Date.now();
    const chests = CHESTS.map((c) => {
      let readyAt = null;
      if (c.cooldownMs) {
        const cd = elite && c.eliteCooldownMs ? c.eliteCooldownMs : c.cooldownMs;
        const last = x.vault.lastDaily ? new Date(x.vault.lastDaily).getTime() : 0;
        if (last + cd > t) readyAt = new Date(last + cd).toISOString();
      }
      const locked = c.eliteOnly && !elite;
      const affordable = (u.gems || 0) >= c.costGems;
      return { id: c.id, name: c.name, desc: c.desc, costGems: c.costGems, eliteOnly: c.eliteOnly, odds: c.odds,
        available: !locked && !readyAt && affordable, locked, readyAt, affordable };
    });
    const collection = this._collection(x);
    return {
      chests,
      rarities: RARITIES,
      collection,
      stats: { opens: x.vault.opens || 0, unique: collection.length, total: ITEMS.length,
        valueGax: collection.reduce((s, i) => s + i.valueGax * i.count, 0),
        bestRarity: collection.reduce((b, i) => (rarityRank(i.rarity) > rarityRank(b) ? i.rarity : b), null) },
      gems: u.gems || 0,
      elite,
      virtual: true,
      note: "Objets de collection virtuels : sans valeur monétaire, non échangeables contre de l'argent réel. Probabilités publiées et tirage aléatoire côté serveur.",
    };
  }

  _collection(x) {
    return Object.entries(x.vault.collection || {}).map(([id, c]) => {
      const it = ITEMS.find((i) => i.id === id);
      return it ? { ...it, count: c.count, firstAt: c.firstAt } : null;
    }).filter(Boolean).sort((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || b.valueGax - a.valueGax);
  }

  _roll(odds) {
    // Tirage pondéré en dix-millièmes (probabilités publiées).
    const n = this.random(10000);
    let acc = 0;
    for (const r of RARITIES) {
      acc += Math.round((odds[r.id] || 0) * 100);
      if (n < acc) return r.id;
    }
    return "common";
  }

  openChest(userId, chestId) {
    const chest = CHESTS.find((c) => c.id === chestId);
    if (!chest) throw err(400, "unknown_chest", "Coffre inconnu.");
    const u = this._user(userId);
    const x = this._x(u);
    const elite = this.isElite(u);
    if (chest.eliteOnly && !elite) throw err(403, "elite_required", "Ce coffre est réservé aux membres GAX Elite.");
    if (chest.cooldownMs) {
      const cd = elite && chest.eliteCooldownMs ? chest.eliteCooldownMs : chest.cooldownMs;
      const last = x.vault.lastDaily ? new Date(x.vault.lastDaily).getTime() : 0;
      if (last + cd > Date.now()) throw err(429, "cooldown", "Le coffre quotidien se recharge. Revenez plus tard !", { readyAt: new Date(last + cd).toISOString() });
      x.vault.lastDaily = now();
    }
    if (chest.costGems) {
      if ((u.gems || 0) < chest.costGems) throw err(402, "insufficient_gems", `${chest.costGems} gemmes virtuelles requises.`);
      this.db.patch("users", userId, { gems: (u.gems || 0) - chest.costGems });
    }
    const rarity = this._roll(chest.odds);
    const pool = ITEMS.filter((i) => i.rarity === rarity);
    const item = pool[this.random(pool.length)];
    const prev = x.vault.collection[item.id];
    x.vault.collection[item.id] = { count: (prev ? prev.count : 0) + 1, firstAt: prev ? prev.firstAt : now() };
    x.vault.opens = (x.vault.opens || 0) + 1;
    this._save(userId, x);
    this.db.insert("events", { userId, type: "vault.opened", detail: `${chest.name} : ${item.name} (${rarity}).` });
    this.rewards.grant(userId, { xp: 15, reason: "Ouverture de coffre" });
    if (rarityRank(rarity) >= 3) {
      this.db.insert("notifications", { userId, type: "vault", title: `${item.icon} Objet ${RARITIES[rarityRank(rarity)].label.toLowerCase()} !`, body: `Vous avez obtenu « ${item.name} » dans le ${chest.name}.`, read: false });
    }
    return {
      chest: { id: chest.id, name: chest.name },
      item: { ...item, rarityLabel: RARITIES[rarityRank(rarity)].label, color: RARITIES[rarityRank(rarity)].color },
      duplicate: !!prev,
      celebrate: rarityRank(rarity) >= 2 ? (rarityRank(rarity) >= 3 ? "big" : "medium") : "small",
      xpGained: 15,
      vault: this.vaultStatus(userId),
    };
  }

  // ================================================================ Saison
  _seasonState(u, season) {
    const x = this._x(u);
    if (!x.season || x.season.id !== season.id) x.season = { id: season.id, points: 0, claimed: {} };
    return { x, s: x.season };
  }

  _questProgress(u, q, season, x) {
    if (q.kind === "streak") return Math.min(q.target, (u.daily && u.daily.streak) || 0);
    if (q.kind === "totp") return u.totpEnabled ? 1 : 0;
    if (q.kind === "collection") return Math.min(q.target, Object.keys((x.vault && x.vault.collection) || {}).length);
    const from = season.startsAt;
    let n = 0;
    for (const e of Object.values(this.db.tables.events || {})) {
      if (e.userId === u.id && q.types.includes(e.type) && (e.createdAt || "") >= from) n++;
      if (n >= q.target) break;
    }
    return n;
  }

  seasonStatus(userId) {
    const season = seasonAt();
    const u = this._user(userId);
    const { x, s } = this._seasonState(u, season);
    const elite = this.isElite(u);
    const quests = QUESTS.map((q) => {
      const progress = this._questProgress(u, q, season, x);
      const gems = elite ? Math.round(q.reward.gems * 1.25) : q.reward.gems;
      return { id: q.id, title: q.title, desc: q.desc, icon: q.icon, target: q.target, progress,
        done: progress >= q.target, claimed: !!s.claimed[q.id], reward: { ...q.reward, gems } };
    });
    const board = this.leaderboard(season, 10, userId);
    return { season: { ...season, daysLeft: Math.max(0, Math.ceil((new Date(season.endsAt) - Date.now()) / DAY)) },
      points: s.points, quests, completed: quests.filter((q) => q.claimed).length, leaderboard: board, elite, virtual: true };
  }

  claimQuest(userId, questId) {
    const season = seasonAt();
    const q = QUESTS.find((k) => k.id === questId);
    if (!q) throw err(400, "unknown_quest", "Quête inconnue.");
    const u = this._user(userId);
    const { x, s } = this._seasonState(u, season);
    if (s.claimed[q.id]) throw err(409, "already_claimed", "Récompense de quête déjà réclamée.");
    const progress = this._questProgress(u, q, season, x);
    if (progress < q.target) throw err(400, "not_completed", `Quête en cours (${progress}/${q.target}).`);
    const gems = this.isElite(u) ? Math.round(q.reward.gems * 1.25) : q.reward.gems;
    s.claimed[q.id] = now();
    s.points += q.reward.sp;
    this._save(userId, x);
    this.db.insert("events", { userId, type: "season.quest", detail: `Quête « ${q.title} » terminée (+${q.reward.sp} points de saison).` });
    this.rewards.grant(userId, { gems, xp: q.reward.xp, reason: `Quête de saison : ${q.title}` });
    return { quest: { id: q.id, title: q.title, icon: q.icon }, reward: { sp: q.reward.sp, gems, xp: q.reward.xp }, status: this.seasonStatus(userId) };
  }

  /** Classement réel : uniquement les comptes inscrits ayant des points sur la saison en cours. */
  leaderboard(season = seasonAt(), limit = 20, meId = null) {
    const rows = [];
    for (const u of Object.values(this.db.tables.users || {})) {
      const s = u.exclusive && u.exclusive.season;
      const pts = s && s.id === season.id ? s.points || 0 : 0;
      if (pts > 0 || u.id === meId) rows.push({ id: u.id, username: u.username, level: Math.floor((u.xp || 0) / XP_PER_LEVEL) + 1, elite: this.isElite(u), points: pts });
    }
    rows.sort((a, b) => b.points - a.points || b.level - a.level || String(a.username).localeCompare(String(b.username)));
    rows.forEach((r, i) => (r.rank = i + 1));
    const me = rows.find((r) => r.id === meId) || null;
    const top = rows.filter((r) => r.points > 0).slice(0, limit).map(({ id, ...r }) => ({ ...r, me: id === meId }));
    return { season: season.id, top, me: me ? { rank: me.points > 0 ? me.rank : null, points: me.points } : null, players: rows.filter((r) => r.points > 0).length };
  }

  // ================================================================ Profil joueur
  profile(userId) {
    const u = this._user(userId);
    const x = this._x(u);
    const xp = u.xp || 0;
    const level = Math.floor(xp / XP_PER_LEVEL) + 1;
    const title = TITLES.filter((t) => level >= t.min).pop().title;
    const nextTitle = TITLES.find((t) => t.min > level) || null;
    const collection = this._collection(x);
    const season = this.seasonStatus(userId);
    const countEv = (types) => Object.values(this.db.tables.events || {}).filter((e) => e.userId === userId && types.includes(e.type)).length;
    const elite = this.isElite(u);
    const best = collection.reduce((b, i) => Math.max(b, rarityRank(i.rarity)), -1);
    const B = (id, icon, name, desc, earned) => ({ id, icon, name, desc, earned: !!earned });
    const badges = [
      B("welcome", "🚀", "Premier pas", "Créer son compte GAX", true),
      B("collector", "🗃️", "Collectionneur", "Posséder 10 objets différents", collection.length >= 10),
      B("legend_hunter", "🐉", "Chasseur de légendes", "Obtenir un objet légendaire ou mythique", best >= 3),
      B("mythic", "💎", "Touché par le mythe", "Obtenir un objet mythique", best >= 4),
      B("elite", "👑", "Membre Elite", "Activer GAX Elite", elite || (x.elite && x.elite.since)),
      B("fortress", "🔐", "Forteresse", "Activer la 2FA", u.totpEnabled),
      B("streak7", "🔥", "Série de feu", "Série quotidienne de 7 jours", ((u.daily && u.daily.streak) || 0) >= 7),
      B("trader", "📈", "Stratège", "Réaliser un swap en mode entraînement", countEv(["trade.swap"]) > 0),
      B("connected", "🕹️", "Univers connecté", "Connecter un jeu", countEv(["game.connected", "integration.steam_connected", "integration.epic_connected"]) > 0),
      B("quester", "🏆", "Héros de saison", "Terminer 5 quêtes de saison", season.completed >= 5),
    ];
    return {
      username: u.username,
      memberSince: u.createdAt,
      level, xp, intoLevel: xp % XP_PER_LEVEL, outOfLevel: XP_PER_LEVEL,
      title, nextTitle: nextTitle ? { title: nextTitle.title, level: nextTitle.min } : null,
      elite,
      gems: u.gems || 0,
      badges,
      badgesEarned: badges.filter((b) => b.earned).length,
      stats: {
        vaultOpens: x.vault.opens || 0,
        collectionUnique: collection.length,
        collectionTotal: ITEMS.length,
        seasonPoints: season.points,
        seasonRank: season.leaderboard.me ? season.leaderboard.me.rank : null,
        questsDone: season.completed,
        streak: (u.daily && u.daily.streak) || 0,
      },
      showcase: collection.slice(0, 6),
      virtual: true,
    };
  }

  // ================================================================ Estimation d'inventaire
  valuation(userId) {
    const u = this._user(userId);
    const x = this._x(u);
    const wallets = this.wallet.walletsOf(userId);
    const bySym = {};
    for (const w of wallets) for (const [sym, b] of Object.entries(w.balances || {})) bySym[sym] = (bySym[sym] || 0) + (b.amount || 0);
    const crypto = Object.entries(bySym).filter(([, a]) => a > 0).map(([symbol, amount]) => {
      const price = this.priceOf(symbol) ?? 0;
      const source = symbol === "GAX" ? "virtual" : this.sourceOf(symbol);
      return { symbol, amount: +amount.toFixed(6), priceUsd: price, usd: +(amount * price).toFixed(2), source };
    }).sort((a, b) => b.usd - a.usd);
    const games = Object.values(this.db.tables.connections || {}).filter((c) => c.userId === userId && c.status !== "revoked").map((c) => {
      const g = this.db.get("game_lib", c.gameId) || {};
      return { gameId: c.gameId, name: g.name || c.gameId, usd: (c.lastSyncAssets && c.lastSyncAssets.valuation && c.lastSyncAssets.valuation.totalUsd) || 0, source: "virtual" };
    });
    const collection = this._collection(x);
    const gaxPrice = this.priceOf("GAX") ?? 0.42;
    const collectionGax = collection.reduce((s, i) => s + i.valueGax * i.count, 0);
    const realUsd = crypto.filter((c) => c.source === "real").reduce((s, c) => s + c.usd, 0);
    const virtualUsd = crypto.filter((c) => c.source !== "real").reduce((s, c) => s + c.usd, 0) + games.reduce((s, g) => s + g.usd, 0) + collectionGax * gaxPrice;
    const totalUsd = +(realUsd + virtualUsd).toFixed(2);
    // Historique : un point par jour, uniquement quand l'utilisateur consulte son estimation (aucune donnée inventée).
    const day = new Date().toISOString().slice(0, 10);
    const hist = (x.valuationHistory || []).filter((p) => p.day !== day);
    hist.push({ day, totalUsd });
    x.valuationHistory = hist.slice(-30);
    this._save(userId, x);
    const prev = hist.length > 1 ? hist[hist.length - 2] : null;
    return {
      totalUsd,
      realPricedUsd: +realUsd.toFixed(2),
      virtualUsd: +virtualUsd.toFixed(2),
      change: prev ? { since: prev.day, usd: +(totalUsd - prev.totalUsd).toFixed(2), pct: prev.totalUsd ? +(((totalUsd - prev.totalUsd) / prev.totalUsd) * 100).toFixed(2) : null } : null,
      crypto,
      games,
      collection: { items: collection.length, gax: collectionGax, usd: +(collectionGax * gaxPrice).toFixed(2) },
      history: x.valuationHistory,
      generatedAt: now(),
      note: "Les cours crypto marqués « réel » proviennent de Binance/CoinGecko. Les soldes du wallet GAX, le token GAX, les actifs de jeux et les objets du coffre restent virtuels : l'estimation est indicative et ne constitue ni une offre de rachat ni un conseil financier.",
    };
  }
}

module.exports = { ExclusiveService, CHESTS, ITEMS, RARITIES, QUESTS, ELITE, seasonAt };
