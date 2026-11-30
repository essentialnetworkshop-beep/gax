"use strict";
// GAX — API Game Hub : bibliothèque de jeux, recherche, connect/sync/déconnexion.
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");
const { COINS } = require("../lib/seed");
const { currencyOf } = require("../lib/game-currency");

function register(reg, services) {
  const { db, engine, wallet, pricer, integrations } = services;

  const sumBalance = (wallets, sym) => wallets.reduce((s, w) => s + ((w.balances && w.balances[sym] && w.balances[sym].amount) || 0), 0);
  const joinedOf = (userId, gameId) => {
    const c = db.get("connections", `${userId}:${gameId}`);
    return c && c.status !== "revoked" && c.status !== "disconnected" ? c : null;
  };

  // ---------- Espace « Jeux » : catalogue complet + soldes + plateformes liables ----------
  reg.get("/games/catalog", (ctx) => {
    const user = requireAuth(ctx);
    const wallets = wallet.walletsOf(user.id);
    const gaxPrice = pricer.priceOf("GAX");
    const worlds = Object.values(db.read("game_lib")).filter((g) => g.currency).map((g) => {
      const c = joinedOf(user.id, g.id);
      const balance = +sumBalance(wallets, g.currency.code).toFixed(6);
      return {
        id: g.id, name: g.name, genre: g.genre, description: g.description, featured: !!g.featured,
        assetTypes: g.assetTypes, theme: g.theme,
        currency: { ...g.currency, priceUsd: pricer.priceOf(g.currency.code) },
        balance, valueGax: +(balance * g.currency.gaxRate).toFixed(4),
        joined: !!c, lastSyncAt: c ? c.lastSyncAt || null : null,
        collectionUsd: c && c.lastSyncAssets && c.lastSyncAssets.valuation ? c.lastSyncAssets.valuation.totalUsd : 0,
      };
    });
    const platforms = integrations ? integrations.summary(user.id).map((p) => ({
      id: p.id, name: p.name, level: p.level, badge: p.badge, connected: p.connected,
      label: p.data && p.data.label || null,
      games: p.data && p.data.library ? (p.data.library.top || []).map((x) => ({ name: x.name, playtimeMin: x.playtimeForever || 0 })) : [],
      gameCount: p.data && p.data.library ? p.data.library.count : (p.data && p.data.entitlementCount) || 0,
    })) : [];
    const targets = COINS.map((c) => ({ symbol: c.symbol, name: c.name, icon: c.icon, priceUsd: pricer.priceOf(c.symbol), balance: +sumBalance(wallets, c.symbol).toFixed(6) }));
    ok(ctx.res, {
      worlds, platforms, targets,
      gaxPrice, feePct: pricer.FEE_PCT, hasWallet: wallets.length > 0,
      totals: { worlds: worlds.length, joined: worlds.filter((w) => w.joined).length, valueGax: +worlds.reduce((s, w) => s + w.valueGax, 0).toFixed(4) },
      virtual: true,
      note: "Monnaies de jeu GAX Arena : soldes internes sans valeur monétaire, convertibles uniquement à l'intérieur de GAX.",
    });
  });

  // Validation commune d'une conversion depuis/vers la monnaie d'un monde.
  function prepareConversion(user, gameId, b) {
    const g = db.get("game_lib", gameId);
    if (!g || !g.currency) throw new HttpError(404, "not_found", "Monde introuvable.");
    const code = g.currency.code;
    const from = cleanString(b.from, 10).toUpperCase();
    const to = cleanString(b.to, 10).toUpperCase();
    const amount = Number(b.amount);
    const coinOk = (s) => COINS.some((c) => c.symbol === s);
    if (!((from === code && coinOk(to)) || (to === code && coinOk(from))))
      throw new HttpError(400, "bad_pair", `Conversion possible uniquement entre ${g.currency.name} (${code}) et un actif du wallet (GAX, USDT, ETH…).`);
    if (!(amount > 0) || !Number.isFinite(amount)) throw new HttpError(400, "invalid_amount", "Indiquez un montant positif.");
    if (to === code && !joinedOf(user.id, g.id)) throw new HttpError(403, "not_joined", `Rejoins d'abord ${g.name} pour recevoir des ${g.currency.name}.`);
    const q = pricer.quote(from, to, amount);
    if (q.error) throw new HttpError(400, q.error, q.message);
    if (!(q.out > 0)) throw new HttpError(400, "too_small", "Montant trop faible une fois les frais déduits.");
    return { g, q };
  }

  reg.post("/games/:gameId/convert/quote", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const { g, q } = prepareConversion(user, ctx.params.gameId, b);
    const wallets = wallet.walletsOf(user.id);
    const available = +sumBalance(wallets, q.from).toFixed(6);
    ok(ctx.res, { quote: q, available, sufficient: available >= q.amount, currency: g.currency, virtual: true });
  });

  reg.post("/games/:gameId/convert", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const { g, q } = prepareConversion(user, ctx.params.gameId, b);
    const wallets = wallet.walletsOf(user.id);
    if (!wallets.length) throw new HttpError(400, "no_wallet", "Crée d'abord ton wallet GAX pour convertir.");
    const w = wallets.find((x) => ((x.balances[q.from] || {}).amount || 0) >= q.amount);
    if (!w) throw new HttpError(400, "insufficient_balance", `Solde ${q.from} insuffisant (disponible : ${+sumBalance(wallets, q.from).toFixed(6)}).`);
    wallet.adjust(user.id, w.id, q.from, -q.amount, -q.amount * q.pFrom);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "convert", symbol: q.to, amount: q.out, usd: +(q.out * q.pTo).toFixed(2), direction: "in", status: "confirmed",
      note: `Conversion ${g.name} : ${q.amount} ${q.from} → ${q.out} ${q.to} (taux ${q.rate}, frais 0,5 %).`,
    });
    if (services.rewards) services.rewards.grant(user.id, { xp: 10, reason: "Conversion " + g.name });
    db.insert("events", { userId: user.id, type: "game.convert", detail: `Conversion ${q.from}→${q.to} (${g.name}).`, meta: { game: g.name, from: q.from, to: q.to, gax: q.valueGax } });
    db.insert("notifications", { userId: user.id, type: "game", title: "Conversion réussie", body: `${q.amount} ${q.from} → ${q.out} ${q.to}.`, virtual: true, read: false });
    const after = wallet.walletsOf(user.id);
    ok(ctx.res, {
      tx: tx.record, quote: q,
      balances: { [q.from]: +sumBalance(after, q.from).toFixed(6), [q.to]: +sumBalance(after, q.to).toFixed(6) },
      virtual: true,
    }, 201);
  });

  // ---------- Bibliothèque & recherche ----------
  reg.get("/games", (ctx) => {
    const q = (ctx.query.q || "").toLowerCase().trim();
    const genre = cleanString(ctx.query.genre, 30);
    const platform = cleanString(ctx.query.platform, 30);
    const blockchain = cleanString(ctx.query.blockchain, 30);
    const assetType = cleanString(ctx.query.assetType, 30);
    let list = engine.compatSummary();
    if (q) list = list.filter((g) => g.name.toLowerCase().includes(q) || g.slug.includes(q));
    if (genre) list = list.filter((g) => g.genre === genre);
    if (platform) list = list.filter((g) => g.platforms.includes(platform));
    if (blockchain) list = list.filter((g) => g.blockchain === blockchain);
    if (assetType) list = list.filter((g) => g.assetTypes.includes(assetType));
    ok(ctx.res, { games: list, filters: { q, genre, platform, blockchain, assetType } });
  });

  // ---------- État des connexions (route littérale, avant :gameId) ----------
  reg.get("/games/connections", (ctx) => {
    const user = requireAuth(ctx);
    const t = db.read("connections");
    const conns = Object.values(t).filter((c) => c.userId === user.id).map((c) => ({ ...c, lastSyncAssets: undefined }));
    ok(ctx.res, { connections: conns });
  });

  reg.get("/games/:gameId", (ctx) => {
    const g = db.get("game_lib", ctx.params.gameId);
    if (!g) throw new HttpError(404, "not_found", "Monde introuvable.");
    const caps = engine.listCapabilities(g.id);
    ok(ctx.res, { game: g, capabilities: caps.capabilities, officialApi: caps.officialApi });
  });

  // ---------- Rejoindre un monde GAX Arena ----------
  reg.post("/games/:gameId/connect", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const result = engine.connect(user.id, ctx.params.gameId, { method: b.method });
    if (!result.ok) throw new HttpError(400, result.error, "Impossible de rejoindre ce monde.");
    const g = db.get("game_lib", ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.connected", detail: `Monde ${g.name} rejoint.` });
    db.insert("notifications", { userId: user.id, type: "game", title: `Bienvenue dans ${g.name}`, body: result.connection.message, virtual: result.virtual, read: false });
    ok(ctx.res, { connection: result.connection, virtual: result.virtual });
  });

  reg.post("/games/:gameId/disconnect", async (ctx) => {
    const user = requireAuth(ctx);
    engine.disconnect(user.id, ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.disconnected", detail: "Monde quitté." });
    ok(ctx.res, { disconnected: true });
  });

  reg.post("/games/:gameId/revoke", async (ctx) => {
    const user = requireAuth(ctx);
    engine.revoke(user.id, ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.revoked", detail: "Autorisations révoquées." });
    ok(ctx.res, { revoked: true });
  });

  // ---------- Synchronisation ----------
  reg.post("/games/:gameId/sync", async (ctx) => {
    const user = requireAuth(ctx);
    const result = await engine.sync(user.id, ctx.params.gameId);
    if (!result.ok) {
      if (result.error === "revoked") throw new HttpError(403, "revoked", "Rejoignez à nouveau ce monde pour repartir en expédition.");
      throw new HttpError(400, result.error, "Expédition impossible pour le moment.");
    }
    // Stocke le résultat de l'expédition dans la liaison pour l'agrégation du tableau de bord
    const connKey = `${user.id}:${ctx.params.gameId}`;
    db.patch("connections", connKey, { lastSyncAssets: { valuation: result.valuation, assets: result.assets.length } });
    // Crédit des récompenses dans le wallet par défaut
    const wallets = wallet.walletsOf(user.id);
    if (wallets.length && result.rewards.length) {
      const g = db.get("game_lib", ctx.params.gameId);
      for (const r of result.rewards) {
        const tx = wallet.creditGameReward(user.id, wallets[0].id, { ...r, source: g.name });
        db.insert("events", { userId: user.id, type: "wallet.game_reward", detail: `Récompense ${g.name}.` });
      }
    }
    db.insert("notifications", { userId: user.id, type: "game", title: "Expédition réussie", body: `${result.assets.length} objets de collection récoltés.`, virtual: true, read: false });
    ok(ctx.res, result);
  });

  // ---------- Valeur estimée d'un actif sélectionné ----------
  reg.get("/games/:gameId/estimate", (ctx) => {
    const user = requireAuth(ctx);
    const assets = ctx.query.assets ? ctx.query.assets.split(",") : [];
    const g = db.get("game_lib", ctx.params.gameId);
    if (!g) throw new HttpError(404, "not_found", "Monde introuvable.");
    ok(ctx.res, { estimate: engine.estimate(ctx.params.gameId, assets), virtual: true });
  });
}

module.exports = { register };
