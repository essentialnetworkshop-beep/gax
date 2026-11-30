"use strict";
// GAX — API Airdrop (campagnes, réclamation, création, historique).
// Routes (toutes authentifiées) :
//   GET  /airdrops            — liste publique des campagnes (statut courant)
//   GET  /airdrops/summary    — vue agrégée : campagnes + mes réclamations + totaux
//   GET  /airdrops/:id        — fiche d'une campagne
//   POST /airdrops/:id/claim  — réclamer (une seule fois, qualification requise)
//   POST /airdrops            — créer une campagne (virtuel, plafonds appliqués)
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");

function register(reg, services) {
  const { airdrops, rewards } = services;

  reg.get("/airdrops", (ctx) => {
    requireAuth(ctx);
    ok(ctx.res, { campaigns: airdrops.list(), demo: true, note: "Campagnes d'airdrop en mode virtuel (GAX/gemmes virtuels)." });
  });

  reg.get("/airdrops/summary", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, airdrops.summary(user.id));
  });

  reg.get("/airdrops/:id", (ctx) => {
    const user = requireAuth(ctx);
    const id = cleanString(ctx.params.id, 40);
    const c = airdrops.get(id);
    const elig = airdrops.eligibility(user.id, c);
    const alreadyClaimed = !!(c.claims && c.claims[user.id]);
    ok(ctx.res, { campaign: c, eligibility: elig, alreadyClaimed });
  });

  reg.post("/airdrops/:id/claim", (ctx) => {
    const user = requireAuth(ctx);
    const id = cleanString(ctx.params.id, 40);
    const r = airdrops.claim(user.id, id);
    rewards.grant(user.id, { xp: 10, reason: "Réclamation d'airdrop" });
    ok(ctx.res, r, 201);
  });

  reg.post("/airdrops", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const r = airdrops.create(user.id, b);
    rewards.grant(user.id, { xp: 25, reason: "Création d'airdrop" });
    ok(ctx.res, r, 201);
  });
}

module.exports = { register };
