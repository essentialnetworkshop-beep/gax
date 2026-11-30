"use strict";
// GAX — API Wallet (non-custodial).
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");
const { COINS } = require("../lib/seed");

function register(reg, services) {
  const { db, wallet, market } = services;
  const livePrice = (sym) => market.priceOf(sym) ?? (COINS.find((c) => c.symbol === sym) || { price: 1 }).price;

  reg.get("/wallet/networks", (ctx) => {
    ok(ctx.res, { networks: wallet.networks(), note: "Réseaux en mode virtuel — aucune intégration on-chain réelle active." });
  });

  reg.get("/wallet/coins", (ctx) => {
    ok(ctx.res, { coins: COINS.map((c) => ({ ...c, price: livePrice(c.symbol), demo: true })), note: "Prix de référence (réel si connu, sinon simulé — virtuel)." });
  });

  // Le CLIENT génère le seed et les adresses ; le serveur ne reçoit QUE les adresses publiques.
  reg.post("/wallet/create", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const address = cleanString(b.address, 120);
    const label = cleanString(b.label, 60);
    const network = cleanString(b.network, 30) || "ethereum";
    if (!address) throw new HttpError(400, "address_required", "Adresse publique du wallet requise (générée côté client).");
    const w = wallet.upsertWallet(user.id, { address, label, network, provider: b.provider || "gax-embedded" });
    db.insert("events", { userId: user.id, type: "wallet.created", detail: `Wallet ${network} créé (virtuel).` });
    db.insert("notifications", { userId: user.id, type: "wallet", title: "Wallet créé", body: `Adresse ${short(address)} sur ${network}.`, demo: true, read: false });
    ok(ctx.res, { wallet: w }, 201);
  });

  // Impersonation de dépôt (virtuel) : simule un solde reçu.
  reg.post("/wallet/deposit", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const w = wallet.wallet(user.id, cleanString(b.walletId, 120));
    if (!w) throw new HttpError(404, "wallet_not_found", "Wallet introuvable.");
    const symbol = cleanString(b.symbol, 10) || "GAX";
    const amount = Math.max(0, Number(b.amount) || 0);
    const price = (COINS.find((c) => c.symbol === symbol) || { price: 1 }).price;
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "deposit", symbol, amount, usd: +(amount * price).toFixed(2), direction: "in", network: b.network || w.network, feeUsd: 0, status: "confirmed", note: "Dépôt simulé (virtuel).",
    });
    db.insert("notifications", { userId: user.id, type: "wallet", title: "Dépôt confirmé", body: `+${amount} ${symbol} (virtuel).`, demo: true, read: false });
    ok(ctx.res, { tx: tx.record, balances: tx.balances });
  });

  // Envoi (virtuel) : ne broadcaste aucune transaction on-chain.
  reg.post("/wallet/send", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const w = wallet.wallet(user.id, cleanString(b.walletId, 120));
    if (!w) throw new HttpError(404, "wallet_not_found", "Wallet introuvable.");
    const to = cleanString(b.to, 120);
    const symbol = cleanString(b.symbol, 10) || "GAX";
    const amount = Number(b.amount) || 0;
    if (!to || amount <= 0) throw new HttpError(400, "invalid_send", "Destinataire et montant requis.");
    const price = (COINS.find((c) => c.symbol === symbol) || { price: 1 }).price;
    const usd = +(amount * price).toFixed(2);
    const balance = w.balances[symbol]?.amount || 0;
    if (balance < amount) throw new HttpError(400, "insufficient_balance", "Solde insuffisant (virtuel).");
    const feeUsd = +(0.02 * usd).toFixed(2);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "withdraw", symbol, amount, usd, direction: "out", network: b.network || w.network, feeUsd, status: b.instant ? "confirmed" : "pending", note: `Envoi vers ${short(to)} (virtuel).`,
    });
    db.insert("events", { userId: user.id, type: "wallet.send", detail: `Envoi ${amount} ${symbol} (virtuel).` });
    db.insert("notifications", { userId: user.id, type: "wallet", title: tx.record.status === "pending" ? "Envoi en attente" : "Envoi confirmé", body: `${amount} ${symbol} vers ${short(to)} (virtuel).`, demo: true, read: false });
    ok(ctx.res, { tx: tx.record, balances: tx.balances });
  });

  reg.get("/wallet/history", (ctx) => {
    const user = requireAuth(ctx);
    const wallets = wallet.walletsOf(user.id);
    const all = wallets.flatMap((w) => (w.transactions || []).map((t) => ({ ...t, walletAddress: w.address, walletLabel: w.label })));
    all.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
    ok(ctx.res, { transactions: all.slice(0, 200), demo: true });
  });

  reg.get("/wallet", (ctx) => {
    const user = requireAuth(ctx);
    const wallets = wallet.walletsOf(user.id).map((w) => {
      // Réévaluation au prix courant (réel si l'actif est connu, sinon référence).
      for (const [sym, b] of Object.entries(w.balances || {})) b.usd = +((b.amount || 0) * livePrice(sym)).toFixed(2);
      return w;
    });
    ok(ctx.res, { wallets, coins: COINS.map((c) => ({ ...c, price: livePrice(c.symbol), demo: true })), marketSource: market.status().source });
  });

  function short(a) { return String(a).slice(0, 6) + "…" + String(a).slice(-4); }
}

module.exports = { register };
