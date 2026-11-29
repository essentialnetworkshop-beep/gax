"use strict";
// GAX — Serveur principal. HTTP natif Node.js, zéro dépendance npm.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { DB } = require("./lib/db");
const { seed, COINS } = require("./lib/seed");
const { GameIntegrationEngine } = require("./lib/game-engine");
const { WalletService, NETWORKS } = require("./lib/wallet");
const { PriceEngine } = require("./lib/services");
const { RealMarketFeed } = require("./lib/market-data");
const { RealIntegrations } = require("./lib/real-integrations");
const { ProofService } = require("./lib/proofs");
const { AirdropService } = require("./lib/airdrop");
const { SocialEngagementService } = require("./lib/engagement");
const { ActivityService } = require("./lib/activity");
const { CryptoAnalysisService } = require("./lib/analysis");
const { RewardsService } = require("./lib/rewards");
const { DefiService } = require("./lib/defi");
const { createSessionStore, createRateLimiter, securityHeaders } = require("./lib/security");
const { createRouter, sendJson, fail, sessionFromRequest } = require("./api/router");

const PORT = Number(process.env.PORT) || 4399;
const DATA_DIR = process.env.GAX_DATA_DIR || path.join(__dirname, "data");
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_BODY = 1_000_000;

function deferApiResponse(res) {
  const writeHead = res.writeHead.bind(res);
  const end = res.end.bind(res);
  let pendingHead = null;
  let pendingEnd = null;
  res.writeHead = (...args) => {
    pendingHead = args;
    return res;
  };
  res.end = (...args) => {
    pendingEnd = args;
    return res;
  };
  return async (db) => {
    if (!pendingEnd) return;
    try {
      await db.flush();
    } catch (error) {
      console.error("GAX persistence failure:", error.message);
      res.removeHeader("Set-Cookie");
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      writeHead(503);
      end(JSON.stringify({ ok: false, error: "persistence_unavailable", message: "La sauvegarde des données est indisponible. Veuillez réessayer." }));
      return;
    }
    if (pendingHead) writeHead(...pendingHead);
    end(...pendingEnd);
  };
}

async function main() {
  const db = new DB(DATA_DIR);
  await db.initialize();
  const seedData = seed(db);
  await db.flush();
  const sessions = createSessionStore();
  const limiter = createRateLimiter({ max: 60, windowMs: 60_000 });

  const wallet = new WalletService(db, COINS);
  const engine = new GameIntegrationEngine(db, seedData);
  const price = new PriceEngine(db, wallet, COINS);
  const market = new RealMarketFeed(db);
  // Les prix « réels » (Binance/CoinGecko) priment pour la valorisation ; le moteur simulé
  // reste la source d'exécution des ordres limites (le GAX est un token interne de démo).
  wallet.setPricing((sym) => market.priceOf(sym) ?? price.priceOf(sym));
  market.onRefresh = () => price.fillOrders();
  // Le moteur d'exécution des ordres utilise le cours réel (Binance/CG) quand l'actif y est connu.
  price.setRealPricing((sym) => market.priceOf(sym));
  const integrations = new RealIntegrations(db);
  const rewards = new RewardsService(db, wallet);
  const defi = new DefiService(db, wallet, rewards);
  const airdrops = new AirdropService(db, rewards);
  airdrops.seedWelcome();
  airdrops.seedMegaCampaign();
  const engagement = new SocialEngagementService(db, rewards);
  const activity = new ActivityService(db, wallet);
  const analysis = new CryptoAnalysisService(market);
  const proofs = new ProofService(db, wallet, DATA_DIR, rewards);

  const services = { db, sessions, wallet, engine, limiter, seedData, price, market, integrations, proofs, airdrops, rewards, defi, engagement, activity, analysis, nowTs: () => new Date().toISOString() };

  const router = createRouter();
  require("./api/auth").register(router, { db, sessions, limiter });
  require("./api/dashboard").register(router, services);
  require("./api/wallet").register(router, services);
  require("./api/games").register(router, services);
  require("./api/market").register(router, services);
  require("./api/trade").register(router, services);
  require("./api/defi").register(router, services);
  require("./api/rewards").register(router, services);
  require("./api/integrations").register(router, services);
  require("./api/proofs").register(router, services);
  require("./api/airdrop").register(router, services);
  require("./api/engagement").register(router, services);
  require("./api/activity").register(router, services);
  require("./api/analysis").register(router, services);

  const server = http.createServer(async (req, res) => {
    securityHeaders(res);
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    const ip = req.socket.remoteAddress;

    // ----- API /api -----
    if (pathname.startsWith("/api/")) {
      // Les proxies d'images (icônes de pièces + capsules Steam) sont exemptés du rate limiter.
      if (!pathname.startsWith("/api/trade/coin-img/") && !pathname.startsWith("/api/integrations/steam/img/")) {
        const key = ip + ":" + pathname;
        if (!limiter(key)) return sendJson(res, 429, { ok: false, error: "rate_limited", message: "Trop de requêtes. Veuillez patienter." });
      }
      const m = router.match(req.method, pathname.replace(/^\/api/, "") || "/");
      const token = sessionFromRequest(req);
      const session = sessions.get(token);
      let user = null;
      if (session) user = db.get("users", session.userId);
      if (!user && session) sessions.destroy(token); // session orpheline
      const ctx = {
        req, res, ip,
        db, sessions, wallet, engine, limiter, seedData, price, market, integrations, proofs, airdrops, rewards, defi, engagement, activity, analysis,
        sessionToken: token, session, user: user || null,
        params: m.params,
        query: Object.fromEntries(url.searchParams),
      };
      if (!m) return sendJson(res, 404, { ok: false, error: "not_found", message: "Endpoint inconnu." });
      const finishApiResponse = db.remote ? deferApiResponse(res) : null;
      // Décote d'inactivité (lib/activity.js) :
      //  - toute requête authentifiée compte comme activité → l'horodatage (lastActivityAt)
      //    est rafraîchi ici (throttlé 30 min) ;
      //  - mais les routes qui CONTRÔLENT la décote (GET /activity, GET /dashboard/summary)
      //    et la simulation (POST /activity/simulate-inactivity) gèrent elles-mêmes l'ancre
      //    (ensureDecay lit l'ancre stockée AVANT tout rafraîchissement, puis la remet à zéro).
      //    On ne les pré-touch PAS, sinon la décote ne verrait plus d'inactivité.
      const anchorSelfManaged =
        pathname === "/api/activity" ||
        pathname === "/api/activity/simulate-inactivity" ||
        pathname === "/api/dashboard/summary";
      if (user && !anchorSelfManaged) activity.touch(user.id);
      try {
        await m.handler(ctx);
      } catch (err) {
        fail(res, err);
      }
      if (finishApiResponse) await finishApiResponse(db);
      return;
    }

    // ----- /healthz -----
    if (pathname === "/healthz") {
      return sendJson(res, 200, { ok: true, service: "gax", demo: true, time: new Date().toISOString() });
    }

    // ----- Statique (SPA) -----
    let filePath = path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname);
    const safe = filePath.startsWith(PUBLIC_DIR) ? filePath : path.join(PUBLIC_DIR, "index.html");
    fs.readFile(safe, (err, data) => {
      if (err) {
        // SPA fallback
        fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, d2) => {
          if (e2) return sendJson(res, 500, { ok: false, error: "no_frontend", message: "Frontend introuvable. Lancement : node server.js" });
          res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
          res.end(d2);
        });
        return;
      }
      const ext = path.extname(safe).toLowerCase();
      const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json", ".woff2": "font/woff2" };
      // .html/.js/.css : jamais de cache agressif (les correctifs se propagent au rechargement).
      const cacheControl = [".html", ".js", ".css"].includes(ext) ? "no-cache" : "public, max-age=3600";
      res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": cacheControl });
      res.end(data);
    });
  });

  server.listen(PORT, () => {
    console.log("==============================================================");
    console.log("  GAX — Gaming Asset Exchange");
    console.log("  ONE GAMING WORLD. ONE WALLET. ONE ECONOMY.");
    console.log("==============================================================");
    console.log(`  Interface :  http://localhost:${PORT}`);
    console.log(`  API        :  http://localhost:${PORT}/api/...`);
    console.log(`  Health     :  http://localhost:${PORT}/healthz`);
    console.log(`  Données    :  ${DATA_DIR} (base JSON persistante)`);
    console.log("");
    console.log("  ⚠️  MODE DÉMONSTRATION — voir /rapport final :");
    console.log("  - Wallet : non-custodial SIMULÉ (seed côté client, aucune clé serveur).");
    console.log("  - Jeux   : données de démo (aucune API officielle réelle).");
    console.log("  - Crypto : PRIX & GRAPHIQUES RÉELS (Binance + CoinGecko), repli simulé");
    console.log("            si les réseaux publics sont indisponibles (jamais de transaction réelle).");
    console.log("==============================================================\n");
  });

  const shutdown = () => {
    server.close(async () => {
      try {
        await db.flush();
      } catch (error) {
        console.error("GAX persistence failure during shutdown:", error.message);
        process.exitCode = 1;
      }
      price.close();
      market.close();
      integrations.close();
      db.close();
      process.exit(process.exitCode || 0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((error) => {
  console.error("GAX startup failed:", error.message);
  process.exitCode = 1;
});
