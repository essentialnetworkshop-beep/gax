"use strict";
// GAX — API Récompenses : résumé, quotidien (streak), roue, battle pass, minage.
const { ok, requireAuth, readBody, HttpError } = require("./router");

function register(reg, services) {
  const { rewards, db } = services;

  // ---------- Résumé global ----------
  reg.get("/rewards/summary", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, rewards.summary(user.id));
  });

  // ---------- Quotidien ----------
  reg.post("/rewards/daily", (ctx) => {
    const user = requireAuth(ctx);
    const status = rewards.dailyStatus(user.id);
    const res = rewards.claimDaily(user.id);
    ok(ctx.res, { claimed: true, daily: status, state: res });
  });

  // ---------- Coffret de démarrage (commencer sans rien) ----------
  reg.get("/rewards/gift", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, rewards.starterGiftStatus(user.id));
  });

  reg.post("/rewards/gift/claim", (ctx) => {
    const user = requireAuth(ctx);
    const res = rewards.claimStarterGift(user.id);
    ok(ctx.res, res);
  });

  // ---------- Roue de chance ----------
  reg.post("/rewards/wheel/spin", (ctx) => {
    const user = requireAuth(ctx);
    const res = rewards.spinWheel(user.id);
    ok(ctx.res, res);
  });

  // ---------- Battle pass ----------
  reg.post("/rewards/battlepass/claim", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const tier = Number(b.tier);
    const track = b.track === "premium" ? "premium" : "free";
    const res = rewards.claimTier(user.id, tier, track);
    ok(ctx.res, res);
  });

  reg.post("/rewards/battlepass/premium", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const payWith = b.payWith === "gems" ? "gems" : "gax";
    const res = rewards.unlockPremium(user.id, payWith);
    ok(ctx.res, res);
  });

  // ---------- Minage ----------
  reg.post("/rewards/mining/start", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const res = rewards.startMining(user.id, b.rigId || "eco");
    ok(ctx.res, res, 201);
  });

  reg.post("/rewards/mining/boost", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const res = rewards.boostMining(user.id, String(b.minerId || ""));
    ok(ctx.res, res);
  });

  reg.post("/rewards/mining/claim", (ctx) => {
    const user = requireAuth(ctx);
    const res = rewards.claimMining(user.id);
    ok(ctx.res, res);
  });
}

module.exports = { register };
