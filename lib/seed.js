"use strict";
// GAX — Données virtuelles : bibliothèque de jeux, marché, prix de référence.
// Les jeux sans intégration réelle sont clairement marqués status: "demo" / "coming_soon".
// Les seules intégrations qui seraient « réelles » doivent exposer une API officiellement autorisée ;
// aucune n'est active par défaut. Chaque synchronisation produit des données virtuellesnstration.

const GAMES = [
  {
    id: "g_axion",
    name: "Axion Realms",
    slug: "axion-realms",
    genre: "MMORPG",
    platforms: ["PC"],
    blockchain: "Polygon",
    assetTypes: ["skins", "items", "currency", "collection"],
    integration: "adapter",
    status: "demo", // moteur d'adaptateur, données virtuellesnstration
    description: "MMORPG en mode virtuel avec économie in-game et objets échangeables.",
    syncMethods: ["oauth", "webhooks", "api_pull"],
    officialApi: false,
    conditions: "Mode virtuel : aucune donnée réelle de compte n'est transmise ni lue.",
    featured: true,
  },
  {
    id: "g_nexara",
    name: "Nexara Tactics",
    slug: "nexara-tactics",
    genre: "Stratégie",
    platforms: ["PC", "Mobile"],
    blockchain: null,
    assetTypes: ["items", "currency", "collection"],
    integration: "adapter",
    status: "demo",
    description: "Stratégie tactique par tours avec bazar d'objets.",
    syncMethods: ["oauth", "api_pull"],
    officialApi: false,
    conditions: "Mode virtuel : données simulées uniquement.",
    featured: true,
  },
  {
    id: "g_driftline",
    name: "Driftline Racing",
    slug: "driftline-racing",
    genre: "Compétitif",
    platforms: ["PC", "Console"],
    blockchain: "Ethereum",
    assetTypes: ["skins", "currency"],
    integration: "adapter",
    status: "coming_soon",
    description: "Course arcade multijoueur. Intégration GAX prévue.",
    syncMethods: ["oauth"],
    officialApi: false,
    conditions: "Intégration non encore disponible — suivi manuel uniquement.",
  },
  {
    id: "g_mythforge",
    name: "Mythforge",
    slug: "mythforge",
    genre: "MMORPG",
    platforms: ["Mobile"],
    blockchain: "Solana",
    assetTypes: ["collection", "items"],
    integration: "adapter",
    status: "demo",
    description: "RPG mobile collection de créatures numériques.",
    syncMethods: ["oauth", "webhooks"],
    officialApi: false,
    conditions: "Mode virtuel : données simulées uniquement.",
    featured: true,
  },
  {
    id: "g_sentinels",
    name: "Sentinels Protocol",
    slug: "sentinels-protocol",
    genre: "Compétitif",
    platforms: ["PC"],
    blockchain: null,
    assetTypes: ["skins"],
    integration: "manual",
    status: "manual",
    description: "FPS compétitif. Aucune API officielle : suivi d'actifs non automatisé possible.",
    syncMethods: ["manual"],
    officialApi: false,
    conditions: "Aucune intégration automatisée — respect de la ToS du jeu.",
  },
  {
    id: "g_orbital",
    name: "Orbital Domination",
    slug: "orbital-domination",
    genre: "Stratégie",
    platforms: ["PC", "Console"],
    blockchain: null,
    assetTypes: ["items", "currency"],
    integration: "adapter",
    status: "coming_soon",
    description: "Stratégie spatiale en temps réel. Intégration en négociation.",
    syncMethods: ["oauth"],
    officialApi: false,
    conditions: "Statut : à venir — aucune synchronisation automatisée.",
  },
];

// Prix de référence (USD) des crypto-actifs pris en charge par le wallet — données virtuelles.
const COINS = [
  { symbol: "USDT", name: "Tether", network: "Ethereum", chainId: "ERC-20", price: 1.0, icon: "₮", demo: true },
  { symbol: "ETH", name: "Ethereum", network: "Ethereum", chainId: "native", price: 3250.4, icon: "Ξ", demo: true },
  { symbol: "MATIC", name: "Polygon", network: "Polygon", chainId: "native", price: 0.62, icon: "M", demo: true },
  { symbol: "SOL", name: "Solana", network: "Solana", chainId: "native", price: 158.2, icon: "◎", demo: true },
  { symbol: "GAX", name: "GAX Token", network: "GAX Chain", chainId: "native", price: 0.42, icon: "G", demo: true },
];

const MARKET_SEED = [
  { id: "m1", game: "g_axion", name: "Épée du Vortex (mythique)", category: "item", rarity: "mythic", priceUsd: 1240, owner: "GAX Official", demo: true, description: "Objet en mode virtuel — aucun actif réel n'est transféré." },
  { id: "m2", game: "g_axion", name: "Skin « Néon Phantom »", category: "skin", rarity: "epic", priceUsd: 180, owner: "GAX Official", demo: true, description: "Skin en mode virtuel." },
  { id: "m3", game: "g_mythforge", name: "Créature : Aigle de Lave (léend.)", category: "collection", rarity: "legendary", priceUsd: 640, owner: "GAX Official", demo: true, description: "Collection en mode virtuel." },
  { id: "m4", game: "g_nexara", name: "Ressource : Cristal d'Ammonium x500", category: "currency", rarity: "uncommon", priceUsd: 35, owner: "GAX Official", demo: true, description: "Monnaie en mode virtuel." },
  { id: "m5", game: "g_mythforge", name: "Mâchoir du Dragon (épique)", category: "item", rarity: "epic", priceUsd: 310, owner: "GAX Official", demo: true, description: "Objet en mode virtuel." },
];

function seed(db) {
  const have = db.read("game_lib");
  if (!Object.keys(have).length) {
    const t = {};
    for (const g of GAMES) t[g.id] = { createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z", ...g };
    db.tables.game_lib = t;
  }
  if (!Object.keys(db.read("market_items")).length) {
    db.tables.market_items = {};
    for (const m of MARKET_SEED) db.tables.market_items[m.id] = m;
  }
  db.commit();
  return { coins: COINS, games: GAMES };
}

module.exports = { seed, COINS, GAMES };
