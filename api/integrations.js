"use strict";
// GAX — API Plateformes de connexion (Steam / Epic / Rockstar / Wizard101).
// Les données renvoyées viennent des API officielles réelles quand le niveau le permet,
// sinon de la liaison manuelle (clairement déclarée). Aucune donnée n'est transmise aux
// jeux ; GAPIE de lecture uniquement, portée par les identifiants de l'utilisateur.
const { ok, requireAuth, readBody, cleanString, HttpError } = require("./router");

function epicApp() {
  const clientId = (process.env.GAX_EPIC_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GAX_EPIC_CLIENT_SECRET || "").trim();
  const base = (process.env.GAX_PUBLIC_URL || "").trim().replace(/\/+$/, "");
  if (!clientId || !clientSecret || !base) return null;
  return { clientId, clientSecret, redirectUri: base + "/api/integrations/epic/callback" };
}

function register(reg, services) {
  const { integrations, rewards } = services;

  // Vue agrégée : état des 4 plateformes + données réelles (ou liaison manuelle).
  reg.get("/integrations", (ctx) => {
    const user = requireAuth(ctx);
    ok(ctx.res, { platforms: integrations.summary(user.id), features: { steamServerKey: !!integrations.serverSteamKey(), epicOAuth: !!epicApp() }, virtual: false, note: "Plateformes réelles (Steam/Epic) ou liaison manuelle (Rockstar/Wizard101) — aucune donnée n'est envoyée aux jeux." });
  });

  // ----- Steam -----
  reg.post("/integrations/steam/connect", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const conn = await integrations.steamConnect(user.id, b.apiKey, b.steamId64, b.label);
    rewards.grant(user.id, { xp: 40, gems: 20, reason: "Connexion Steam (API réelle)" });
    ok(ctx.res, { conn, source: "steam-web-api", virtual: false }, 201);
  });

  reg.get("/integrations/steam/library", async (ctx) => {
    const user = requireAuth(ctx);
    const lib = await integrations.steamLibrary(user.id);
    ok(ctx.res, { ...lib });
  });

  reg.post("/integrations/steam/refresh", async (ctx) => {
    const user = requireAuth(ctx);
    const lib = await integrations.steamLibrary(user.id);
    ok(ctx.res, { refreshed: true, ...lib });
  });

  // ----- Epic (OAuth2 réel) -----
  reg.post("/integrations/epic/connect", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const conn = await integrations.epicConnect(user.id, b);
    rewards.grant(user.id, { xp: 40, gems: 20, reason: "Connexion Epic (OAuth2 réel)" });
    ok(ctx.res, { conn: { ...conn, epicToken: undefined }, entitlements: conn.entitlements || [], source: "epic-oauth2", virtual: false, note: "Token OAuth2 stocké pour vos lectures. En production : coffre fort (KMS)." }, 201);
  });

  // ----- Epic : « Se connecter avec Epic Games » (application Epic de GAX, variables d'env.) -----
  // GAX_EPIC_CLIENT_ID + GAX_EPIC_CLIENT_SECRET + GAX_PUBLIC_URL → flux OAuth2 complet en 1 clic.
  const epicStates = new Map(); // state -> { userId, exp }
  reg.get("/integrations/epic/authorize", (ctx) => {
    const user = requireAuth(ctx);
    const app = epicApp();
    if (!app) throw new HttpError(503, "epic_not_configured", "La connexion Epic Games en 1 clic n'est pas configurée sur ce serveur.");
    const state = require("crypto").randomBytes(16).toString("hex");
    for (const [k, v] of epicStates) if (v.exp < Date.now()) epicStates.delete(k);
    epicStates.set(state, { userId: user.id, exp: Date.now() + 10 * 60_000 });
    const url = "https://www.epicgames.com/id/authorize?" + new URLSearchParams({ client_id: app.clientId, response_type: "code", scope: "basic_profile", redirect_uri: app.redirectUri, state });
    ok(ctx.res, { url });
  });
  reg.get("/integrations/epic/callback", async (ctx) => {
    const go = (q) => { ctx.res.writeHead(302, { Location: "/#/integrations?epic=" + q }); ctx.res.end(); };
    const app = epicApp();
    const state = cleanString(ctx.query.state, 64);
    const code = cleanString(ctx.query.code, 512);
    const s = state && epicStates.get(state);
    if (state) epicStates.delete(state);
    if (!app || !s || s.exp < Date.now() || !code) return go("error");
    try {
      await integrations.epicConnect(s.userId, { clientId: app.clientId, clientSecret: app.clientSecret, code, redirectUri: app.redirectUri });
      rewards.grant(s.userId, { xp: 40, gems: 20, reason: "Connexion Epic Games" });
      go("ok");
    } catch { go("error"); }
  });

  // ----- Rockstar / Wizard101 (liaison manuelle) -----
  reg.post("/integrations/:platform/link", async (ctx) => {
    const user = requireAuth(ctx);
    const platform = cleanString(ctx.params.platform, 20);
    const b = await readBody(ctx.req);
    const conn = integrations.manualLink(user.id, platform, b);
    rewards.grant(user.id, { xp: 10, reason: "Liaison manuelle" });
    ok(ctx.res, { conn, virtual: false }, 201);
  });

  // ----- Révoquer une connexion -----
  reg.post("/integrations/:platform/disconnect", (ctx) => {
    const user = requireAuth(ctx);
    const platform = cleanString(ctx.params.platform, 20);
    const r = integrations.disconnect(user.id, platform);
    ok(ctx.res, r);
  });

  // ----- Icône capsule Steam (proxy local, CSP-safe) -----
  reg.get("/integrations/steam/img/:appid", async (ctx) => {
    const appid = cleanString(ctx.params.appid, 10);
    if (!/^\d+$/.test(appid)) throw new HttpError(400, "bad_appid", "AppID invalide.");
    if (services._steamImgCache?.has(appid)) {
      const c = services._steamImgCache.get(appid);
      ctx.res.writeHead(200, { "Content-Type": c.type, "Cache-Control": "public, max-age=3600" });
      return ctx.res.end(c.buf);
    }
    try {
      const r = await fetch("https://cdn.cloudflare.steamstatic.com/steam/apps/" + appid + "/capsule_231x87.jpg", { signal: AbortSignal.timeout(12000) });
      if (!r.ok) return ok(ctx.res, { null: true, note: "Icône indisponible." });
      const buf = Buffer.from(await r.arrayBuffer());
      if (!services._steamImgCache) services._steamImgCache = new Map();
      if (services._steamImgCache.size > 300) services._steamImgCache.clear();
      services._steamImgCache.set(appid, { buf, type: r.headers.get("content-type") || "image/jpeg" });
      ctx.res.writeHead(200, { "Content-Type": services._steamImgCache.get(appid).type, "Cache-Control": "public, max-age=3600" });
      ctx.res.end(buf);
    } catch {
      ok(ctx.res, { null: true, note: "Icône Steam injoignable." });
    }
  });

  // ----- Fiche d'une plateforme -----
  reg.get("/integrations/:platform", (ctx) => {
    const user = requireAuth(ctx);
    const platform = cleanString(ctx.params.platform, 20);
    const p = integrations.summary(user.id).find((x) => x.id === platform);
    if (!p) throw new HttpError(404, "not_found", "Plateforme inconnue.");
    ok(ctx.res, { platform: p, virtual: true });
  });
}

module.exports = { register };
