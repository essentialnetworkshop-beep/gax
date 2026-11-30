"use strict";
// GAX — API Services exclusifs : Elite, Coffre, Saison (quêtes + classement), Profil joueur, Estimation.
const { ok, requireAuth, readBody, HttpError } = require("./router");

function register(reg, services) {
  const { exclusive } = services;

  // ---------- GAX Elite ----------
  reg.get("/exclusive/elite", (ctx) => ok(ctx.res, exclusive.eliteStatus(requireAuth(ctx).id)));
  reg.post("/exclusive/elite/trial", (ctx) => ok(ctx.res, exclusive.startTrial(requireAuth(ctx).id)));
  reg.post("/exclusive/elite/gems", (ctx) => ok(ctx.res, exclusive.unlockWithGems(requireAuth(ctx).id)));
  // Paiement réel : volontairement non branché tant que Stripe n'est pas configuré.
  reg.post("/exclusive/elite/checkout", (ctx) => {
    requireAuth(ctx);
    throw new HttpError(501, "payment_unavailable", "Le paiement par carte arrive bientôt (intégration Stripe en préparation). Aucun montant n'a été débité.", { provider: "stripe", comingSoon: true });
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
