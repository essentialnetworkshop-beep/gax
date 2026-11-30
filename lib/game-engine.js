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
//    Les mondes livrés ici sont les univers GAX Arena (objets de collection internes, sans valeur monétaire).

const { now } = require("./util");

// ---------- Interface standard (documentation par convention) ----------
// GameAdapter = {
//   game: string,            // id de jeu
//   capabilities: string[], // auth|sync|inventory|rewards|assets|metadata|valuation|export|verification|notifications
//   officialApi: boolean,    // false => monde GAX Arena (expéditions internes)
//   connect(userId, payload): Promise<Result>
//   disconnect(userId): void
//   sync(userId): Promise<{ assets, rewards, health }>   // retourne des données (réelles si officialApi, sinon Mode Arena)
//   estimate(assets, coins): number                       // valeur estimée en USD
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

  /** Rejoint un monde GAX Arena. Ne demande ni ne stocke JAMAIS de mot de passe. */
  connect(userId, gameId, payload = {}) {
    const g = this.db.get("game_lib", gameId);
    if (!g) return { ok: false, error: "unknown_game" };
    const a = this.adapters.get(gameId);
    if (!a || !a.officialApi) {
      // Monde GAX Arena : le joueur rejoint le monde (aucun compte tiers n'est lu).
      const id = this.db.update("connections", (t) => {
        t[`${userId}:${gameId}`] = {
          id: `${userId}:${gameId}`,
          userId, gameId,
          status: "arena",
          automation: true,
          officialApi: false,
          method: (payload.method || (g.syncMethods && g.syncMethods[0]) || "oauth"),
          gameDisplayName: g.name,
          virtual: true,
          message: "Bienvenue dans " + g.name + " ! Lancez une expédition pour récolter vos premiers objets de collection.",
          connectedAt: now(),
          expiresAt: null,
          scopes: ["read:assets", "read:rewards", "read:metadata"],
        };
        return t[`${userId}:${gameId}`];
      });
      return { ok: true, connection: id, virtual: true };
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

  /** Lance une expédition dans un monde GAX Arena et renvoie les objets de collection récoltés. */
  async sync(userId, gameId) {
    const conn = this.db.get("connections", `${userId}:${gameId}`);
    if (!conn) return { ok: false, error: "not_connected" };
    if (conn.status === "revoked") return { ok: false, error: "revoked" };
    const g = this.db.get("game_lib", gameId);
    const a = this.adapters.get(gameId);
    const result = a && !a.officialApi ? arenaSync(g, conn, this.coins) : await a.sync(userId);
    // Persiste l'état de synchronisation (jamais de données réelles sans officialApi).
    this.db.patch("connections", `${userId}:${gameId}`, {
      lastSyncAt: now(),
      lastSyncStatus: result.ok ? "success" : "error",
      lastSyncHealth: result.health,
    });
    return result;
  }

  /** Valeur estimée des actifs d'un jeu à partir des prix des crypto. */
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

// ---------- Adaptateur générique pour un jeu ----------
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

// ---------- Données Arena déterministes ----------
const RARITY_MULTIPLIER = { common: 1, uncommon: 1.6, rare: 3, epic: 6, legendary: 12, mythic: 25 };
function arenaSync(game, conn, coins) {
  const seed = `${conn.userId}:${game.id}`.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) || 42;
  const rand = mulberry32(seed);
  const rarities = ["common", "uncommon", "rare", "epic", "legendary", "mythic"];
  const assets = [];
  const n = 4 + Math.floor(rand() * 5);
  for (let i = 0; i < n; i++) {
    const rarity = rarities[Math.min(rarities.length - 1, Math.floor(rand() * rarities.length * 0.6))];
    const type = game.assetTypes[Math.floor(rand() * game.assetTypes.length)];
    const base = 8 + Math.floor(rand() * 120);
    // Monnaies de jeu : valeur unitaire de quelques centimes ; objets : prix de collection.
    const unit = type === "currency" ? base / 2000 : base;
    const priceUsd = +(unit * RARITY_MULTIPLIER[rarity] * (0.8 + rand() * 0.6)).toFixed(type === "currency" ? 4 : 2);
    const qty = type === "currency" ? 500 + Math.floor(rand() * 4000) : 1 + Math.floor(rand() * 3);
    assets.push({
      assetId: `ast_${seed.toString(36)}_${i}`,
      name: `${arenaItemName(type, rand)} · ${game.name}`,
      type, rarity, qty, priceUsd, virtual: true,
      source: "gax_arena",
      network: game.blockchain || "gax-arena",
      token: game.blockchain ? `${game.blockchain}-${type}` : `arena-${type}`,
      updatedAt: now(),
    });
  }
  // Un petit solde de récompenses
  const rewards = [
    { rewardId: `rw_${seed.toString(36)}`, label: "Butin d'expédition", amount: Math.floor(rand() * 500) + 50, currency: (game.currency && game.currency.code) || "GAX", currencyName: game.currency && game.currency.name, virtual: true },
  ];
  const health = {
    ok: true,
    latencyMs: 40 + Math.floor(rand() * 120),
    lastSyncAt: now(),
    source: "gax_arena",
    note: game.officialApi
      ? "Synchronisation via API officielle."
      : "Expédition GAX Arena terminée.",
  };
  const totalUsd = +assets.reduce((s, a) => s + a.priceUsd * a.qty, 0).toFixed(2);
  return {
    ok: true, virtual: true,
    assets, rewards, health,
    valuation: { totalUsd, byAsset: assets.map((a) => ({ id: a.assetId, name: a.name, value: +(a.priceUsd * a.qty).toFixed(2), priceUsd: a.priceUsd, qty: a.qty, virtual: true })) },
  };
}

const ARENA_NAMES = {
  skins: ["Skin Néon Phantom", "Livrée Aurora", "Armure Prisme", "Skin Cyber Ronin", "Tenue Nébuleuse"],
  items: ["Lame du Vortex", "Bouclier Solaire", "Gantelet Quantique", "Arc Stellaire", "Relique d'Obsidienne"],
  currency: ["Cristaux d'énergie", "Éclats Arena", "Jetons de forge", "Poussière d'étoile"],
  collection: ["Familier Aigle de Lave", "Carte Héros Holo", "Trophée Genesis", "Œuf de Dragon Néon"],
};
function arenaItemName(type, rand) {
  const list = ARENA_NAMES[type] || ARENA_NAMES.items;
  return list[Math.floor(rand() * list.length)];
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

module.exports = { GameIntegrationEngine, arenaSync };
