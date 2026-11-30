"use strict";
// GAX — Tests unitaires du bus d'activité en direct (lib/live.js) : masquage, présence,
// tickets, authentification admin (404 indiscernable), journal et compteurs.
const { LiveHub, sanitize, maskEmail, typeInfo } = require("../lib/live");

let passes = 0, failures = 0;
const check = (name, cond, extra) => { if (cond) { passes++; console.log("  ✅ " + name); } else { failures++; console.log("  ❌ " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); } };

const TOKEN = "t".repeat(20) + "Abc123-secret-token-xyz";
let clock = Date.parse("2026-11-30T18:00:00.000Z");
const now = () => clock;
const users = { u1: { id: "u1", username: "neonplayer", email: "neon@gmail.com" }, u2: { id: "u2", username: "bob@exemple.fr" } };
const events = {
  e0: { id: "e0", type: "account.created", userId: "u1", detail: "Compte créé.", createdAt: new Date(clock - 3600_000).toISOString() },
  e1: { id: "e1", type: "auth.login", userId: "u1", detail: "Connexion.", createdAt: new Date(clock - 30 * 3600_000).toISOString() },
  e2: { id: "e2", type: "rewards.grant", userId: "u1", detail: "Gain interne", createdAt: new Date(clock - 60_000).toISOString() },
};
const db = { get: (t, id) => (t === "users" ? users[id] : null), read: (t) => (t === "events" ? events : {}) };

function fakeRes() {
  const r = { status: 0, headers: {}, body: "", chunks: [], headersSent: false, socket: null };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h || {}); r.headersSent = true; return r; };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.write = (c) => { r.chunks.push(String(c)); return true; };
  r.end = (b) => { if (b) r.body += b; r.ended = true; };
  r.on = () => r;
  return r;
}
function fakeReq(method, headers = {}, ip = "10.0.0.1") {
  const handlers = {};
  return { method, headers, socket: { remoteAddress: ip }, on: (ev, fn) => { handlers[ev] = fn; }, _h: handlers };
}
const call = async (hub, method, path, headers, ip) => {
  const res = fakeRes();
  const req = fakeReq(method, headers, ip);
  const handled = await hub.handle(req, res, new URL("http://x" + path), null, async () => ({}));
  return { handled, res, req, json: res.body ? JSON.parse(res.body) : null };
};

(async () => {
  console.log("\nGAX — tests du direct (lib/live.js)");

  // ---------- Masquage ----------
  check("e-mail masqué (f***@gmail.com)", maskEmail("florian@gmail.com") === "f***@gmail.com", maskEmail("florian@gmail.com"));
  const san = sanitize("Contact florian.blanchard@gmail.com depuis 192.168.1.20 / 2001:db8:85a3:0:0:8a2e:370:7334 token=" + "a".repeat(40));
  check("détail : e-mail, IPv4, IPv6 et jeton masqués", !/florian\.blanchard@|192\.168|2001:db8|aaaaaaaaaa/.test(san) && /f\*\*\*@gmail\.com/.test(san), san);
  check("détail tronqué (180 car. max)", sanitize("x ".repeat(400)).length <= 180);
  check("type inconnu -> catégorie par préfixe ou « autres »", typeInfo("vault.opened").cat === "vault" && typeInfo("zzz.qqq").cat === "other" && typeInfo("integration.steam_connected").cat === "platform");

  // ---------- Journal au démarrage (24 h, types internes masqués) ----------
  const hub = new LiveHub({ db, adminToken: TOKEN, now, timers: false });
  const snap0 = hub.snapshot();
  check("historique : événements < 24 h rechargés depuis la table events", snap0.events.length === 1 && snap0.events[0].type === "account.created", snap0.events.map((e) => e.type));
  check("gains internes (rewards.grant) jamais diffusés", !snap0.events.some((e) => e.type === "rewards.grant"));
  check("acteur = pseudo public, jamais d'e-mail", snap0.events[0].actor.name === "neonplayer" && !JSON.stringify(snap0).includes("neon@gmail.com"));
  const evB = hub.fromDbEvent({ type: "trade.swap", userId: "u2", detail: "Swap USDT→ETH.", createdAt: new Date(clock).toISOString() });
  check("pseudo ressemblant à un e-mail masqué", evB.actor.name === "b***@exemple.fr", evB.actor);

  // ---------- Présence ----------
  const sidA = "A".repeat(20), sidB = "B".repeat(20), sidC = "C".repeat(20), sidD = "D".repeat(20);
  hub.beat({ sid: sidA, view: "jeux", device: "mobile" });
  hub.beat({ sid: sidB, view: "dashboard", device: "desktop", userId: "u1" });
  hub.beat({ sid: sidC, view: "dashboard", userId: "u1", ua: "Mozilla/5.0 (Windows NT 10.0)" }); // même joueur, 2e onglet
  hub.beat({ sid: sidD, view: "<script>", ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" });
  hub.beat({ sid: "court", view: "jeux" });
  let o = hub.online();
  check("en ligne : 1 connecté (2 onglets comptés une fois) + 2 visiteurs", o.total === 3 && o.users === 1 && o.visitors === 2, o);
  check("répartition par appareil (UA mobile détecté)", o.byDevice.mobile === 2 && o.byDevice.desktop === 1, o.byDevice);
  check("vue invalide -> « autre »", o.byView.some((v) => v.view === "autre"), o.byView);
  check("identifiant de session invalide ignoré", !hub.presence.has("court"));
  check("vue de page journalisée (visiteur anonyme nommé « Visiteur xxxx »)", hub.ring.some((e) => e.type === "page.view" && /^Visiteur [0-9a-f]{4}$/.test(e.actor.name) && e.view === "jeux"));
  const views0 = hub.ring.filter((e) => e.type === "page.view").length;
  hub.beat({ sid: sidA, view: "jeux", device: "mobile" });
  check("pulsation sans changement de vue : aucun événement", hub.ring.filter((e) => e.type === "page.view").length === views0);
  clock += 45_000;
  hub.beat({ sid: sidA, view: "airdrop", device: "mobile" });
  clock += 30_000; // B, C, D vus il y a 75 s
  o = hub.online();
  check("fenêtre de 60 s : seuls les actifs restent en ligne", o.total === 1 && o.visitors === 1 && o.byView[0].view === "airdrop", o);
  hub.beat({ sid: sidA, leave: true });
  check("départ (pagehide) : retiré immédiatement", hub.online().total === 0);
  const ser = hub.series();
  check("courbe : 60 points minute par minute", ser.length === 60 && ser.every((m, i) => i === 0 || m.t - ser[i - 1].t === 60_000));
  const tdy = hub.today();
  check("compteurs du jour (visiteurs uniques, vues, inscriptions)", tdy.uniqueVisitors === 3 && tdy.pageviews >= 4 && tdy.signups === 1 && tdy.trades === 1, tdy);

  // ---------- Accès admin : 404 indiscernable ----------
  const noTok = new LiveHub({ db, adminToken: "", now, timers: false });
  let r = await call(noTok, "GET", "/api/admin/live/snapshot", { authorization: "Bearer " + TOKEN });
  check("GAX_ADMIN_TOKEN absent -> 404", r.res.status === 404);
  r = await call(hub, "GET", "/api/admin/live/snapshot", {});
  check("sans token -> 404 (pas 401)", r.res.status === 404 && r.json.error === "not_found");
  r = await call(hub, "GET", "/api/admin/live/snapshot", { authorization: "Bearer " + TOKEN + "x" });
  check("mauvais token -> 404", r.res.status === 404);
  r = await call(hub, "GET", "/api/admin/live/snapshot", { authorization: "Bearer " + TOKEN });
  check("bon token -> 200 + instantané", r.res.status === 200 && r.json.online && Array.isArray(r.json.events) && r.json.series.length === 60);
  check("aucun en-tête CORS sur l'admin", !Object.keys(r.res.headers).some((k) => /access-control/i.test(k)));
  r = await call(hub, "GET", "/api/admin/live/inconnu", { authorization: "Bearer " + TOKEN });
  check("route admin inconnue -> 404", r.res.status === 404);

  // ---------- Tickets SSE ----------
  r = await call(hub, "POST", "/api/admin/live/ticket", { authorization: "Bearer nope" });
  check("ticket sans bon token -> 404", r.res.status === 404);
  r = await call(hub, "POST", "/api/admin/live/ticket", { authorization: "Bearer " + TOKEN });
  const tk = r.json.ticket;
  check("ticket émis (201, 60 s)", r.res.status === 201 && tk && r.json.expiresInSec === 60);
  r = await call(hub, "GET", "/api/admin/live/stream?ticket=" + tk, {});
  check("flux SSE ouvert avec le ticket (hello + instantané)", r.res.status === 200 && /text\/event-stream/.test(r.res.headers["Content-Type"]) && r.res.chunks.join("").includes("event: hello"));
  hub.emit("vault.opened", { userId: "u1", detail: "Coffre Néon : Épée (epic)." });
  check("action diffusée en direct sur le flux", r.res.chunks.join("").includes("event: activity") && r.res.chunks.join("").includes("vault.opened"));
  r.req._h.close && r.req._h.close();
  check("fermeture du flux : abonné retiré", hub.listeners.size === 0 && hub.streams.size === 0);
  r = await call(hub, "GET", "/api/admin/live/stream?ticket=" + tk, {});
  check("ticket réutilisé -> 404", r.res.status === 404);
  r = await call(hub, "POST", "/api/admin/live/ticket", { authorization: "Bearer " + TOKEN });
  const tk2 = r.json.ticket;
  clock += 61_000;
  r = await call(hub, "GET", "/api/admin/live/stream?ticket=" + tk2, {});
  check("ticket expiré (> 60 s) -> 404", r.res.status === 404);

  // ---------- Anti-bruteforce ----------
  const hub2 = new LiveHub({ db, adminToken: TOKEN, now, timers: false });
  for (let i = 0; i < 20; i++) await call(hub2, "GET", "/api/admin/live/snapshot", { authorization: "Bearer faux" + i }, "6.6.6.6");
  r = await call(hub2, "GET", "/api/admin/live/snapshot", { authorization: "Bearer " + TOKEN }, "6.6.6.6");
  check("20 échecs : la source est bloquée (404 même avec le bon token)", r.res.status === 404);
  r = await call(hub2, "GET", "/api/admin/live/snapshot", { authorization: "Bearer " + TOKEN }, "7.7.7.7");
  check("une autre source n'est pas bloquée", r.res.status === 200);

  // ---------- Erreurs serveur ----------
  const err = hub.emit("server.error", { detail: "POST /trade/swap → 500" });
  check("erreur 5xx journalisée (catégorie error)", err.cat === "error" && hub.today().errors === 1);

  console.log(`\nRésultat : ${passes} OK, ${failures} échecs.`);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
