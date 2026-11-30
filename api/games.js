"use strict";
// GAX — API Game Hub : bibliothèque de jeux, recherche, connect/sync/déconnexion.
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");

function register(reg, services) {
  const { db, engine, wallet } = services;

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
    if (!g) throw new HttpError(404, "not_found", "Jeu introuvable.");
    const caps = engine.listCapabilities(g.id);
    ok(ctx.res, { game: g, capabilities: caps.capabilities, officialApi: caps.officialApi });
  });

  // ---------- Connexion à un jeu (OAuth simulé / suivi manuel) ----------
  reg.post("/games/:gameId/connect", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const result = engine.connect(user.id, ctx.params.gameId, { method: b.method });
    if (!result.ok) throw new HttpError(400, result.error, "Impossible de connecter ce jeu.");
    const g = db.get("game_lib", ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.connected", detail: `Jeu ${g.name} connecté.` });
    db.insert("notifications", { userId: user.id, type: "game", title: `Jeu ${g.name} connecté`, body: result.connection.message, demo: result.simulated, read: false });
    ok(ctx.res, { connection: result.connection, simulated: result.simulated });
  });

  reg.post("/games/:gameId/disconnect", async (ctx) => {
    const user = requireAuth(ctx);
    engine.disconnect(user.id, ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.disconnected", detail: "Jeu déconnecté." });
    ok(ctx.res, { disconnected: true });
  });

  reg.post("/games/:gameId/revoke", async (ctx) => {
    const user = requireAuth(ctx);
    engine.revoke(user.id, ctx.params.gameId);
    db.insert("events", { userId: user.id, type: "game.revoked", detail: "Autorisations révoquées." });
    ok(ctx.res, { revoked: true });
  });

  // ---------- Synchronisation (virtuel) ----------
  reg.post("/games/:gameId/sync", async (ctx) => {
    const user = requireAuth(ctx);
    const result = await engine.sync(user.id, ctx.params.gameId);
    if (!result.ok) {
      if (result.error === "revoked") throw new HttpError(403, "revoked", "Connexion révoquée — reconnectez le jeu.");
      throw new HttpError(400, result.error, "Synchronisation impossible.");
    }
    // Stocke le résultat de sync (données virtuelles) dans la connexion pour l'agrégation dashboard
    const connKey = `${user.id}:${ctx.params.gameId}`;
    db.patch("connections", connKey, { lastSyncAssets: { valuation: result.valuation, assets: result.assets.length } });
    // Crédit des récompenses dans le wallet par défaut (virtuel)
    const wallets = wallet.walletsOf(user.id);
    if (wallets.length && result.rewards.length) {
      const g = db.get("game_lib", ctx.params.gameId);
      for (const r of result.rewards) {
        const tx = wallet.creditGameReward(user.id, wallets[0].id, { ...r, source: g.name });
        db.insert("events", { userId: user.id, type: "wallet.game_reward", detail: `Récompense ${g.name} (virtuel).` });
      }
    }
    db.insert("notifications", { userId: user.id, type: "game", title: "Synchronisation réussie", body: `${result.assets.length} actifs virtuels détectés — valeur estimée ${result.valuation.totalUsd} USD.`, demo: true, read: false });
    ok(ctx.res, result);
  });

  // ---------- Valeur estimée d'un actif sélectionné (virtuel) ----------
  reg.get("/games/:gameId/estimate", (ctx) => {
    const user = requireAuth(ctx);
    const assets = ctx.query.assets ? ctx.query.assets.split(",") : [];
    const g = db.get("game_lib", ctx.params.gameId);
    if (!g) throw new HttpError(404, "not_found", "Jeu introuvable.");
    ok(ctx.res, { estimate: engine.estimate(ctx.params.gameId, assets), demo: true });
  });
}

module.exports = { register };
