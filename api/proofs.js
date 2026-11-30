"use strict";
// GAX — API Preuves (capture d'écran de trésorerie) + conversion en GAX (virtuel).
// Routes : /proofs/summary, /proofs, /proofs/:id/img, /proofs/:id/convert, /proofs/:id/cancel.
// La soumission d'image utilise un body JSON avec data URI base64 (limite adaptée),
// le reste respecte la limite standard.
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");

function register(reg, services) {
  const { proofs, rewards } = services;

  reg.get("/proofs/summary", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, proofs.summary(user.id));
  });

  reg.get("/proofs", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, { proofs: proofs.listProofs(user.id), demo: true });
  });

  // Soumission : body plus volumineux (image base64 ≤ ~5,5 Mo) — limite dédiée.
  reg.post("/proofs", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req, 5_600_000);
    const rec = proofs.createProof(user.id, b);
    rewards.grant(user.id, { xp: 20, reason: "Dépôt de preuve" });
    ok(ctx.res, { proof: { ...rec, integrityStatus: "ok" }, caps: { dailyMax: proofs.dailyMax, maxUsdPerProof: proofs.maxUsdPerProof }, demo: true, note: "Preuve hachée (SHA-256) — intégrité re-vérifiable. La conversion reste une accréditation en mode virtuel." }, 201);
  });

  reg.get("/proofs/:id/img", (ctx) => {
    const user = requireAuth(ctx);
    const id = cleanString(ctx.params.id, 30);
    const out = proofs.readImage(user.id, id);
    ctx.res.writeHead(200, { "Content-Type": out.mime, "Content-Length": out.buf.length, "Cache-Control": "no-store" });
    ctx.res.end(out.buf);
  });

  reg.post("/proofs/:id/convert", (ctx) => {
    const user = requireAuth(ctx);
    const id = cleanString(ctx.params.id, 30);
    const r = proofs.convert(user.id, id);
    ok(ctx.res, r);
  });

  reg.post("/proofs/:id/cancel", (ctx) => {
    const user = requireAuth(ctx);
    const id = cleanString(ctx.params.id, 30);
    const p = proofs.cancel(user.id, id);
    ok(ctx.res, { proof: p });
  });
}

module.exports = { register };
