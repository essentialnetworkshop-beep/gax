"use strict";
// GAX — API Trading.
//  - /trade/prices, /trade/top, /trade/global… servent les données RÉELLES du flux
//    (Binance + CoinGecko), avec repli simulé clairement marqué (source/mode dans la réponse).
//  - /trade/swap, /trade/orders, /trade/history restent des opérations virtuelles
//    (aucun marché réel n'est exécuté), marquées demo:true.
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");

function register(reg, services) {
  const { price, market, wallet, rewards, db } = services;

  // ---------- Statut des flux (public) ----------
  reg.get("/trade/status", (ctx) => {
    ok(ctx.res, { ...market.status(), demo: true, note: "Mode des flux de données : live (réel) / replay (dernier cache) / offline (simulé)." });
  });

  // ---------- Statistiques globales (temps réel CoinGecko) ----------
  reg.get("/trade/global", (ctx) => {
    const g = market.globalInfo();
    ok(ctx.res, g ? g : { null: true, note: "Statistiques globales en cours de chargement (réseau public).", demo: true });
  });

  // ---------- Top 100 mondial par capitalisation ----------
  reg.get("/trade/top", (ctx) => {
    const limit = Math.max(1, Math.min(250, Number(ctx.query.limit) || 100));
    const rows = market.top(limit).map((r) => ({
      ...r,
      imgLocal: r.cgId ? "/api/trade/coin-img/" + encodeURIComponent(r.cgId) : null, // CSP 'self' : passer par le cache serveur
    }));
    const source = rows[0]?.source || "sim";
    ok(ctx.res, {
      coins: rows, source,
      demo: source === "sim",
      note: source === "sim" ? "Réseaux publics indisponibles — prix simulés (virtuel)." : "Données réelles (Binance / CoinGecko).",
    });
  });

  // ---------- Recherche locale (cache top 100) ----------
  reg.get("/trade/search", (ctx) => {
    const q = cleanString(ctx.query.q, 20);
    const rows = market.search(q).map((r) => ({ ...r, imgLocal: r.cgId ? "/api/trade/coin-img/" + encodeURIComponent(r.cgId) : null }));
    ok(ctx.res, { coins: rows, source: rows[0]?.source || "sim", demo: rows[0]?.source === "sim" });
  });

  // ---------- Bougies OHLCV (Binance) ----------
  reg.get("/trade/klines", async (ctx) => {
    const symbol = cleanString(ctx.query.symbol, 10).toUpperCase();
    const interval = cleanString(ctx.query.interval, 8) || "1h";
    const limit = Number(ctx.query.limit) || 96;
    if (!symbol) throw new HttpError(400, "symbol_required", "Paramètre symbol requis.");
    const data = await market.klines(symbol, interval, limit);
    ok(ctx.res, { ...data, demo: data.source === "sim" });
  });

  // ---------- Carnet de profondeur (Binance) ----------
  reg.get("/trade/depth", async (ctx) => {
    const symbol = cleanString(ctx.query.symbol, 10).toUpperCase();
    if (!symbol) throw new HttpError(400, "symbol_required", "Paramètre symbol requis.");
    const data = await market.depth(symbol);
    ok(ctx.res, { ...data, demo: data.source === "sim" });
  });

  // ---------- Dernières exécutions (Binance /trades) ----------
  reg.get("/trade/trades", async (ctx) => {
    const symbol = cleanString(ctx.query.symbol, 10).toUpperCase();
    if (!symbol) throw new HttpError(400, "symbol_required", "Paramètre symbol requis.");
    const data = await market.recentTrades(symbol, Number(ctx.query.limit) || 20);
    ok(ctx.res, { ...data, demo: data.source === "sim" });
  });

  // ---------- Icônes officielles (cache CoinGecko, CSP 'self') ----------
  reg.get("/trade/coin-img/:id", async (ctx) => {
    const id = cleanString(ctx.params.id, 60);
    const hit = await market.image(id);
    if (!hit) return ok(ctx.res, { null: true, note: "Icône indisponible." });
    ctx.res.writeHead(200, { "Content-Type": hit.type, "Cache-Control": "public, max-age=3600" });
    ctx.res.end(hit.buf);
  });

  // ---------- Citations (ticker, graphique, swap) ----------
  // Top réel + GAX (token interne simulé par le moteur de prix en mode virtuel).
  reg.get("/trade/prices", (ctx) => {
    const rows = market.top(24).map((r) => ({
      symbol: r.symbol, name: r.name, rank: r.rank,
      price: r.price, changePct: r.change24h ?? 0,
      high: r.high24h ?? 0, low: r.low24h ?? 0,
      volume24h: r.volume24h ?? 0, marketCap: r.marketCap ?? null,
      icon: r.image ? `/api/trade/coin-img/${encodeURIComponent(r.cgId)}` : null,
      spark: r.spark || [],
      source: r.source || "sim",
    })).filter((r) => r.symbol !== "GAX"); // le GAX est ajouté depuis le moteur ci-dessous (pas de doublon)
    const gax = price.priceOf("GAX");
    if (gax) rows.push({ symbol: "GAX", name: "GAX Token", rank: 999, price: gax, changePct: 0, high: 0, low: 0, volume24h: 0, marketCap: null, icon: null, spark: [], source: "sim", demo: true });
    const source = rows[0]?.source || "sim";
    ok(ctx.res, { quotes: rows, source, demo: source === "sim", note: "Prix réels (Binance/CoinGecko) + GAX simulé (virtuel)." });
  });

  // ---------- Conversion estimée (sur cours réel quand l'actif est connu) ----------
  reg.post("/trade/convert", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const from = cleanString(b.from, 10).toUpperCase();
    const to = cleanString(b.to, 10).toUpperCase();
    const amount = Number(b.amount);
    if (!from || !to || !(amount > 0)) throw new HttpError(400, "invalid", "from/to/amount requis.");
    const pFrom = market.priceOf(from) ?? price.priceOf(from);
    const pTo = market.priceOf(to) ?? price.priceOf(to);
    if (!pFrom || !pTo) throw new HttpError(404, "unknown_pair", "Actif inconnu (ajoutez-le dans le top 100 ou le wallet).");
    const usdIn = amount * pFrom;
    const feePct = 0.005; // 0,5 % de spread (mode virtuel — aucune exécution réelle)
    ok(ctx.res, {
      usdIn: +usdIn.toFixed(2),
      out: +((usdIn * (1 - feePct)) / pTo).toFixed(6),
      rate: +(pFrom / pTo).toFixed(8),
      feePct, demo: true,
      priceSource: (market.priceOf(from) ? "real" : "sim") + "→" + (market.priceOf(to) ? "real" : "sim"),
    });
  });

  // ---------- Swap (virtuel, non on-chain) ----------
  reg.post("/trade/swap", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const from = cleanString(b.from, 10).toUpperCase();
    const to = cleanString(b.to, 10).toUpperCase();
    const amount = Number(b.amount);
    if (!from || !to || from === to || !(amount > 0)) throw new HttpError(400, "invalid_swap", "Choisissez deux actifs distincts.");
    const pFrom = market.priceOf(from) ?? price.priceOf(from);
    const pTo = market.priceOf(to) ?? price.priceOf(to);
    if (!pFrom || !pTo) throw new HttpError(404, "unknown_pair", "Actif inconnu.");
    const wallets = wallet.walletsOf(user.id);
    if (!wallets.length) throw new HttpError(400, "no_wallet", "Créez d'abord un wallet.");
    const w = wallets[0];
    const bal = (w.balances[from] || { amount: 0 }).amount;
    if (bal < amount) throw new HttpError(400, "insufficient", `Solde ${from} insuffisant (${bal}).`);
    const usdIn = amount * pFrom;
    const out = +((usdIn * 0.995) / pTo).toFixed(6);
    wallet.adjust(user.id, w.id, from, -amount, -amount * pFrom);
    wallet.adjust(user.id, w.id, to, out, out * pTo);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "swap", symbol: to, amount: out, usd: +usdIn.toFixed(2), direction: "in",
      status: "confirmed", note: `Swap ${amount} ${from} → ${out} ${to} (virtuel, cours ${market.priceOf(from) ? "réel" : "simulé"}).`,
    });
    rewards.grant(user.id, { xp: 15, gems: 10, reason: "Swap" });
    db.insert("trades", { userId: user.id, kind: "swap", symbol: to, side: "buy", amount: out, price: +(pFrom / pTo).toFixed(8), status: "confirmed", demo: true });
    db.insert("events", { userId: user.id, type: "trade.swap", detail: `Swap ${from}→${to} (virtuel).` });
    db.insert("notifications", { userId: user.id, type: "trade", title: "Swap exécuté (virtuel)", body: `${amount} ${from} → ${out} ${to}.`, demo: true, read: false });
    ok(ctx.res, { tx: tx.record, conversion: { usdIn: +usdIn.toFixed(2), out, rate: +(pFrom / pTo).toFixed(8), feePct: 0.005 }, demo: true });
  });

  // ---------- Ordres limites (exécutés par le moteur simulé — virtuel) ----------
  reg.post("/trade/orders", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const side = cleanString(b.side, 4);
    const symbol = cleanString(b.symbol, 10).toUpperCase();
    const amount = Number(b.amount);
    const limitPrice = Number(b.limitPrice);
    if (!side || !["buy", "sell"].includes(side)) throw new HttpError(400, "bad_side", "side = buy|sell.");
    if (!symbol || !(amount > 0) || !(limitPrice > 0)) throw new HttpError(400, "invalid_order", "symbole, montant et prix limite requis.");
    const o = db.insert("orders", {
      userId: user.id, side, symbol, amount, limitPrice, status: "open",
      createdAt: new Date().toISOString(), demo: true,
      note: "Exécuté par le moteur de prix GAX (virtuel) quand le cours traverse la limite.",
    });
    rewards.grant(user.id, { xp: 5, reason: "Ordre placé" });
    ok(ctx.res, { order: o }, 201);
  });

  reg.get("/trade/orders", (ctx) => {
    const user = requireAuth(ctx);
    const t = db.read("orders");
    const orders = Object.values(t).filter((o) => o.userId === user.id).sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    const withLive = orders.map((o) => {
      const live = market.priceOf(o.symbol) ?? price.priceOf(o.symbol) ?? 0;
      return { ...o, livePrice: live };
    });
    ok(ctx.res, { orders: withLive, demo: true });
  });

  reg.post("/trade/orders/:id/cancel", (ctx) => {
    const user = requireAuth(ctx);
    const o = db.get("orders", ctx.params.id);
    if (!o || o.userId !== user.id) throw new HttpError(404, "not_found", "Ordre introuvable.");
    if (o.status !== "open") throw new HttpError(409, "not_open", "Ordre déjà exécuté ou annulé.");
    db.patch("orders", o.id, { status: "canceled", canceledAt: new Date().toISOString() });
    ok(ctx.res, { canceled: true });
  });

  reg.get("/trade/history", (ctx) => {
    const user = requireAuth(ctx);
    const t = db.read("trades");
    const hist = Object.values(t).filter((x) => x.userId === user.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    ok(ctx.res, { history: hist.slice(0, 200), demo: true });
  });
}

module.exports = { register };
