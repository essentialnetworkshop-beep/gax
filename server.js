"use strict";
// GAX — Serveur principal. HTTP natif Node.js, zéro dépendance npm.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { DB } = require("./lib/db");
const { seed, COINS } = require("./lib/seed");
const { GameIntegrationEngine } = require("./lib/game-engine");
const { WalletService, NETWORKS } = require("./lib/wallet");
const { createPricer } = require("./lib/game-currency");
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
const { ExclusiveService } = require("./lib/exclusive");
const PKG = require("./package.json");
const { createSessionStore, createRateLimiter, securityHeaders } = require("./lib/security");
const { createRouter, sendJson, fail, sessionFromRequest, readBody, HttpError } = require("./api/router");
const { AsyncLocalStorage } = require("async_hooks");
const { LiveHub } = require("./lib/live");

// Actions sans événement métier dédié : journalisées quand la requête POST réussit sans en avoir produit.
const GENERIC_ACTIONS = [
  [/^\/auth\/logout$/, "auth.logout", "Déconnexion."],
  [/^\/market\/offer$/, "market.listed", "Objet mis en vente sur la Marketplace."],
  [/^\/market\/[^/]+\/cancel$/, "market.unlisted", "Annonce retirée."],
  [/^\/trade\/orders$/, "trade.order", "Ordre limite placé."],
  [/^\/trade\/orders\/[^/]+\/cancel$/, "trade.order_canceled", "Ordre limite annulé."],
  [/^\/defi\/[^/]+\/open$/, "defi.open", "Position DeFi ouverte."],
  [/^\/defi\/[^/]+\/close$/, "defi.close", "Position DeFi clôturée."],
  [/^\/wallet\/deposit$/, "wallet.deposit", "Recharge Arena."],
  [/^\/rewards\/daily$/, "rewards.daily", "Récompense quotidienne réclamée."],
  [/^\/rewards\/battlepass\/claim$/, "rewards.daily", "Palier de battle pass réclamé."],
  [/^\/exclusive\/season\/claim$/, "season.claim", "Récompense de saison réclamée."],
  [/^\/exclusive\/elite\/(trial|gems)$/, "elite.activated", "GAX Elite activé."],
];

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

function serveVideo(req, res, filePath, type) {
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) return sendJson(res, 404, { ok: false, error: "not_found", message: "Ressource introuvable." });
    const size = st.size;
    const base = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=604800" };
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || "").trim());
    if (m && (m[1] || m[2])) {
      let start = m[1] ? parseInt(m[1], 10) : size - parseInt(m[2], 10);
      let end = m[1] && m[2] ? parseInt(m[2], 10) : size - 1;
      if (!m[1]) start = Math.max(0, start);
      end = Math.min(end, size - 1);
      if (start > end || start >= size) { res.writeHead(416, { ...base, "Content-Range": `bytes */${size}` }); return res.end(); }
      res.writeHead(206, { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(filePath, { start, end }).pipe(res);
    }
    res.writeHead(200, { ...base, "Content-Length": size });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
}

function decodeURIComponentSafe(p) {
  try { return decodeURIComponent(p); } catch { return p; }
}

/** Origine publique pour le SEO (balises canoniques, Open Graph, sitemap). */
function publicOrigin(req) {
  if (process.env.GAX_PUBLIC_URL) return process.env.GAX_PUBLIC_URL.replace(/\/+$/, "");
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0].trim().replace(/[^a-zA-Z0-9.:-]/g, "");
  return proto + "://" + host;
}

let INDEX_TEMPLATE = null;
function serveIndex(req, res, status) {
  try {
    if (!INDEX_TEMPLATE || process.env.NODE_ENV !== "production") INDEX_TEMPLATE = fs.readFileSync(path.join(PUBLIC_DIR, "index.html"), "utf8");
  } catch {
    return sendJson(res, 500, { ok: false, error: "no_frontend", message: "Frontend introuvable. Lancement : node server.js" });
  }
  const html = INDEX_TEMPLATE.split("{{ORIGIN}}").join(publicOrigin(req)).split("{{VERSION}}").join(PKG.version);
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" });
  res.end(req.method === "HEAD" ? undefined : html);
}

async function main() {
  const db = new DB(DATA_DIR);
  await db.initialize();
  const seedData = seed(db);
  await db.flush();
  const sessions = createSessionStore();
  // Activité en direct (tableau de bord privé « GAX Live ») : chaque événement métier est diffusé.
  const live = new LiveHub({ db });
  const reqStore = new AsyncLocalStorage();
  const insertRaw = db.insert.bind(db);
  db.insert = (name, record) => {
    const rec = insertRaw(name, record);
    if (name === "events" && rec) {
      let shown = null;
      try { shown = live.fromDbEvent(rec); } catch {}
      const st = reqStore.getStore();
      if (st && shown) st.events++; // les gains internes masqués (rewards.grant) ne comptent pas
    }
    return rec;
  };
  const limiter = createRateLimiter({ max: 60, windowMs: 60_000 });

  const wallet = new WalletService(db, COINS);
  const engine = new GameIntegrationEngine(db, seedData);
  const price = new PriceEngine(db, wallet, COINS);
  const market = new RealMarketFeed(db);
  // Les prix « réels » (Binance/CoinGecko) priment pour la valorisation ; le moteur simulé
  // reste la source d'exécution des ordres limites (le GAX est la monnaie interne de GAX Arena).
  // Moteur de conversion unique (cours réels, GAX interne, monnaies des mondes GAX Arena).
  const pricer = createPricer({ market, price });
  wallet.setPricing(pricer.priceOf);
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
  // Revérification périodique des publications sociales « en attente de vérification ».
  const recheckTimer = setInterval(() => { engagement.recheckPending().catch(() => {}); }, 10 * 60_000);
  if (recheckTimer.unref) recheckTimer.unref();
  const activity = new ActivityService(db, wallet);
  const analysis = new CryptoAnalysisService(market);
  const proofs = new ProofService(db, wallet, DATA_DIR, rewards);
  const exclusive = new ExclusiveService(db, wallet, rewards,
    pricer.priceOf,
    (sym) => (pricer.sourceOf(sym) === "real" ? "real" : "virtual"));

  const services = { db, sessions, pricer, wallet, engine, limiter, seedData, price, market, integrations, proofs, airdrops, rewards, defi, engagement, activity, analysis, exclusive, nowTs: () => new Date().toISOString() };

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
  require("./api/exclusive").register(router, services);
  require("./api/site").register(router, services);

  const server = http.createServer(async (req, res) => {
    securityHeaders(res);
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;
    const ip = req.socket.remoteAddress;

    // ----- Présence publique + accès admin « en direct » (hors routeur : flux SSE non différé) -----
    if (pathname === "/api/presence/beat" || pathname.startsWith("/api/admin/live/")) {
      const s = sessions.get(sessionFromRequest(req));
      const u = s ? db.get("users", s.userId) : null;
      try { await live.handle(req, res, url, u || null, readBody); }
      catch { if (!res.headersSent) sendJson(res, 404, { ok: false, error: "not_found", message: "Endpoint inconnu." }); }
      return;
    }

    // ----- API /api -----
    if (pathname.startsWith("/api/")) {
      // Santé (tableau de bord privé) : volume, statut et latence de chaque requête API.
      const t0 = process.hrtime.bigint();
      res.on("finish", () => {
        try {
          const ms = Number(process.hrtime.bigint() - t0) / 1e6;
          const route = req.method + " " + pathname.replace(/^\/api/, "").split("/").map((seg) => (/^[A-Za-z0-9_-]{12,}$/.test(seg) || /\d/.test(seg) && seg.length >= 6 ? ":id" : seg)).join("/").slice(0, 80);
          live.analytics.request({ status: res.statusCode, ms: Math.round(ms * 10) / 10, route });
        } catch {}
      });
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
        db, sessions, wallet, engine, limiter, seedData, price, market, integrations, proofs, airdrops, rewards, defi, engagement, activity, analysis, exclusive,
        sessionToken: token, session, user: user || null,
        params: m ? m.params : {},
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
      const st = { events: 0 };
      let status = 200;
      await reqStore.run(st, async () => {
        try {
          await m.handler(ctx);
        } catch (err) {
          status = err instanceof HttpError || (err && typeof err === "object" && err.status && err.message) ? err.status : 500;
          fail(res, err);
        }
      });
      if (finishApiResponse) await finishApiResponse(db);
      status = Math.max(status, res.statusCode || 0);
      const apiPath = pathname.replace(/^\/api/, "");
      if (status >= 500) live.emit("server.error", { userId: user ? user.id : null, detail: req.method + " " + apiPath.replace(/\/[A-Za-z0-9_-]{12,}/g, "/:id") + " → " + status });
      else if (req.method === "POST" && status < 400 && !st.events) {
        const g = GENERIC_ACTIONS.find(([re]) => re.test(apiPath));
        if (g && user) db.insert("events", { userId: user.id, type: g[1], detail: g[2] });
        if (g && user && db.remote) db.flush().catch(() => {});
      }
      return;
    }

    // ----- /healthz -----
    if (pathname === "/healthz") {
      return sendJson(res, 200, { ok: true, service: "gax", version: PKG.version, edition: "officielle", virtualAssets: true, persistence: db.remote ? "supabase" : "local", time: new Date().toISOString() });
    }

    // ----- SEO : robots.txt + sitemap.xml (origine publique déduite de GAX_PUBLIC_URL ou de la requête) -----
    if (pathname === "/robots.txt") {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      return res.end(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${publicOrigin(req)}/sitemap.xml\n`);
    }
    if (pathname === "/sitemap.xml") {
      const o = publicOrigin(req);
      const pages = ["", "#/elite", "#/legal", "#/cgu", "#/privacy", "#/contact"];
      const urls = pages.map((p) => `  <url><loc>${o}/${p}</loc><changefreq>weekly</changefreq></url>`).join("\n");
      res.writeHead(200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
      return res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
    }

    // ----- Statique (SPA) -----
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { ok: false, error: "method_not_allowed", message: "Méthode non autorisée." });
    const isRoot = pathname === "/" || pathname === "/index.html";
    const filePath = path.normalize(path.join(PUBLIC_DIR, isRoot ? "index.html" : decodeURIComponentSafe(pathname)));
    if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return serveIndex(req, res, 404);
    if (filePath.endsWith("index.html")) return serveIndex(req, res, isRoot ? 200 : 404);
    // Vidéos : streaming avec requêtes Range (lecture progressive, mobile/Safari).
    const vext = path.extname(filePath).toLowerCase();
    if (vext === ".mp4" || vext === ".webm") return serveVideo(req, res, filePath, vext === ".mp4" ? "video/mp4" : "video/webm");
    fs.readFile(filePath, (err, data) => {
      if (err) {
        // Fichier statique manquant : 404 sec. Chemin « page » inconnu : page 404 de la SPA.
        if (path.extname(pathname)) return sendJson(res, 404, { ok: false, error: "not_found", message: "Ressource introuvable." });
        return serveIndex(req, res, 404);
      }
      const ext = path.extname(filePath).toLowerCase();
      const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
      // .html/.js/.css : revalidation (les correctifs se propagent au rechargement) ; polices : cache long.
      const cacheControl = [".html", ".js", ".css"].includes(ext) ? "no-cache" : ext === ".woff2" ? "public, max-age=31536000, immutable" : "public, max-age=86400";
      res.writeHead(200, { "Content-Type": types[ext] || "application/octet-stream", "Cache-Control": cacheControl });
      res.end(req.method === "HEAD" ? undefined : data);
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
    console.log(db.remote
      ? "  Données    :  Supabase (snapshot distant, persistant entre les redémarrages) — cache local " + DATA_DIR
      : `  Données    :  ${DATA_DIR} (fichiers JSON locaux — non persistants sur un hébergement éphémère)`);
    console.log("");
    console.log(`  Édition officielle v${PKG.version}`);
    console.log("  - Marché crypto : cours, graphiques et carnets RÉELS (Binance + CoinGecko).");
    console.log("  - Wallet GAX, token GAX, marketplace, DeFi, airdrops : GAX Arena (monnaie de jeu interne, aucune transaction réelle).");
    console.log("  - Paiements : aucun (GAX Arena est gratuit, monnaie de jeu sans valeur monétaire).");
    console.log("==============================================================\n");
  });

  const shutdown = () => {
    try { live.analytics.closeIdle(); live.analytics.save(true); } catch {}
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
