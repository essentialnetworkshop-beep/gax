"use strict";
// GAX Wallet — architecture NON CUSTODIALE (virtuel).
//  - Le seed (24 mots) et les clés privées sont générés côté CLIENT (browser), jamais serveur.
//  - Le serveur ne reçoit que des ADRESSES publiques + métadonnées.
//  - Aucune clé privée n'est stockée en base, ni dans les logs, ni exposée par les API.
//  - Les transactions sont simulées (pas de broadcast on-chain réel) et marquées demo:true.
//  - L'architecture est extensible : un module NetworkAdapter par blockchain permet d'ajouter
//    de nouveaux réseaux (Ethereum, Polygon, Solana...) sans toucher au cœur du wallet.

const { uid, now } = require("./util");

const NETWORKS = [
  { id: "ethereum", name: "Ethereum", chainId: "EIP-155:1", coins: ["ETH", "USDT", "GAX"], demo: true, realIntegration: false },
  { id: "polygon", name: "Polygon", chainId: "EIP-155:137", coins: ["MATIC", "GAX", "USDT"], demo: true, realIntegration: false },
  { id: "solana", name: "Solana", chainId: "solana:mainnet", coins: ["SOL", "GAX"], demo: true, realIntegration: false },
];

class WalletService {
  constructor(db, coins = []) {
    this.db = db;
    this.coins = coins;
    this._pricing = null; // fn(symbol) => price USD, fourni par le moteur de prix (live)
    this._networks = NETWORKS;
  }

  /** Branchement sur une source de prix (moteur « live »). */
  setPricing(fn) { this._pricing = fn; }

  /** Prix USD courant d'un actif (live si branché, sinon prix de référence). */
  priceUsdOf(symbol) {
    if (this._pricing) {
      const p = this._pricing(symbol);
      if (p != null) return p;
    }
    return (this.coins.find((c) => c.symbol === symbol) || { price: 0.42 }).price;
  }

  networks() {
    return this._networks.map((n) => ({ ...n, status: n.realIntegration ? "live" : "demo" }));
  }

  /** Enregistre l'identité du wallet côté serveur : ADRESSES uniquement (jamais de seed/clé). */
  upsertWallet(userId, { address, label, network = "ethereum", provider = "gax-embedded" } = {}) {
    if (!address || typeof address !== "string") throw new Error("address required");
    const clean = address.trim();
    if (clean.length < 10) throw new Error("invalid_address");
    return this.db.update("wallets", (t) => {
      const id = `w_${userId}_${clean}`;
      const prev = t[id] || { balances: {}, transactions: [] };
      t[id] = {
        ...prev,
        id, userId,
        address: clean,
        label: label ? String(label).slice(0, 60) : prev.label || "Default wallet",
        network,
        provider,
        custody: "non-custodial",
        keyStored: false, // rappel explicite : aucune clé privée n'est stockée
        demo: true,
        createdAt: prev.createdAt || now(),
        balances: prev.balances || {},
        transactions: prev.transactions || [],
      };
      return t[id];
    });
  }

  walletsOf(userId) {
    const t = this.db.read("wallets");
    return Object.values(t).filter((w) => w.userId === userId);
  }

  wallet(userId, id) {
    const w = this.db.get("wallets", id);
    return w && w.userId === userId ? w : null;
  }

  /** Ajuste un solde (virtuel) : delta en quantité et en USD, solde plancher à 0. */
  adjust(userId, walletId, symbol, deltaAmount, deltaUsd) {
    return this.db.update("wallets", (t) => {
      const w = t[walletId];
      if (!w || w.userId !== userId) return null;
      const cur = w.balances[symbol] || { amount: 0, usd: 0 };
      w.balances[symbol] = {
        amount: Math.max(0, +(cur.amount + deltaAmount).toFixed(6)),
        usd: Math.max(0, +(cur.usd + (deltaUsd || 0)).toFixed(2)),
      };
      return w;
    });
  }

  /** Applique un mouvement de solde (virtuel) — ex. après une transaction simulée. */
  applyDelta(userId, walletId, symbol, deltaUsd, qty) {
    return this.db.update("wallets", (t) => {
      const w = t[walletId];
      if (!w || w.userId !== userId) return null;
      w.balances[symbol] = {
        ...(w.balances[symbol] || { amount: 0, usd: 0 }),
        amount: (w.balances[symbol]?.amount || 0) + qty,
        usd: (w.balances[symbol]?.usd || 0) + deltaUsd,
      };
      return w;
    });
  }

  /** Enregistre une transaction (virtuel) dans l'historique du wallet. */
  recordTransaction(userId, walletId, tx) {
    return this.db.update("wallets", (t) => {
      const w = t[walletId];
      if (!w || w.userId !== userId) return null;
      const record = {
        id: `tx_${uid(8)}`,
        hash: "0x" + uid(32).slice(0, 64),
        type: tx.type, // deposit | withdraw | swap | game_reward
        symbol: tx.symbol,
        amount: tx.amount,
        usd: tx.usd,
        direction: tx.direction || "in",
        network: tx.network || w.network,
        feeUsd: tx.feeUsd != null ? tx.feeUsd : 0,
        status: tx.status || "confirmed", // pending | confirmed | failed
        demo: true,
        timestamp: now(),
        note: tx.note || "",
      };
      w.transactions = [record, ...w.transactions].slice(0, 200);
      // Ajuste les soldes de manière cohérente (virtuel)
      if (record.status === "confirmed") {
        const dir = record.direction === "in" ? 1 : -1;
        const cur = w.balances[record.symbol] || { amount: 0, usd: 0 };
        w.balances[record.symbol] = { amount: +(cur.amount + dir * record.amount).toFixed(6), usd: +(cur.usd + dir * record.usd - record.feeUsd).toFixed(2) };
      }
      return { record, balances: w.balances };
    });
  }

  pendingOf(userId, walletId) {
    const w = this.db.get("wallets", walletId);
    if (!w || w.userId !== userId) return [];
    return w.transactions.filter((t) => t.status === "pending");
  }

  /** Simule l'arrivée de récompenses d'un jeu connecté (virtuel). */
  creditGameReward(userId, walletId, reward) {
    return this.recordTransaction(userId, walletId, {
      type: "game_reward",
      symbol: reward.currency || "GAX",
      amount: reward.amount,
      usd: +(reward.amount * 0.42).toFixed(2),
      direction: "in",
      status: "confirmed",
      note: `Récompense ${reward.source || "game"} — mode virtuel`,
    });
  }
}

module.exports = { WalletService, NETWORKS };
