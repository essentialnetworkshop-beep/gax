"use strict";
// GAX — API Activité & rétention des gains (décote d'inactivité).
//
//   GET  /activity            — état de l'utilisateur : règle, GAX total, jours
//     d'inactivité, scénarios hypothétiques ; applique la décote différée si
//     due (transaction wallet « inactivity_decay » tracée + notification).
//   POST /activity/simulate-inactivity — remonte l'ancre d'activité
//     de N jours pour tester le mécanisme.
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");

function register(reg, services) {
  const { activity } = services;

  reg.get("/activity", (ctx) => {
    const user = requireAuth(ctx);
    const decay = activity.ensureDecay(user.id);
    const s = activity.status(user.id);
    ok(ctx.res, { ...s, decayApplied: decay.applied ? decay : null });
  });

  // Outil de recette (développement uniquement) : indisponible en production.
  reg.post("/activity/simulate-inactivity", async (ctx) => {
    if (process.env.NODE_ENV === "production") throw new HttpError(404, "not_found", "Route inconnue.");
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req, 4_000);
    const r = activity.simulateInactivity(user.id, b.days || 1);
    ok(ctx.res, r, 201);
  });
}

module.exports = { register };
