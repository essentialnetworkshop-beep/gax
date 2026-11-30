"use strict";
// GAX — API Analyse du marché (Phase 9).
//  - GET /analysis         : vue d'ensemble — régime objectif, 4 buckets de
//    suggestions (raisons chiffrées), surcouche géopolitique curatée,
//    secteurs + overlays, méthode transparente, top 250 scoré.
//  - GET /analysis/asset/:sym : fiche détaillée (score décomposé + bougies 4 h
//    + événements du secteur).
//  Public (données de marché) — aucune route n'exige de session.
const { ok, cleanString, HttpError } = require("./router");

function register(reg, services) {
  const { analysis } = services;

  reg.get("/analysis", (ctx) => {
    const d = analysis.market();
    ok(ctx.res, d);
  });

  reg.get("/analysis/asset/:sym", async (ctx) => {
    const sym = cleanString(ctx.params.sym, 12).toUpperCase();
    if (!sym) throw new HttpError(400, "symbol_required", "Paramètre sym requis.");
    const d = await analysis.asset(sym);
    ok(ctx.res, d);
  });
}

module.exports = { register };
