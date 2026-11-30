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

function register(reg, services) {
  const { engagement } = services;

  reg.get("/engagement", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, engagement.summary(user.id));
  });

  reg.post("/engagement/verify", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req, 20_000);
    const r = engagement.verify(user.id, b);
    ok(ctx.res, r, 201);
  });

  reg.post("/engagement/claim-tier/:n", async (ctx) => {
    const user = requireAuth(ctx);
    const n = cleanString(ctx.params.n, 4);
    const r = engagement.claimTier(user.id, n);
    ok(ctx.res, r, 201);
  });
}

module.exports = { register };
