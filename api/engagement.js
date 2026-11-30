"use strict";
// GAX — API Engagement social (Mega Airdrop Genesis, GAX Arena).
// Toutes les routes sont authentifiées. Le service vérifie le fairplay
// (domaine du réseau, 1 post/jour, plafond quotidien) et alimente les
// points qui déverrouillent la campagne Mega + les paliers.
//
//   GET  /engagement          — vue agrégée : réseaux + post du jour + fairplay + mes stats/paliers/classement
//   POST /engagement/verify   — déclarer une publication (network + postUrl optionnel)
//   POST /engagement/claim-tier/:n — réclamer un palier atteint
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");
const { createRateLimiter } = require("../lib/security");

function register(reg, services) {
  const { engagement } = services;

  reg.get("/engagement", async (ctx) => {
    const user = requireAuth(ctx);
    // Revérifie à la volée les publications en attente arrivées à échéance.
    try { await engagement.recheckPending(user.id); } catch { /* best effort */ }
    ok(ctx.res, engagement.summary(user.id));
  });

  // Soumission : 201 si vérifiée en ligne, 202 si en attente (réseau illisible), 4xx si refusée.
  const verifyLimiter = createRateLimiter({ max: 12, windowMs: 10 * 60_000 });
  reg.post("/engagement/verify", async (ctx) => {
    const user = requireAuth(ctx);
    if (!verifyLimiter("eng:" + user.id)) throw new HttpError(429, "rate_limited", "Trop de tentatives : réessaie dans quelques minutes.");
    const b = await readBody(ctx.req, 20_000);
    const r = await engagement.verify(user.id, b);
    ok(ctx.res, r, r.status === "pending" ? 202 : 201);
  });

  // « Revérifier maintenant » : relance la lecture des publications en attente du joueur.
  const recheckLimiter = createRateLimiter({ max: 4, windowMs: 10 * 60_000 });
  reg.post("/engagement/recheck", async (ctx) => {
    const user = requireAuth(ctx);
    if (!recheckLimiter("recheck:" + user.id)) throw new HttpError(429, "rate_limited", "Revérification déjà demandée : réessaie dans quelques minutes.");
    const results = await engagement.recheckPending(user.id, true);
    ok(ctx.res, { results, summary: engagement.summary(user.id) });
  });

  reg.post("/engagement/claim-tier/:n", async (ctx) => {
    const user = requireAuth(ctx);
    const n = cleanString(ctx.params.n, 4);
    const r = engagement.claimTier(user.id, n);
    ok(ctx.res, r, 201);
  });
}

module.exports = { register };
