"use strict";
// GAX Live — tableau de bord PRIVÉ de l'activité en direct de GAX.
// Service séparé (Node natif, zéro dépendance). Le navigateur ne parle qu'à ce serveur :
// les appels à l'API admin de GAX partent d'ici (proxy), avec le token admin gardé côté serveur.
//
// Sécurité :
//  - aucune page de tableau de bord ni aucun script servi sans session valide ;
//  - connexion par le token admin (comparaison à temps constant), puis cookie de session
//    signé HttpOnly + Secure + SameSite=Strict (le token ne reste jamais dans le navigateur) ;
//  - anti-bruteforce : verrouillage progressif par client + verrou global ;
//  - HTTPS forcé (redirection si x-forwarded-proto=http), HSTS, CSP stricte, X-Frame-Options DENY,
//    noindex (X-Robots-Tag + robots.txt), aucun cache.
const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 4500;
const API = String(process.env.GAX_API_URL || "https://gax-poss.onrender.com").replace(/\/+$/, "");
const ADMIN_TOKEN = process.env.GAX_ADMIN_TOKEN || "";
const ORIGIN = String(process.env.GAX_LIVE_ORIGIN || "").replace(/\/+$/, "");
const SECRET = process.env.LIVE_SESSION_SECRET && process.env.LIVE_SESSION_SECRET.length >= 32
  ? process.env.LIVE_SESSION_SECRET
  : crypto.createHmac("sha256", ADMIN_TOKEN || crypto.randomBytes(32)).update("gax-live-session").digest("hex");
const SESSION_MS = Number(process.env.LIVE_SESSION_HOURS || 12) * 3600_000;
const COOKIE = "__Host-gax_live";
const PUB = path.join(__dirname, "public");
const MAX_STREAMS = 4;
const HKEY = crypto.randomBytes(32);

const sessions = new Map(); // id -> { exp }
const fails = new Map(); // clé client -> { n, until, last }
let globalFails = []; // horodatages des échecs (1 h glissante)
let globalLockUntil = 0;
let streams = 0;

// ---------- Utilitaires ----------
const now = () => Date.now();
function hmac(v) { return crypto.createHmac("sha256", SECRET).update(String(v)).digest("base64url"); }
function tokenOk(given) {
  if (!ADMIN_TOKEN || ADMIN_TOKEN.length < 24 || !given) return false;
  const a = crypto.createHmac("sha256", HKEY).update(String(given)).digest();
  const b = crypto.createHmac("sha256", HKEY).update(ADMIN_TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}
function clientKey(req) {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : String(req.socket.remoteAddress || "?");
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
function sessionOf(req) {
  const raw = parseCookies(req)[COOKIE];
  if (!raw) return null;
  const [id, sig] = raw.split(".");
  if (!id || !sig) return null;
  const good = hmac(id);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const s = sessions.get(id);
  if (!s || s.exp < now()) { sessions.delete(id); return null; }
  return { id, ...s };
}
function setSessionCookie(res, id, maxAgeSec) {
  const v = id ? id + "." + hmac(id) : "";
  res.setHeader("Set-Cookie", `${COOKIE}=${v}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`);
}
function security(res) {
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; manifest-src 'none'");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin"); // "no-referrer" ferait envoyer « Origin: null » au formulaire de connexion
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
  res.setHeader("Cache-Control", "no-store");
}
function send(res, status, type, body) { res.writeHead(status, { "Content-Type": type }); res.end(body); }
function json(res, status, obj) { send(res, status, "application/json; charset=utf-8", JSON.stringify(obj)); }
function notFound(res) { send(res, 404, "text/plain; charset=utf-8", "Introuvable."); }
function readForm(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("too_large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(new URLSearchParams(Buffer.concat(chunks).toString("utf8"))));
    req.on("error", reject);
  });
}
function expectedOrigin(req) {
  if (ORIGIN) return ORIGIN;
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  return proto + "://" + String(req.headers.host || "");
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (o) return o === expectedOrigin(req);
  const r = req.headers.referer;
  if (r) { try { return new URL(r).origin === expectedOrigin(req); } catch { return false; } }
  return false; // les navigateurs envoient toujours Origin sur un POST de formulaire
}

// ---------- Anti-bruteforce ----------
function lockRemaining(req) {
  const t = now();
  if (globalLockUntil > t) return globalLockUntil - t;
  const f = fails.get(clientKey(req));
  return f && f.until > t ? f.until - t : 0;
}
function registerFail(req) {
  const t = now(), k = clientKey(req);
  const f = fails.get(k) || { n: 0, until: 0, last: 0 };
  if (t - f.last > 24 * 3600_000) f.n = 0;
  f.n++; f.last = t;
  // 3 essais libres, puis 30 s, 1 min, 2 min, 4 min… jusqu'à 1 h.
  if (f.n >= 3) f.until = t + Math.min(3600_000, 30_000 * Math.pow(2, f.n - 3));
  fails.set(k, f);
  globalFails = globalFails.filter((x) => t - x < 3600_000);
  globalFails.push(t);
  if (globalFails.length >= 50) globalLockUntil = t + 15 * 60_000; // attaque distribuée : pause globale
}
function clearFails(req) { fails.delete(clientKey(req)); }
setInterval(() => {
  const t = now();
  for (const [k, s] of sessions) if (s.exp < t) sessions.delete(k);
  for (const [k, f] of fails) if (t - f.last > 24 * 3600_000) fails.delete(k);
}, 60_000).unref();

// ---------- Pages ----------
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function loginPage(msg, kind) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Accès privé</title><link rel="stylesheet" href="/login.css"><link rel="icon" href="/favicon.svg"></head>
<body><main class="login"><form method="post" action="/login" class="box" autocomplete="off">
<div class="logo" aria-hidden="true"><span></span></div><h1>Accès privé</h1>
<p class="sub">Espace réservé. Saisis ta clé d'accès.</p>
${msg ? `<p class="msg ${kind || "err"}" role="alert">${esc(msg)}</p>` : ""}
<label for="t">Clé d'accès</label><input id="t" name="token" type="password" required minlength="24" maxlength="256" autocomplete="current-password" autofocus>
<button type="submit">Entrer</button></form></main></body></html>`;
}
function dashboardPage() {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>GAX Live</title><link rel="stylesheet" href="/app.css"><link rel="icon" href="/favicon.svg"></head>
<body><div id="app"></div><script src="/app.js"></script></body></html>`;
}
const STATIC_PUBLIC = { "/login.css": "text/css; charset=utf-8", "/favicon.svg": "image/svg+xml", "/fonts/inter.woff2": "font/woff2", "/fonts/space-grotesk.woff2": "font/woff2", "/fonts/jetbrains-mono.woff2": "font/woff2" };
const STATIC_PRIVATE = { "/app.js": "text/javascript; charset=utf-8", "/app.css": "text/css; charset=utf-8" };
function serveFile(res, rel, type) {
  fs.readFile(path.join(PUB, rel), (err, data) => { if (err) return notFound(res); send(res, 200, type, data); });
}

// ---------- Proxy vers l'API admin de GAX ----------
function upstream(pathname, { stream = false } = {}) {
  const u = new URL(API + pathname);
  const mod = u.protocol === "https:" ? https : http;
  return mod.request(u, {
    method: "GET",
    headers: { Authorization: "Bearer " + ADMIN_TOKEN, Accept: stream ? "text/event-stream" : "application/json", "User-Agent": "GAXLive/1.0" },
    timeout: stream ? 0 : 10_000,
  });
}
// Paramètres relayés vers GAX : liste blanche stricte, chaque valeur validée.
const QS_RULES = {
  range: /^(live|1h|24h|7j|30j)$/, type: /^(cat:)?[a-z0-9_.]{1,40}$/, view: /^[a-z0-9-]{1,24}$/, device: /^(mobile|desktop)$/,
  who: /^(user|visitor)$/, q: /^[^\u0000-\u001f<>"'`\\]{1,40}$/, key: /^[uv]_[0-9a-f]{10}$/, kind: /^(events|sessions)$/,
};
function cleanQs(url, allowed) {
  const out = new URLSearchParams();
  for (const k of allowed) {
    const v = url.searchParams.get(k);
    if (v != null && v !== "" && QS_RULES[k].test(v)) out.set(k, v);
  }
  const s = out.toString();
  return s ? "?" + s : "";
}
function proxyGet(res, upPath, { csv = false } = {}) {
  const r = upstream(upPath);
  r.on("response", (up) => {
    const chunks = [];
    let size = 0;
    up.on("data", (c) => { size += c.length; if (size <= 20 * 1048576) chunks.push(c); });
    up.on("end", () => {
      if (up.statusCode === 404 && /\/api\/admin\/live\/user/.test(upPath)) return json(res, 404, { ok: false, error: "not_found", message: "Aucune donnée pour cette clé." });
      if (up.statusCode !== 200) return json(res, 502, { ok: false, error: "upstream", message: "GAX ne répond pas à la liaison admin (vérifie GAX_API_URL et GAX_ADMIN_TOKEN sur les deux services)." });
      if (csv) {
        const fn = String(up.headers["content-disposition"] || "").match(/filename="([A-Za-z0-9._-]{1,80})"/);
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${fn ? fn[1] : "gax-export.csv"}"` });
        return res.end(Buffer.concat(chunks));
      }
      send(res, 200, "application/json; charset=utf-8", Buffer.concat(chunks));
    });
  });
  r.on("timeout", () => r.destroy(new Error("timeout")));
  r.on("error", () => { if (!res.headersSent) json(res, 502, { ok: false, error: "upstream", message: "GAX injoignable pour le moment." }); });
  r.end();
}
const proxySnapshot = (res) => proxyGet(res, "/api/admin/live/snapshot?limit=400");
function proxyStream(req, res) {
  if (streams >= MAX_STREAMS) return json(res, 503, { ok: false, error: "too_many_streams" });
  streams++;
  let closed = false;
  res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  res.write("retry: 4000\n\n");
  const ka = setInterval(() => res.write(": ka\n\n"), 15_000);
  const r = upstream("/api/admin/live/stream", { stream: true });
  const done = () => { if (closed) return; closed = true; streams--; clearInterval(ka); r.destroy(); res.end(); };
  r.on("response", (up) => {
    if (up.statusCode !== 200) { res.write('event: upstream\ndata: {"ok":false,"status":' + Number(up.statusCode) + "}\n\n"); up.resume(); return done(); }
    res.write('event: upstream\ndata: {"ok":true}\n\n');
    up.on("data", (c) => { if (!closed) res.write(c); });
    up.on("end", done);
    up.on("error", done);
  });
  r.on("error", () => { if (!closed) res.write('event: upstream\ndata: {"ok":false}\n\n'); done(); });
  req.on("close", done);
  r.end();
}

// ---------- Serveur ----------
const server = http.createServer(async (req, res) => {
  security(res);
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  if (proto === "http") {
    const host = ORIGIN || "https://" + String(req.headers.host || "").replace(/[^A-Za-z0-9.:-]/g, "");
    res.writeHead(301, { Location: host.replace(/^http:/, "https:") + (req.url || "/") });
    return res.end();
  }
  let url;
  try { url = new URL(req.url, "http://x"); } catch { return notFound(res); }
  const p = url.pathname;
  if (p === "/robots.txt") return send(res, 200, "text/plain; charset=utf-8", "User-agent: *\nDisallow: /\n");
  if (p === "/healthz") return json(res, 200, { ok: true });
  if (req.method === "GET" && STATIC_PUBLIC[p]) return serveFile(res, p.slice(1), STATIC_PUBLIC[p]);

  const s = sessionOf(req);
  if (p === "/login" && req.method === "POST") {
    if (!sameOrigin(req)) return send(res, 403, "text/html; charset=utf-8", loginPage("Requête refusée (origine)."));
    const wait = lockRemaining(req);
    if (wait > 0) return send(res, 429, "text/html; charset=utf-8", loginPage("Trop de tentatives. Réessaie dans " + Math.ceil(wait / 60_000) + " min."));
    let form;
    try { form = await readForm(req); } catch { return send(res, 413, "text/html; charset=utf-8", loginPage("Requête trop volumineuse.")); }
    if (!tokenOk(form.get("token"))) {
      registerFail(req);
      await new Promise((r) => setTimeout(r, 400 + Math.random() * 300));
      return send(res, 401, "text/html; charset=utf-8", loginPage(ADMIN_TOKEN ? "Clé d'accès incorrecte." : "Service non configuré."));
    }
    clearFails(req);
    const id = crypto.randomBytes(32).toString("base64url");
    sessions.set(id, { exp: now() + SESSION_MS, createdAt: now() });
    setSessionCookie(res, id, Math.floor(SESSION_MS / 1000));
    res.writeHead(303, { Location: "/" });
    return res.end();
  }
  if (p === "/logout" && req.method === "POST") {
    if (!sameOrigin(req)) return notFound(res);
    if (s) sessions.delete(s.id);
    setSessionCookie(res, null, 0);
    res.writeHead(303, { Location: "/" });
    return res.end();
  }
  if (p === "/" && req.method === "GET") return send(res, 200, "text/html; charset=utf-8", s ? dashboardPage() : loginPage(url.searchParams.has("out") ? "Session terminée." : "", "info"));
  if (!s) return notFound(res); // rien d'autre n'existe sans session
  if (req.method === "GET" && STATIC_PRIVATE[p]) return serveFile(res, p.slice(1), STATIC_PRIVATE[p]);
  if (p === "/api/me" && req.method === "GET") return json(res, 200, { ok: true, expiresAt: s.exp, api: new URL(API).host });
  if (p === "/api/snapshot" && req.method === "GET") return proxySnapshot(res);
  if (p === "/api/stream" && req.method === "GET") return proxyStream(req, res);
  if (p === "/api/analytics" && req.method === "GET") return proxyGet(res, "/api/admin/live/analytics" + cleanQs(url, ["range", "type", "view", "device", "who", "q"]));
  if (p === "/api/user" && req.method === "GET") {
    const k = url.searchParams.get("key");
    if (!k || !QS_RULES.key.test(k)) return json(res, 400, { ok: false, error: "bad_key" });
    return proxyGet(res, "/api/admin/live/user" + cleanQs(url, ["key"]));
  }
  if (p === "/api/export.csv" && req.method === "GET") return proxyGet(res, "/api/admin/live/export" + cleanQs(url, ["range", "type", "view", "device", "who", "q", "kind"]), { csv: true });
  return notFound(res);
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`GAX Live — http://localhost:${PORT} → API ${new URL(API).host}${ADMIN_TOKEN ? "" : " (GAX_ADMIN_TOKEN manquant : connexion impossible)"}`);
  });
  const stop = () => server.close(() => process.exit(0));
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
module.exports = { server };
