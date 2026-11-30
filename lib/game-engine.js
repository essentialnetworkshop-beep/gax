"use strict";
// GAX Game Integration Engine — architecture d'adaptateurs universelle.
//
// Principe : chaque jeu dispose d'un adaptateur implémentant l'interface standard
// GameAdapter. Ajouter un nouveau jeu = ajouter un adaptateur, sans retoucher
// le reste de GAX. Les adaptateurs gèrent : auth, sync, inventaire, récompenses,
// actifs, métadonnées, évaluation, export, vérification, notifications.
//
// SÉCURITÉ / CONFORMITÉ :
//  - Les adaptateurs n'utilisent JAMAIS de mots de passe, de bots ou de scraping interdit.
//  - « officialApi: true » est requis pour toute synchronisation automatisée.
//    Tous les adaptateurs livrés ici sont en mode virtuel (données simulées, officielles API absentes).

const { now } = require("./util");

// ---------- Interface standard (documentation par convention) ----------
// GameAdapter = {
//   game: string,            // id de jeu
//   capabilities: string[], // auth|sync|inventory|rewards|assets|metadata|valuation|export|verification|notifications
//   officialApi: boolean,    // false => sync uniquement simulée
//   connect(userId, payload): Promise<Result>
//   disconnect(userId): void
//   sync(userId): Promise<{ assets, rewards, health }>   // retourne des données (réelles si officialApi, sinon mode virtuel)
//   estimate(assets, coins): number                       // valeur estimée en USD (virtuel)
// }

class GameIntegrationEngine {
  constructor(db, seedData) {
    this.db = db;
    this.coins = seedData.coins;
    this.adapters = new Map(); // gameId -> adapter
    for (const g of seedData.games) this.register(buildAdapter(g));
  }

  register(adapter) {
    if (!adapter || !adapter.game) throw new Error("Invalid adapter");
    this.adapters.set(adapter.game, adapter);
  }

  adapter(gameId) { return this.adapters.get(gameId); }

  listCapabilities(gameId) {
    const a = this.adapters.get(gameId);
    const g = this.db.get("game_lib", gameId);
    return { game: gameId, officialApi: a ? a.officialApi : false, capabilities: a ? a.capabilities : [] };
  }

  /** Connecte un compte de jeu à un utilisateur (OAuth simulé en mode virtuel). Ne stocke JAMAIS de mot de passe. */
  connect(userId, gameId, payload = {}) {
    const g = this.db.get("game_lib", gameId);
    if (!g) return { ok: false, error: "unknown_game" };
    const a = this.adapters.get(gameId);
    if (!a || !a.officialApi) {
      // Intégration non réelle : on enregistre une "liaison de suivi" non automatisée, clairement marquée « virtuelle ».
      const id = this.db.update("connections", (t) => {
        t[`${userId}:${gameId}`] = {
          id: `${userId}:${gameId}`,
          userId, gameId,
          status: g.status === "manual" ? "manual" : "demo",
          automation: g.status === "manual" ? false : true,
          officialApi: false,
          method: (payload.method || (g.syncMethods && g.syncMethods[0]) || "oauth"),
          gameDisplayName: g.name,
          demo: true,
          message: g.status === "manual"
            ? "Suivi non automatisé autorisé (aucune API officielle). Aucune donnée réelle n'est lue."
            : "Données virtuellesnstration : aucune API officielle n'est connectée pour l'instant.",
          connectedAt: now(),
          expiresAt: null,
          scopes: ["read:assets", "read:rewards", "read:metadata"],
        };
        return t[`${userId}:${gameId}`];
      });
      return { ok: true, connection: id, simulated: true };
    }
    // Chemin réel (réservé aux adaptateurs officialApi=true, inactifs par défaut) :
    return a.connect(userId, payload);
  }

  disconnect(userId, gameId) {
    return this.db.remove("connections", `${userId}:${gameId}`);
  }

  revoke(userId, gameId) {
    return this.db.update("connections", (t) => {
      const key = `${userId}:${gameId}`;
      if (t[key]) { t[key].status = "revoked"; t[key].revokedAt = now(); }
      return t[key] || null;
    });
  }

  /** Synchronise les actifs du jeu pour un utilisateur. Données simulées mais clairement marquées demo. */
  async sync(userId, gameId) {
    const conn = this.db.get("connections", `${userId}:${gameId}`);
    if (!conn) return { ok: false, error: "not_connected" };
    if (conn.status === "revoked") return { ok: false, error: "revoked" };
    const g = this.db.get("game_lib", gameId);
    const a = this.adapters.get(gameId);
    const result = a && !a.officialApi ? demoSync(g, conn, this.coins) : await a.sync(userId);
    // Persiste l'état de synchronisation (jamais de données réelles sans officialApi).
    this.db.patch("connections", `${userId}:${gameId}`, {
      lastSyncAt: now(),
      lastSyncStatus: result.ok ? "success" : "error",
      lastSyncHealth: result.health,
    });
    return result;
  }

  /** Valeur estimée des actifs d'un jeu (virtuel) à partir des prix des crypto. */
  estimate(gameId, assets) {
    const a = this.adapters.get(gameId);
    if (!a) return { totalUsd: 0, byAsset: [] };
    return a.estimate(assets, this.coins);
  }

  /** Récapitulatif de compatibilité pour l'UI de recherche. */
  compatSummary() {
    const t = this.db.read("game_lib");
    return Object.values(t).map((g) => {
      const cap = this.listCapabilities(g.id);
      return {
        id: g.id, name: g.name, slug: g.slug, genre: g.genre,
        platforms: g.platforms, blockchain: g.blockchain,
        assetTypes: g.assetTypes, status: g.status,
        officialApi: cap.officialApi, capabilities: cap.capabilities,
        featured: g.featured, description: g.description,
      };
    });
  }
}

// ---------- Adaptateur générique (virtuel) pour un jeu ----------
function buildAdapter(g) {
  const capabilities = [
    "auth", "sync", "inventory", "rewards", "assets",
    "metadata", "valuation", "export", "verification", "notifications",
  ].filter((c) => g.status !== "manual" || c === "metadata" || c === "valuation");
  return {
    game: g.id,
    capabilities,
    officialApi: false,
    // Chemin réel (inactif) :
    async connect() { throw new Error("officialApi not enabled for " + g.id); },
    async sync() { throw new Error("officialApi not enabled for " + g.id); },
    estimate() { return { totalUsd: 0, byAsset: [] }; },
  };
}

// ---------- Données virtuellesnstration déterministes ----------
const RARITY_MULTIPLIER = { common: 1, uncommon: 1.6, rare: 3, epic: 6, legendary: 12, mythic: 25 };
function demoSync(game, conn, coins) {
  const seed = `${conn.userId}:${game.id}`.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 42;
  const rand = mulberry32(seed);
  const rarities = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];
  const assets = [];
  const n = 4 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const rarity = rarities[Math.min(rarities.length - 1, Math.floor(rand() * rarities.length * 0.6))];
    const type = game.assetTypes[Math.floor(rand() * game.assetTypes.length)];
    const base = 8 + Math.floor(rand() * 120);
    const priceUsd = +(base * RARITY_MULTIPLIER[rarity] * (0.8 + rand() * 0.6)).toFixed(2);
    const qty = type === "currency" ? 500 + Math.floor(rand() * 4000) : 1 + Math.floor(rand() * 3);
    assets.push({
      assetId: `ast_${seed.toString(36)}_${i}`,
      name: `${game.name} — ${type === "currency" ? game.name + " Coin" : "Item " + type.toUpperCase().slice(0, 5)} #${1000 + Math.floor(rand() * 8999)}`,
      type, rarity, qty, priceUsd, demo: true,
      source: "gax_demo",
      network: game.blockchain || "on-chain",
      token: game.blockchain ? `${game.blockchain}-${type}` : "off-chain",
      updatedAt: now(),
    });
  }
  // Un petit solde de récompenses
  const rewards = [
    { rewardId: `rw_${seed.toString(36)}`, label: "Quota quotidien de récompenses", amount: Math.floor(rand() * 500) + 50, currency: game.name + " XP", demo: true },
  ];
  const health = {
    ok: true,
    latencyMs: 40 + Math.floor(rand() * 120),
    lastSyncAt: now(),
    source: "simulated",
    note: game.officialApi
      ? "Synchronisation via API officielle."
      : "Mode virtuel : aucune API officielle — données simulées de manière déterministe.",
  };
  const totalUsd = +assets.reduce((s, a) => s + a.priceUsd * a.qty, 0).toFixed(2);
  return {
    ok: true, demo: true, simulated: true,
    assets, rewards, health,
    valuation: { totalUsd, byAsset: assets.map((a) => ({ id: a.assetId, name: a.name, value: +(a.priceUsd * a.qty).toFixed(2), priceUsd: a.priceUsd, qty: a.qty, demo: true })) },
  };
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { GameIntegrationEngine, demoSync };
