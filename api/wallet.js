"use strict";
// GAX — API Wallet (non-custodial).
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");
const { COINS } = require("../lib/seed");

function register(reg, services) {
  const { db, wallet, market, pricer } = services;
  // Cours indicatif : moteur de conversion unique ; un symbole inconnu vaut 0 (jamais 1 $ inventé).
  const livePrice = (sym) => (pricer ? pricer.priceOf(sym) : market.priceOf(sym)) ?? (COINS.find((c) => c.symbol === sym) || { price: 0 }).price;

  reg.get("/wallet/networks", (ctx) => {
    ok(ctx.res, { networks: wallet.networks(), note: "Réseaux en Mode Arena — aucune intégration on-chain réelle active." });
  });

  reg.get("/wallet/coins", (ctx) => {
    ok(ctx.res, { coins: COINS.map((c) => ({ ...c, price: livePrice(c.symbol), virtual: true })), note: "Cours réels (Binance/CoinGecko) quand disponibles, sinon prix de repli." });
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
    db.insert("events", { userId: user.id, type: "wallet.created", detail: `Wallet ${network} créé.` });
    db.insert("notifications", { userId: user.id, type: "wallet", title: "Wallet créé", body: `Adresse ${short(address)} sur ${network}.`, virtual: true, read: false });
    ok(ctx.res, { wallet: w }, 201);
  });

  // Recharge Arena : crédite le solde GAX Arena (monnaie interne sans valeur monétaire),
  // plafonnée par 24 h glissantes pour préserver l'équilibre du jeu.
  const REFILL_CAP_USD = Math.max(0, Number(process.env.GAX_ARENA_DAILY_REFILL_USD) || 1000);
  reg.post("/wallet/deposit", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const w = wallet.wallet(user.id, cleanString(b.walletId, 120));
    if (!w) throw new HttpError(404, "wallet_not_found", "Wallet introuvable.");
    const symbol = cleanString(b.symbol, 10) || "GAX";
    if (!COINS.some((c) => c.symbol === symbol)) throw new HttpError(400, "unknown_asset", "Actif non pris en charge.");
    const amount = Math.max(0, Number(b.amount) || 0);
    if (!(amount > 0)) throw new HttpError(400, "invalid_amount", "Indiquez un montant positif.");
    const price = livePrice(symbol) || (COINS.find((c) => c.symbol === symbol) || { price: 1 }).price;
    const usd = +(amount * price).toFixed(2);
    const since = Date.now() - 24 * 3600 * 1000;
    const used = wallet.walletsOf(user.id).flatMap((x) => x.transactions || [])
      .filter((t) => t.type === "deposit" && new Date(t.timestamp).getTime() > since).reduce((s, t) => s + (t.usd || 0), 0);
    if (used + usd > REFILL_CAP_USD + 0.01) {
      const left = Math.max(0, REFILL_CAP_USD - used);
      throw new HttpError(429, "refill_cap", `Recharge Arena limitée à ${REFILL_CAP_USD} $ de valeur Arena par 24 h. Reste disponible : ${left.toFixed(2)} $.`);
    }
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "deposit", symbol, amount, usd, direction: "in", network: "GAX Arena", feeUsd: 0, status: "confirmed", note: "Recharge Arena.",
    });
    db.insert("notifications", { userId: user.id, type: "wallet", title: "Recharge Arena effectuée", body: `+${amount} ${symbol}.`, virtual: true, read: false });
    ok(ctx.res, { tx: tx.record, balances: tx.balances, refill: { capUsd: REFILL_CAP_USD, usedUsd: +(used + usd).toFixed(2) } });
  });

  // Envoi entre joueurs GAX : transfert interne instantané vers un pseudo (@pseudo) ou une adresse de wallet GAX.
  reg.post("/wallet/send", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const w = wallet.wallet(user.id, cleanString(b.walletId, 120));
    if (!w) throw new HttpError(404, "wallet_not_found", "Wallet introuvable.");
    const to = (cleanString(b.to, 120) || "").replace(/^@/, "");
    const symbol = cleanString(b.symbol, 10) || "GAX";
    const amount = Number(b.amount) || 0;
    if (!to || !(amount > 0)) throw new HttpError(400, "invalid_send", "Destinataire et montant requis.");
    const allWallets = Object.values(db.read("wallets"));
    let dest = allWallets.find((x) => String(x.address).toLowerCase() === to.toLowerCase());
    if (!dest) {
      const u = Object.values(db.read("users")).find((x) => String(x.username).toLowerCase() === to.toLowerCase());
      if (u) dest = wallet.walletsOf(u.id)[0];
    }
    if (!dest) throw new HttpError(404, "recipient_not_found", "Aucun joueur GAX ne correspond à ce pseudo ou à cette adresse.");
    if (dest.id === w.id) throw new HttpError(400, "same_wallet", "Choisissez un autre destinataire que vous-même.");
    const balance = w.balances[symbol]?.amount || 0;
    if (balance < amount) throw new HttpError(400, "insufficient_balance", "Solde insuffisant.");
    const usd = +(amount * (livePrice(symbol) || 0)).toFixed(2);
    const destUser = db.get("users", dest.userId);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "transfer_out", symbol, amount, usd, direction: "out", network: "GAX Arena", feeUsd: 0, status: "confirmed", note: `Envoi à ${destUser ? destUser.username : short(dest.address)}.`,
    });
    wallet.recordTransaction(dest.userId, dest.id, {
      type: "transfer_in", symbol, amount, usd, direction: "in", network: "GAX Arena", feeUsd: 0, status: "confirmed", note: `Reçu de ${user.username}.`,
    });
    const gaxPx = livePrice("GAX");
    db.insert("events", { userId: user.id, type: "wallet.send", detail: `Envoi ${amount} ${symbol} à ${destUser ? destUser.username : "un joueur"}.`, meta: { symbol, gax: gaxPx ? +(amount * (livePrice(symbol) || 0) / gaxPx).toFixed(4) : null } });
    db.insert("notifications", { userId: dest.userId, type: "wallet", title: "Vous avez reçu " + amount + " " + symbol + " 🎁", body: `De la part de ${user.username}.`, virtual: true, read: false });
    db.insert("notifications", { userId: user.id, type: "wallet", title: "Envoi confirmé", body: `${amount} ${symbol} envoyés à ${destUser ? destUser.username : short(dest.address)}.`, virtual: true, read: false });
    ok(ctx.res, { tx: tx.record, balances: tx.balances, recipient: destUser ? destUser.username : null });
  });

  reg.get("/wallet/history", (ctx) => {
    const user = requireAuth(ctx);
    const wallets = wallet.walletsOf(user.id);
    const all = wallets.flatMap((w) => (w.transactions || []).map((t) => ({ ...t, walletAddress: w.address, walletLabel: w.label })));
    all.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
    ok(ctx.res, { transactions: all.slice(0, 200), virtual: true });
  });

  reg.get("/wallet", (ctx) => {
    const user = requireAuth(ctx);
    const wallets = wallet.walletsOf(user.id).map((w) => {
      // Réévaluation au prix courant (réel si l'actif est connu, sinon référence).
      for (const [sym, b] of Object.entries(w.balances || {})) b.usd = +((b.amount || 0) * livePrice(sym)).toFixed(2);
      return w;
    });
    ok(ctx.res, { wallets, coins: COINS.map((c) => ({ ...c, price: livePrice(c.symbol), virtual: true })), marketSource: market.status().source });
  });

  function short(a) { return String(a).slice(0, 6) + "…" + String(a).slice(-4); }
}

module.exports = { register };
