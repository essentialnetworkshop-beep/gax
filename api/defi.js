"use strict";
// GAX — API Services DeFi (staking, lending, borrowing — virtuel).
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");

function register(reg, services) {
  const { defi, db } = services;

  reg.get("/defi/services", (ctx) => {
    ok(ctx.res, defi.services());
  });

  reg.get("/defi/positions", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, { positions: defi.positionsOf(user.id), demo: true });
  });

  reg.post("/defi/:serviceId/open", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const amount = Number(b.amount);
    const pos = defi.openPosition(user.id, ctx.params.serviceId, amount, b.payWith);
    ok(ctx.res, { position: pos }, 201);
  });

  reg.post("/defi/:serviceId/close", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const positionId = cleanString(b.positionId, 40);
    const withdraw = b.withdraw !== false;
    if (!positionId) throw new HttpError(400, "position_id_required", "positionId requis.");
    const res = defi.closePosition(user.id, positionId, withdraw);
    ok(ctx.res, res);
  });
}

module.exports = { register };
