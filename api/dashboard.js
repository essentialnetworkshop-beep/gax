"use strict";
// GAX — API Dashboard (agrégation), Notifications, Profil/Paramètres.
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");
const { COINS } = require("../lib/seed");
const { byCode } = require("../lib/game-currency");
const { safeEqual } = require("../lib/security");

function register(reg, services) {
  const { db, wallet, engine, activity } = services;

  // ---------- Dashboard (agrégé) ----------
  reg.get("/dashboard/summary", async (ctx) => {
    const user = requireAuth(ctx);
    // Décote d'inactivité différée : appliquée ici si le seuil de 24 h est atteint.
    const decayApplied = activity ? activity.ensureDecay(user.id) : { applied: false, days: 0, pct: 0, gax: 0 };
    const wallets = wallet.walletsOf(user.id);
    const priceOf = (s) => (services.pricer ? services.pricer.priceOf(s) : null) ?? (COINS.find((c) => c.symbol === s) || { price: 0 }).price;

    let walletUsd = 0, walletAmount = 0;
    const walletBreakdown = {};
    for (const w of wallets) {
      for (const [sym, b] of Object.entries(w.balances || {})) {
        const usd = +((b.amount || 0) * priceOf(sym)).toFixed(2);
        walletUsd += usd;
        walletAmount += b.amount || 0;
        walletBreakdown[sym] = { usd: (walletBreakdown[sym]?.usd || 0) + usd, amount: (walletBreakdown[sym]?.amount || 0) + (b.amount || 0) };
      }
    }

    // Nature de chaque actif (pour la répartition : GAX, crypto, monnaie de monde)
    for (const sym of Object.keys(walletBreakdown)) {
      const gc = byCode(sym), coin = COINS.find((c) => c.symbol === sym);
      const g = gc ? db.get("game_lib", gc.gameId) : null;
      Object.assign(walletBreakdown[sym], gc
        ? { kind: "game", name: gc.name, icon: gc.icon, world: g ? g.name : null, color: g && g.theme ? g.theme.c1 : null }
        : { kind: sym === "GAX" ? "gax" : "crypto", name: coin ? coin.name : sym, icon: coin ? coin.icon : sym[0] });
    }

    // Actifs de jeux connectés (synchronisés) — valeurs en Mode Arena
    const connT = db.read("connections");
    const gameConnections = Object.values(connT).filter((c) => c.userId === user.id && c.status !== "revoked");
    let gamesUsd = 0;
    const byGame = gameConnections.map((c) => {
      const g = db.get("game_lib", c.gameId) || {};
      let value = 0;
      const lastAssets = c.lastSyncAssets;
      if (lastAssets && lastAssets.valuation) value = lastAssets.valuation.totalUsd;
      gamesUsd += value;
      return { gameId: c.gameId, name: g.name, status: c.status, lastSyncAt: c.lastSyncAt, valueUsd: value, virtual: c.virtual !== false };
    });

    const totalUsd = +(walletUsd + gamesUsd).toFixed(2);
    const recentTxs = wallets.flatMap((w) => (w.transactions || []).slice(0, 6));
    recentTxs.sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));

    const events = Object.values(db.read("events")).filter((e) => e.userId === user.id).slice(0, 20).reverse();
    const notifications = Object.values(db.read("notifications")).filter((n) => n.userId === user.id).slice(0, 30).reverse();

    ok(ctx.res, {
      user: { id: user.id, username: user.username, email: user.email, totpEnabled: user.totpEnabled, emailVerified: user.emailVerified },
      rewards: {
        xp: user.xp || 0,
        gems: user.gems || 0,
        level: Math.floor((user.xp || 0) / 500) + 1,
        virtual: true,
      },
      portfolio: {
        totalUsd,
        wallet: { usd: +walletUsd.toFixed(2), amount: +walletAmount.toFixed(4), bySymbol: walletBreakdown },
        games: { usd: +gamesUsd.toFixed(2), count: gameConnections.length, byGame },
        pending: wallets.flatMap((w) => wallet.pendingOf(user.id, w.id)),
        virtual: true,
        note: "Valeurs en Mode Arena — pas de données on-chain ni de données de jeu réelles.",
      },
      recentTxs: recentTxs,
      alerts: events.filter((e) => ["auth.2fa_enabled", "auth.password_reset", "auth.2fa_failed"].includes(e.type)).slice(0, 5),
      notifications,
      market: { global: services.market ? services.market.globalInfo() : null, mode: services.market ? services.market.status().mode : "offline", topMovers: services.market ? services.market.top(100).sort((a, b) => Math.abs(b.change24h ?? 0) - Math.abs(a.change24h ?? 0)).slice(0, 6).map((x) => ({ symbol: x.symbol, name: x.name, change24h: x.change24h, price: x.price })) : [] },
      activity: activity ? activity.status(user.id) : null,
      decayApplied: decayApplied.applied ? decayApplied : null,
    });
  });

  // ---------- Notifications ----------
  reg.get("/notifications", (ctx) => {
    const user = requireAuth(ctx);
    const n = Object.values(db.read("notifications")).filter((x) => x.userId === user.id).reverse();
    ok(ctx.res, { notifications: n.slice(0, 50) });
  });

  reg.post("/notifications/read", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    if (b.all) {
      db.update("notifications", (t) => { for (const n of Object.values(t)) if (n.userId === user.id) n.read = true; });
    } else if (b.id) {
      db.patch("notifications", b.id, { read: true });
    }
    ok(ctx.res, { ok: true });
  });

  // ---------- Profil / Paramètres ----------
  reg.get("/profile", (ctx) => {
    const user = requireAuth(ctx);
    const { passwordHash, totpSecret, ...safe } = user;
    ok(ctx.res, { profile: safe, preferences: safe.preferences });
  });

  reg.patch("/profile", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const changes = {};
    if (b.username) { const v = cleanString(b.username, 30); if (v) changes.username = v; }
    if (b.country) { const v = cleanString(b.country, 30); if (v) changes.country = v; }
    if (b.avatar) changes.avatar = cleanString(b.avatar, 200);
    if (b.preferences) changes.preferences = { ...user.preferences, ...b.preferences };
    const u = db.patch("users", user.id, changes);
    ok(ctx.res, { profile: { id: u.id, username: u.username, country: u.country, avatar: u.avatar, preferences: u.preferences } });
  });

  reg.post("/profile/change-password", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const { verifyPassword, hashPassword } = require("../lib/security");
    const cur = typeof b.currentPassword === "string" ? b.currentPassword : null;
    const next = typeof b.newPassword === "string" ? b.newPassword : null;
    if (!cur || !next || next.length < 8) throw new HttpError(400, "invalid", "Mot de passe actuel requis + nouveau (min 8).");
    if (!verifyPassword(cur, user.passwordHash)) throw new HttpError(401, "bad_password", "Mot de passe actuel incorrect.");
    db.patch("users", user.id, { passwordHash: hashPassword(next) });
    db.insert("events", { userId: user.id, type: "auth.password_changed", detail: "Mot de passe modifié." });
    ok(ctx.res, { changed: true });
  });

  reg.post("/profile/verify-email", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const taskId = cleanString(b.taskId, 40);
    const code = String(b.code || "").replace(/\D/g, "");
    const current = db.get("users", user.id);
    const task = taskId ? db.get("recovery_tasks", taskId) : current.emailVerificationTaskId ? db.get("recovery_tasks", current.emailVerificationTaskId) : null;
    if (!task || task.kind !== "email_verification" || task.used || task.userId !== user.id) throw new HttpError(400, "invalid_code", "Code de vérification invalide ou déjà utilisé.");
    if (task.expiresAt && Date.now() > task.expiresAt) throw new HttpError(410, "task_expired", "Code expiré : demandez-en un nouveau.");
    if (!safeEqual(task.code, code)) throw new HttpError(401, "code_mismatch", "Code de vérification incorrect.");
    db.patch("recovery_tasks", task.id, { used: true });
    db.patch("users", user.id, { emailVerified: true, emailVerificationTaskId: null });
    db.insert("events", { userId: user.id, type: "account.email_verified", detail: "Email vérifié." });
    ok(ctx.res, { verified: true });
  });
}

module.exports = { register };
