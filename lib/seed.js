"use strict";
// GAX — Données de référence : mondes GAX Arena, Boutique GAX, prix de repli des actifs du wallet.

const GAMES = [
  // Mondes GAX Arena : univers originaux de GAX. On les « rejoint » puis on y lance des expéditions
  // qui rapportent des objets de collection Arena (sans valeur monétaire). Aucun compte tiers n'est lu.
  { id: "g_axion", name: "Axion Realms", slug: "axion-realms", genre: "MMORPG", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["skins", "items", "currency", "collection"], integration: "arena", status: "arena",
    description: "Royaume fantastique de GAX Arena : expéditions héroïques, armes mythiques et skins néon.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire.", featured: true },
  { id: "g_nexara", name: "Nexara Tactics", slug: "nexara-tactics", genre: "Stratégie", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["items", "currency", "collection"], integration: "arena", status: "arena",
    description: "Monde tactique de GAX Arena : bazar de ressources rares et reliques de commandement.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire.", featured: true },
  { id: "g_driftline", name: "Driftline Racing", slug: "driftline-racing", genre: "Compétitif", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["skins", "currency"], integration: "arena", status: "arena",
    description: "Circuit néon de GAX Arena : livrées de bolides, jantes holographiques et nitro.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire." },
  { id: "g_mythforge", name: "Mythforge", slug: "mythforge", genre: "RPG", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["collection", "items"], integration: "arena", status: "arena",
    description: "Forge des créatures de GAX Arena : collectionnez des familiers légendaires.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire.", featured: true },
  { id: "g_sentinels", name: "Sentinels Protocol", slug: "sentinels-protocol", genre: "Compétitif", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["skins", "items"], integration: "arena", status: "arena",
    description: "Arène tactique de GAX Arena : skins d'opérateurs et équipements d'élite.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire." },
  { id: "g_orbital", name: "Orbital Domination", slug: "orbital-domination", genre: "Stratégie", platforms: ["Web", "Mobile"], blockchain: null,
    assetTypes: ["items", "currency"], integration: "arena", status: "arena",
    description: "Conquête spatiale de GAX Arena : modules de vaisseaux et cristaux d'énergie.",
    syncMethods: ["arena"], officialApi: false, conditions: "Monde GAX Arena : objets de collection sans valeur monétaire." },
];

// Prix de référence (USD) de repli des actifs du wallet GAX Arena (remplacés par les cours réels dès qu'ils sont disponibles).
const COINS = [
  { symbol: "USDT", name: "Tether", network: "Ethereum", chainId: "ERC-20", price: 1.0, icon: "₮", virtual: true },
  { symbol: "ETH", name: "Ethereum", network: "Ethereum", chainId: "native", price: 3250.4, icon: "Ξ", virtual: true },
  { symbol: "MATIC", name: "Polygon", network: "Polygon", chainId: "native", price: 0.62, icon: "M", virtual: true },
  { symbol: "SOL", name: "Solana", network: "Solana", chainId: "native", price: 158.2, icon: "◎", virtual: true },
  { symbol: "GAX", name: "GAX Token", network: "GAX Arena", chainId: "native", price: 0.42, icon: "G", virtual: true },
];

const MARKET_SEED = [
  { id: "m1", game: "g_axion", name: "Épée du Vortex (mythique)", category: "item", rarity: "mythic", priceUsd: 1240, owner: "Boutique GAX", virtual: true, description: "Objet de collection GAX Arena, vendu par la Boutique GAX." },
  { id: "m2", game: "g_axion", name: "Skin « Néon Phantom »", category: "skin", rarity: "epic", priceUsd: 180, owner: "Boutique GAX", virtual: true, description: "Objet de collection GAX Arena, vendu par la Boutique GAX." },
  { id: "m3", game: "g_mythforge", name: "Créature : Aigle de Lave (léend.)", category: "collection", rarity: "legendary", priceUsd: 640, owner: "Boutique GAX", virtual: true, description: "Objet de collection GAX Arena, vendu par la Boutique GAX." },
  { id: "m4", game: "g_nexara", name: "Ressource : Cristal d'Ammonium x500", category: "currency", rarity: "uncommon", priceUsd: 35, owner: "Boutique GAX", virtual: true, description: "Objet de collection GAX Arena, vendu par la Boutique GAX." },
  { id: "m5", game: "g_mythforge", name: "Mâchoir du Dragon (épique)", category: "item", rarity: "epic", priceUsd: 310, owner: "Boutique GAX", virtual: true, description: "Objet de collection GAX Arena, vendu par la Boutique GAX." },
];

function seed(db) {
  // Les définitions des mondes sont mises à jour à chaque démarrage (champs statiques uniquement).
  const lib = db.read("game_lib");
  const t = {};
  for (const g of GAMES) t[g.id] = { createdAt: "2026-11-01T00:00:00.000Z", ...(lib[g.id] || {}), ...g, updatedAt: "2026-11-30T00:00:00.000Z" };
  db.tables.game_lib = t;
  if (!Object.keys(db.read("market_items")).length) {
    db.tables.market_items = {};
    for (const m of MARKET_SEED) db.tables.market_items[m.id] = { ...m, status: "listed", sellerId: null, priceGax: Math.round(m.priceUsd / 0.42) };
  }
  migrateLegacy(db);
  db.commit();
  return { coins: COINS, games: GAMES };
}

/** Migration des anciennes données : marqueur `demo` -> `virtual`, vendeur « GAX Official » -> « Boutique GAX ». */
function migrateLegacy(db) {
  for (const name of Object.keys(db.tables)) {
    const tbl = db.tables[name];
    if (!tbl || typeof tbl !== "object") continue;
    for (const rec of Object.values(tbl)) {
      if (!rec || typeof rec !== "object") continue;
      if ("demo" in rec) { if (!("virtual" in rec)) rec.virtual = rec.demo; delete rec.demo; }
      if (rec.status === "demo" || rec.status === "coming_soon") rec.status = "arena";
    }
  }
  for (const a of Object.values(db.tables.airdrops || {})) {
    if (/GXC/.test(a.name || "")) a.name = "Mega Airdrop Genesis";
    if (/GXC/.test(a.description || "")) a.description = String(a.description).replace("La grande campagne de lancement du token GXC", "La grande campagne communautaire de GAX").replace(/GXC/g, "Genesis");
  }
  for (const m of Object.values(db.tables.market_items || {})) {
    if (m.owner === "GAX Official") m.owner = "Boutique GAX";
    if (!m.status) m.status = m.soldTo ? "sold" : "listed";
    if (m.priceGax == null && m.priceUsd != null) m.priceGax = Math.round(m.priceUsd / 0.42);
    if (/Mode Arena|mode virtuel|simul/i.test(m.description || "")) m.description = "Objet de collection GAX Arena.";
  }
}

module.exports = { seed, COINS, GAMES };
