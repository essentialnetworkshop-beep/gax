"use strict";
// GAX — API Services exclusifs : Elite, Coffre, Saison (quêtes + classement), Profil joueur, Estimation.
const { ok, requireAuth, readBody, HttpError } = require("./router");

function register(reg, services) {
  const { exclusive } = services;

  // ---------- GAX Elite ----------
  reg.get("/exclusive/elite", (ctx) => ok(ctx.res, exclusive.eliteStatus(requireAuth(ctx).id)));
  reg.post("/exclusive/elite/trial", (ctx) => ok(ctx.res, exclusive.startTrial(requireAuth(ctx).id)));
  reg.post("/exclusive/elite/gems", (ctx) => ok(ctx.res, exclusive.unlockWithGems(requireAuth(ctx).id)));
  // Aucun paiement : GAX Elite s'obtient en jouant (essai gratuit ou gemmes gagnées).
  reg.post("/exclusive/elite/checkout", (ctx) => {
    requireAuth(ctx);
    throw new HttpError(410, "no_payment", "GAX Elite ne s'achète pas : activez l'essai gratuit ou débloquez-le avec vos gemmes. Aucun paiement n'est jamais demandé.");
  });

  // ---------- Coffre d'objets rares ----------
  reg.get("/exclusive/vault", (ctx) => ok(ctx.res, exclusive.vaultStatus(requireAuth(ctx).id)));
  reg.post("/exclusive/vault/open", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    ok(ctx.res, exclusive.openChest(user.id, String(b.chestId || "")));
  });

  // ---------- Saison : quêtes + classement ----------
  reg.get("/exclusive/season", (ctx) => ok(ctx.res, exclusive.seasonStatus(requireAuth(ctx).id)));
  reg.post("/exclusive/season/claim", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    ok(ctx.res, exclusive.claimQuest(user.id, String(b.questId || "")));
  });
  reg.get("/exclusive/leaderboard", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, exclusive.leaderboard(undefined, 50, user.id));
  });

  // ---------- Profil joueur + estimation d'inventaire ----------
  reg.get("/exclusive/profile", (ctx) => ok(ctx.res, exclusive.profile(requireAuth(ctx).id)));
  reg.get("/exclusive/valuation", (ctx) => ok(ctx.res, exclusive.valuation(requireAuth(ctx).id)));
}

module.exports = { register };
