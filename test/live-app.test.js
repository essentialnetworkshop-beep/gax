"use strict";
// GAX Live — Tests du service privé (live/server.js) : rien n'est servi sans session,
// en-têtes de sécurité, HTTPS forcé, connexion + verrouillage progressif, cookie de session,
// proxy serveur vers l'API admin GAX (le navigateur ne voit jamais le token).
// + Vérifie que l'application publique GAX ne référence pas le tableau de bord privé.
const http = require("http");
const fs = require("fs");
const path = require("path");

let passes = 0, failures = 0;
const check = (name, cond, extra) => { if (cond) { passes++; console.log("  ✅ " + name); } else { failures++; console.log("  ❌ " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); } };

const TOKEN = "live-test-admin-token-ABCDEFGHIJKLMNOP-0123";
const UP_PORT = 45231, LIVE_PORT = 45232;
const BASE = "http://127.0.0.1:" + LIVE_PORT;

// --- Faux GAX (amont) : vérifie le Bearer, sinon 404 comme le vrai ---
const seen = [];
const upstream = http.createServer((req, res) => {
  seen.push({ url: req.url, auth: req.headers.authorization || "" });
  if (req.headers.authorization !== "Bearer " + TOKEN) { res.writeHead(404); return res.end(); }
  if (req.url.startsWith("/api/admin/live/snapshot")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ ok: true, online: { total: 3 }, events: [] })); }
  if (req.url.startsWith("/api/admin/live/analytics")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ ok: true, range: "24h", kpis: { sessions: { v: 7, p: 3 } } })); }
  if (req.url.startsWith("/api/admin/live/user?")) {
    if (req.url.includes("u_aaaaaaaaaa")) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ ok: true, key: "u_aaaaaaaaaa", name: "Alice" })); }
    res.writeHead(404); return res.end();
  }
  if (req.url.startsWith("/api/admin/live/export?")) {
    res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="gax-events-24h-2026-11-30.csv"' });
    return res.end("\uFEFFdate_paris;type\r\n2026-11-30 18:00:00;trade.swap\r\n");
  }
  if (req.url === "/api/admin/live/stream") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write('event: hello\ndata: {"ok":true}\n\n');
    setTimeout(() => res.write('id: 1\nevent: activity\ndata: {"type":"trade.swap"}\n\n'), 100);
    req.on("close", () => res.end());
    return;
  }
  res.writeHead(404); res.end();
});

process.env.PORT = String(LIVE_PORT);
process.env.GAX_API_URL = "http://127.0.0.1:" + UP_PORT;
process.env.GAX_ADMIN_TOKEN = TOKEN;
process.env.GAX_LIVE_ORIGIN = BASE;
process.env.LIVE_SESSION_SECRET = "s".repeat(48);
const { server } = require("../live/server.js");

let ipN = 0;
const ip = () => "203.0.113." + (++ipN);
const get = (p, headers = {}) => fetch(BASE + p, { headers, redirect: "manual" });
const login = (token, headers = {}) => fetch(BASE + "/login", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", Origin: BASE, ...headers }, body: new URLSearchParams({ token }).toString() });

(async () => {
  await new Promise((r) => upstream.listen(UP_PORT, "127.0.0.1", r));
  await new Promise((r) => server.listen(LIVE_PORT, "127.0.0.1", r));
  console.log("\nGAX Live — tests du service privé");

  // ---------- Sans session ----------
  const home = await get("/");
  const homeHtml = await home.text();
  check("GET / sans session : écran de connexion seulement (aucun script du tableau de bord)", home.status === 200 && /name="token"/.test(homeHtml) && !/app\.js|app\.css|<script/.test(homeHtml));
  for (const p of ["/app.js", "/app.css", "/api/me", "/api/snapshot", "/api/stream", "/api/analytics", "/api/analytics?range=7j", "/api/user?key=u_aaaaaaaaaa", "/api/export.csv", "/api/export.csv?kind=sessions", "/admin", "/index.html", "/public/app.js"]) {
    const r = await get(p);
    check("sans session : " + p + " -> 404", r.status === 404, r.status);
  }
  const cookieForged = await get("/app.js", { Cookie: "__Host-gax_live=abc.def" });
  check("cookie forgé -> 404", cookieForged.status === 404);

  // ---------- En-têtes de sécurité / robots / HTTPS ----------
  const h = home.headers;
  check("HSTS", /max-age=\d{7,}/.test(h.get("strict-transport-security") || ""));
  const csp = h.get("content-security-policy") || "";
  check("CSP stricte (default-src 'none', script-src 'self', frame-ancestors 'none')", /default-src 'none'/.test(csp) && /script-src 'self'(;|$)/.test(csp) && /frame-ancestors 'none'/.test(csp) && !/unsafe/.test(csp), csp);
  check("X-Frame-Options DENY", h.get("x-frame-options") === "DENY");
  check("X-Robots-Tag noindex", /noindex/.test(h.get("x-robots-tag") || ""));
  check("Cache-Control no-store", h.get("cache-control") === "no-store");
  check("aucun CORS", !h.get("access-control-allow-origin"));
  const robots = await get("/robots.txt");
  check("robots.txt : Disallow: /", /Disallow: \//.test(await robots.text()));
  const red = await get("/api/snapshot?x=1", { "X-Forwarded-Proto": "http" });
  check("x-forwarded-proto=http -> 301 vers https", red.status === 301 && red.headers.get("location") === "https://127.0.0.1:" + LIVE_PORT + "/api/snapshot?x=1", red.headers.get("location"));

  // ---------- Connexion ----------
  const ipA = ip();
  const o1 = await login(TOKEN, { Origin: "https://evil.example", "X-Forwarded-For": ipA });
  check("origine étrangère -> 403 (même avec le bon token)", o1.status === 403 && !o1.headers.get("set-cookie"));
  const o2 = await fetch(BASE + "/login", { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Forwarded-For": ipA }, body: "token=" + TOKEN });
  check("sans Origin ni Referer -> 403", o2.status === 403);
  const ipB = ip();
  const w1 = await login("mauvaise-cle-mauvaise-cle-mauvaise", { "X-Forwarded-For": ipB });
  check("mauvaise clé -> 401 sans cookie", w1.status === 401 && !w1.headers.get("set-cookie"));
  const w1html = await w1.text();
  check("la clé saisie n'est jamais renvoyée dans la page", !w1html.includes("mauvaise-cle"));
  await login("mauvaise-cle-mauvaise-cle-mauvaise2", { "X-Forwarded-For": ipB });
  await login("mauvaise-cle-mauvaise-cle-mauvaise3", { "X-Forwarded-For": ipB });
  const locked = await login(TOKEN, { "X-Forwarded-For": ipB });
  check("après 3 échecs : verrouillage progressif (429, même avec la bonne clé)", locked.status === 429 && !locked.headers.get("set-cookie"), locked.status);
  const big = await login("x".repeat(9000), { "X-Forwarded-For": ip() }).catch(() => ({ status: 413 }));
  check("formulaire trop volumineux refusé", big.status === 413 || big.status === 401, big.status);

  const ok = await login(TOKEN, { "X-Forwarded-For": ip() });
  const sc = ok.headers.get("set-cookie") || "";
  check("bonne clé -> 303 vers /", ok.status === 303 && ok.headers.get("location") === "/");
  check("cookie __Host- HttpOnly + Secure + SameSite=Strict + Path=/", /^__Host-gax_live=[^;]+;/.test(sc) && /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Strict/.test(sc) && /Path=\//.test(sc), sc.replace(/=[^;]+;/, "=…;"));
  check("le token admin n'est pas dans le cookie", !sc.includes(TOKEN));
  const cookie = sc.split(";")[0];

  // ---------- Avec session ----------
  const dash = await get("/", { Cookie: cookie });
  const dashHtml = await dash.text();
  check("tableau de bord servi avec session", /<script src="\/app\.js"><\/script>/.test(dashHtml) && !dashHtml.includes(TOKEN));
  const js = await get("/app.js", { Cookie: cookie });
  const jsText = await js.text();
  check("app.js servi avec session, sans token ni URL de l'API admin", js.status === 200 && !jsText.includes(TOKEN) && !/admin\/live|sessionStorage|localStorage/.test(jsText));
  const me = await get("/api/me", { Cookie: cookie });
  check("/api/me (200)", me.status === 200 && (await me.json()).ok === true);
  seen.length = 0;
  const snap = await get("/api/snapshot", { Cookie: cookie });
  const snapJ = await snap.json();
  check("proxy instantané : 200, données de GAX", snap.status === 200 && snapJ.online.total === 3);
  check("le proxy appelle GAX côté serveur avec le Bearer", seen.some((s) => s.url.startsWith("/api/admin/live/snapshot") && s.auth === "Bearer " + TOKEN));
  // Analytique détaillée : paramètres filtrés (liste blanche) puis relayés avec le Bearer
  seen.length = 0;
  const an = await get("/api/analytics?range=7j&type=cat:market&device=mobile&who=user&q=alice&view=jeux&evil=1&token=x", { Cookie: cookie });
  const anJ = await an.json();
  const upA = seen.find((s) => s.url.startsWith("/api/admin/live/analytics"));
  check("proxy analytique : 200 + Bearer côté serveur", an.status === 200 && anJ.kpis.sessions.v === 7 && upA && upA.auth === "Bearer " + TOKEN);
  check("proxy analytique : paramètres autorisés relayés, inconnus supprimés", upA && /range=7j/.test(upA.url) && /type=cat%3Amarket/.test(upA.url) && /device=mobile/.test(upA.url) && /who=user/.test(upA.url) && /q=alice/.test(upA.url) && /view=jeux/.test(upA.url) && !/evil|token/.test(upA.url), upA && upA.url);
  seen.length = 0;
  await get("/api/analytics?range=zz&device=tablette&q=%3Cscript%3E&type=a%20b", { Cookie: cookie });
  const upB = seen.find((s) => s.url.startsWith("/api/admin/live/analytics"));
  check("proxy analytique : valeurs invalides supprimées (période, appareil, recherche avec <, type)", upB && !/range=|device=|q=|type=/.test(upB.url), upB && upB.url);
  const fu = await get("/api/user?key=u_aaaaaaaaaa", { Cookie: cookie });
  check("proxy fiche joueur : 200", fu.status === 200 && (await fu.json()).name === "Alice");
  const fu404 = await get("/api/user?key=u_bbbbbbbbbb", { Cookie: cookie });
  check("proxy fiche : inconnue en amont -> 404", fu404.status === 404, fu404.status);
  seen.length = 0;
  const fuBad = await get("/api/user?key=../../admin", { Cookie: cookie });
  check("proxy fiche : clé invalide -> 400 sans appel amont", fuBad.status === 400 && !seen.length, fuBad.status);
  const ex = await get("/api/export.csv?kind=events&range=24h", { Cookie: cookie });
  const exBuf = Buffer.from(await ex.arrayBuffer());
  check("proxy export CSV : text/csv + pièce jointe + contenu", ex.status === 200 && /text\/csv/.test(ex.headers.get("content-type")) && /^attachment; filename="gax-events-24h-2026-11-30\.csv"$/.test(ex.headers.get("content-disposition") || "") && exBuf.toString("utf8").includes("trade.swap"), [ex.status, ex.headers.get("content-disposition")]);
  check("proxy export : en-têtes de sécurité conservés (no-store, nosniff)", ex.headers.get("cache-control") === "no-store" && ex.headers.get("x-content-type-options") === "nosniff");
  // flux SSE relayé
  const ac = new AbortController();
  const st = await fetch(BASE + "/api/stream", { headers: { Cookie: cookie }, signal: ac.signal });
  const rd = st.body.getReader();
  let txt = "";
  const t0 = Date.now();
  while (!/trade\.swap/.test(txt) && Date.now() - t0 < 3000) {
    const { value, done } = await Promise.race([rd.read(), new Promise((r) => setTimeout(() => r({}), 300))]);
    if (done) break; if (value) txt += Buffer.from(value).toString("utf8");
  }
  check("proxy flux SSE : statut amont + hello + activité relayés", st.status === 200 && /event: upstream\ndata: \{"ok":true\}/.test(txt) && /event: hello/.test(txt) && /trade\.swap/.test(txt), txt.slice(0, 200));
  ac.abort();

  // ---------- Déconnexion ----------
  const lo0 = await fetch(BASE + "/logout", { method: "POST", redirect: "manual", headers: { Cookie: cookie, Origin: "https://evil.example" } });
  check("déconnexion depuis une autre origine refusée", lo0.status === 404);
  const lo = await fetch(BASE + "/logout", { method: "POST", redirect: "manual", headers: { Cookie: cookie, Origin: BASE } });
  check("déconnexion : 303 + cookie effacé", lo.status === 303 && /Max-Age=0/.test(lo.headers.get("set-cookie") || ""));
  const after = await get("/app.js", { Cookie: cookie });
  check("session invalidée côté serveur (ancien cookie -> 404)", after.status === 404);

  // ---------- Amont mal configuré ----------
  // (simulé en coupant le faux GAX : 502 côté Live, sans divulguer de détail)
  await new Promise((r) => upstream.close(r));
  const ok2 = await login(TOKEN, { "X-Forwarded-For": ip() });
  const c2 = (ok2.headers.get("set-cookie") || "").split(";")[0];
  const s502 = await get("/api/snapshot", { Cookie: c2 });
  check("GAX injoignable -> 502 propre", s502.status === 502);

  // ---------- Application publique : aucune trace du tableau de bord privé ----------
  const pubDir = path.join(__dirname, "..", "public");
  const files = [];
  (function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const fp = path.join(d, f.name); if (f.isDirectory()) walk(fp); else if (/\.(js|html|css|json|txt|webmanifest)$/.test(f.name)) files.push(fp); } })(pubDir);
  const hits = files.filter((f) => /admin\/live|GAX Live|gax-live|GAX_LIVE|live\/stream|live\/snapshot/i.test(fs.readFileSync(f, "utf8")));
  check("le client public GAX ne mentionne ni l'API admin ni GAX Live", hits.length === 0, hits.map((f) => path.relative(pubDir, f)));

  console.log(`\nRésultat : ${passes} OK, ${failures} échecs.`);
  server.close();
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
