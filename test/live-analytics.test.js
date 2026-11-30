"use strict";
// GAX Live — Tests unitaires de l'analytique (lib/analytics.js) avec une horloge simulée :
// sessions, rebond, temps par page, entonnoir, rétention, DAU/WAU/MAU, filtres, deltas,
// export CSV (anti-injection), persistance bornée, exclusion des robots, aucune donnée personnelle.
const { Analytics, parseUa, geoOf, classifySource, csvCell, RANGES, KEY_RE } = require("../lib/analytics");
const { typeInfo, sanitize } = require("../lib/live");

let passes = 0, failures = 0;
const check = (name, cond, extra) => { if (cond) { passes++; console.log("  ✅ " + name); } else { failures++; console.log("  ❌ " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); } };

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
let clock = Date.parse("2026-11-30T17:00:00.000Z");
const now = () => clock;
const UA_DESK = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const UA_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const commits = [];
const fakeDb = () => ({ tables: {}, commitOne(n) { commits.push(n); }, read: () => ({}) });

// ---------- Helpers purs ----------
console.log("Helpers");
check("UA : Chrome / Windows", parseUa(UA_DESK).br === "Chrome" && parseUa(UA_DESK).os === "Windows" && !parseUa(UA_DESK).bot);
check("UA : Safari / iOS", parseUa(UA_IOS).br === "Safari" && parseUa(UA_IOS).os === "iOS");
check("UA : robots exclus (HeadlessChrome, Googlebot, curl)", parseUa("Mozilla/5.0 HeadlessChrome/131").bot && parseUa("Googlebot/2.1 (+http://www.google.com/bot.html)").bot && parseUa("curl/8.0").bot);
check("géo : pays estimé depuis la langue du navigateur (sans IP)", geoOf({ "accept-language": "fr-BE,fr;q=0.9" }).cc === "BE" && geoOf({ "accept-language": "fr-BE" }).gs === "langue");
check("géo : en-tête pays du CDN prioritaire", geoOf({ "cf-ipcountry": "ch", "accept-language": "fr-FR" }).cc === "CH" && geoOf({ "cf-ipcountry": "XX", "accept-language": "de-DE" }).cc === "DE");
check("géo : langue sans région -> pays inconnu", geoOf({ "accept-language": "fr" }).cc === null && geoOf({}).lang === null);
check("source : UTM prioritaire", classifySource("google.com", { s: "tiktok" }).ch === "Campagne (UTM)");
check("source : Google = Recherche, t.co = réseaux sociaux, vide = Direct", classifySource("google.fr").ch === "Recherche" && classifySource("t.co").src === "X / Twitter" && classifySource(null).ch === "Direct" && classifySource("blog.exemple.fr").ch === "Sites référents");
check("CSV : guillemets et point-virgule échappés", csvCell('a;b"c') === '"a;b""c"');
check("CSV : pas d'injection de formule (= + - @)", csvCell("=HYPERLINK(1)") === "'=HYPERLINK(1)" && csvCell("+1") === "'+1" && csvCell("@x") === "'@x" && csvCell("-2") === "'-2");
check("périodes : direct, 1h, 24h, 7j, 30j", ["live", "1h", "24h", "7j", "30j"].every((k) => RANGES[k]) && Analytics.validRange("zz") === "24h");

// ---------- Collecte et sessions ----------
console.log("Sessions");
const db = fakeDb();
const a = new Analytics({ db, now, typeInfo, sanitize, timers: false });
check("sel HMAC aléatoire (≥ 32 caractères hex) généré", /^[0-9a-f]{64}$/.test(a.meta.salt));
const SID1 = "sid-visiteur-0000000001", SID2 = "sid-joueur-00000000002", SID3 = "sid-robot-0000000003";
const H = { "accept-language": "fr-FR,fr;q=0.9", "x-forwarded-for": "203.0.113.9" };
// Visiteur 1 : arrive de Google, 2 pages (60 s puis 30 s), part
let s1 = a.beat({ sid: SID1, view: "landing", device: "desktop", ua: UA_DESK, ref: "www.google.com", headers: H });
a.record({ type: "page.view", view: "landing", detail: "Ouvre", actor: { name: "Visiteur" } }, { sid: SID1 });
clock += 60_000;
a.beat({ sid: SID1, view: "signup", device: "desktop", ua: UA_DESK, headers: H });
clock += 30_000;
a.beat({ sid: SID1, view: "signup", device: "desktop", ua: UA_DESK, headers: H });
a.beat({ sid: SID1, view: "signup", leave: true });
check("clé visiteur pseudonyme v_ + 10 hex (pas le sid brut)", KEY_RE.test(s1.vk) && s1.vk.startsWith("v_") && !JSON.stringify(s1).includes(SID1));
check("contexte : navigateur, OS, source, pays estimé", s1.br === "Chrome" && s1.os === "Windows" && s1.src === "Google" && s1.ch === "Recherche" && s1.cc === "FR" && s1.lang === "fr");
check("temps par page : 60 s sur l'accueil, 30 s sur l'inscription", s1.vs[0].v === "landing" && s1.vs[0].du === 60 && s1.vs[1].v === "signup" && s1.vs[1].du === 30, s1.vs);
check("aucune IP enregistrée", !JSON.stringify(a.serialize()).includes("203.0.113.9"));
// Robot : ignoré
check("robot ignoré (aucune session)", a.beat({ sid: SID3, view: "landing", ua: "Mozilla/5.0 HeadlessChrome/131.0", headers: H }) === null && a.open.size === 1);
// Visiteur 2 : rebond mobile depuis TikTok UTM
clock += MIN;
const s2 = a.beat({ sid: "sid-rebond-000000000009", view: "legal", device: "mobile", ua: UA_IOS, utm: { s: "TikTok", m: "social", c: "lancement" }, headers: { "accept-language": "fr-CA" } });
check("UTM nettoyée et normalisée", s2.utm && s2.utm.s === "tiktok" && s2.ch === "Campagne (UTM)" && s2.cc === "CA");
// Joueur : inscription puis vidéo puis première action
clock += MIN;
a.beat({ sid: SID2, view: "signup", device: "desktop", ua: UA_DESK, headers: H });
clock += 20_000;
a.record({ type: "account.created", detail: "Compte créé : alice@gmail.com", actor: { kind: "user", name: "Alice" } }, { userId: "user-1" });
a.beat({ sid: SID2, view: "dashboard", userId: "user-1", name: "Alice", device: "desktop", ua: UA_DESK, headers: H });
clock += 30_000;
a.record({ type: "onboarding.welcome", detail: "Vidéo de bienvenue", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { pct: 96 } });
clock += 45_000;
a.record({ type: "game.convert", detail: "Conversion", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { game: "Axion Rift", from: "AXR", to: "GAX", gax: 12.5 } });
a.record({ type: "trade.swap", detail: "Swap", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { from: "USDT", to: "ETH", gax: 40 } });
a.record({ type: "market.listed", detail: "Mise en vente", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { item: "Lame Néon", gax: 12 } });
a.record({ type: "market.purchased", detail: "Achat", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { item: "Lame Néon", gax: 12 } });
a.record({ type: "engagement.submitted", detail: "Publication", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { network: "X (Twitter)" } });
a.record({ type: "wallet.send", detail: "Envoi", actor: { kind: "user", name: "Alice" } }, { userId: "user-1", meta: { symbol: "GAX", gax: 5 } });
const uk = a.keyUser("user-1");
const urec = a.users.get(uk);
check("fiche joueur : inscription, vidéo (96 %), première action", urec && urec.s && urec.w && urec.wp === 96 && urec.f && urec.f > urec.w);
check("action rattachée à la session en cours", a.raw[a.raw.length - 1].s && a.open.get(a.keyVisitor(SID2)).ev >= 6);

// ---------- Requête ----------
console.log("Requête");
a.sample({ total: 3, users: 1, visitors: 2 });
for (let i = 0; i < 20; i++) a.request({ status: i === 0 ? 500 : i < 3 ? 404 : 200, ms: 10 + i * 5, route: "GET /wallet" });
const q = a.query({ range: "1h" });
const K = q.kpis;
check("KPI sessions = 3, visiteurs = 3", K.sessions.v === 3 && K.visitors.v === 3, [K.sessions, K.visitors]);
check("KPI rebond = 1/3 (une seule page, aucune action)", K.bounceRate.v === 33.3, K.bounceRate);
check("KPI pages / session", K.pagesPerSession.v === Math.round((2 + 1 + 2) / 3 * 10) / 10, K.pagesPerSession);
check("KPI inscriptions = 1, conversion visiteur→inscrit = 1/3", K.signups.v === 1 && K.convRate.v === 33.3, [K.signups, K.convRate]);
check("KPI volumes en unités GAX (conversion, swap, ventes, transferts)", K.convGax.v === 12.5 && K.swapGax.v === 40 && K.salesGax.v === 12 && K.transferGax.v === 5 && K.listings.v === 1 && K.sales.v === 1);
check("KPI airdrops soumis", K.airSubmitted.v === 1);
check("KPI pic simultané depuis les échantillons", K.peak.v === 3);
check("santé : requêtes, 5xx, p50/p95", K.requests.v === 20 && K.errors5xx.v === 1 && K.errRate.v === 5 && K.p50.v != null && K.p95.v >= K.p50.v);
check("delta : période précédente vide -> 0", K.sessions.p === 0 && K.signups.p === 0);
check("DAU/WAU/MAU", K.dau.v === 1 && K.wau.v === 1 && K.mau.v === 1);
const F = q.funnel.steps.map((x) => x.n);
check("entonnoir : visites 3 → inscription vue 2 → compte 1 → vidéo 1 → action 1", F.join("/") === "3/2/1/1/1", F);
check("entonnoir : vidéo regardée jusqu'au bout (≥ 90 %)", q.funnel.steps[3].sub.n === 1);
check("pages : temps moyen accueil = 60 s", (q.pages.find((p) => p.view === "landing") || {}).avgTimeSec === 60, q.pages);
check("acquisition : canaux Recherche + UTM + Direct", ["Recherche", "Campagne (UTM)", "Direct"].every((c) => q.acquisition.channels.some((x) => x.k === c)));
check("appareils / navigateurs / OS", q.tech.devices.some((x) => x.k === "mobile") && q.tech.browsers.some((x) => x.k === "Safari") && q.tech.os.some((x) => x.k === "iOS"));
check("pays agrégés (FR, CA)", q.geo.countries.some((x) => x.k === "FR") && q.geo.countries.some((x) => x.k === "CA"));
check("économie : monde le plus converti, paires", q.economy.byGame[0].k === "Axion Rift" && q.economy.convPairs[0].k === "AXR→GAX" && q.economy.swapPairs[0].k === "USDT→ETH");
check("marketplace : objet mis en vente et vendu", q.market.items[0].k === "Lame Néon" && q.market.items[0].listed === 1 && q.market.items[0].sold === 1);
check("airdrops par réseau", q.airdrops.byNetwork[0].k === "X (Twitter)" && q.airdrops.byNetwork[0].submitted === 1);
check("chronologie à la minute (60 tranches)", q.timeline.length === 60 && q.timeline.some((b) => b.pv > 0) && q.timeline.some((b) => b.ev > 0));
check("carte de chaleur 7 × 24", q.heatmap.length === 7 && q.heatmap.every((r) => r.length === 24));
const out = JSON.stringify(q);
check("aucun e-mail ni IP dans la réponse", !/@gmail|alice@|203\.0\.113/.test(out) && !out.includes(SID1));
// Filtres
const qm = a.query({ range: "1h", device: "mobile" });
check("filtre appareil : mobile -> 1 session", qm.kpis.sessions.v === 1);
const qt = a.query({ range: "1h", type: "trade.swap" });
check("filtre type : seulement les swaps", qt.types.length === 1 && qt.types[0].type === "trade.swap");
const qc = a.query({ range: "1h", type: "cat:market" });
check("filtre catégorie (cat:market)", qc.types.every((t) => t.cat === "market") && qc.types.length === 2);
check("filtre utilisateur vs visiteur", a.query({ range: "1h", who: "user" }).kpis.sessions.v === 1 && a.query({ range: "1h", who: "visitor" }).kpis.sessions.v === 2);
check("recherche par pseudo", a.query({ range: "1h", q: "alice" }).actors.every((x) => x.key === uk) && a.query({ range: "1h", q: "alice" }).actors.length === 1);
check("recherche par clé masquée", a.query({ range: "1h", q: uk }).actors.length === 1);
check("filtre page", a.query({ range: "1h", view: "legal" }).kpis.sessions.v === 1);
check("filtres invalides ignorés", a.query({ range: "1h", device: "<script>", type: "a b;" }).filters && a.query({ range: "1h", device: "<x>" }).kpis.sessions.v === 3);

// ---------- Fiche utilisateur ----------
console.log("Fiche");
const fu = a.user(uk);
check("fiche : pseudo, inscription, vidéo, actions, volumes", fu && fu.name === "Alice" && fu.signupAt && fu.welcome.pct === 96 && fu.totals.events >= 7 && fu.totals.convGax === 12.5);
check("fiche : sessions et parcours", fu.sessions.length === 1 && fu.sessions[0].views.map((v) => v.v).join(">") === "signup>dashboard");
check("fiche : aucun e-mail (détail masqué par sanitize)", !JSON.stringify(fu).includes("alice@gmail.com"));
check("fiche visiteur", a.user(s1.vk) && a.user(s1.vk).kind === "visitor");
check("fiche : clé invalide ou inconnue -> null", a.user("u_zzz") === null && a.user("u_0000000000") === null && a.user("../etc") === null);

// ---------- CSV ----------
console.log("CSV");
a.record({ type: "trade.swap", detail: "=cmd|' /C calc'!A0", actor: { kind: "user", name: "@evil" } }, { userId: "user-1" });
const csvE = a.csv({ range: "1h", kind: "events" });
check("CSV événements : BOM + en-tête + lignes", csvE.startsWith("\uFEFFdate_paris;type;") && csvE.split("\r\n").length > 10);
check("CSV : formule neutralisée", csvE.includes("'=cmd") && csvE.includes("'@evil") && !/;=cmd/.test(csvE));
const csvS = a.csv({ range: "1h", kind: "sessions", device: "mobile" });
check("CSV sessions filtré (mobile)", csvS.split("\r\n").filter(Boolean).length === 2 && csvS.includes("legal(0s)") && csvS.includes("tiktok"));
check("CSV sans e-mail ni IP", !/alice@gmail|203\.0\.113/.test(csvE + csvS));

// ---------- Fin de session, période précédente, rétention ----------
console.log("Historique");
clock += 31 * MIN;
a.closeIdle();
check("sessions inactives > 30 min clôturées", a.open.size === 0 && a.sessions.length === 3);
// Le joueur revient 1 jour et 7 jours plus tard
clock += DAY;
a.beat({ sid: "sid-joueur-retour-00001", view: "jeux", userId: "user-1", name: "Alice", device: "mobile", ua: UA_IOS, headers: H });
clock += 6 * DAY;
a.beat({ sid: "sid-joueur-retour-00002", view: "market", userId: "user-1", name: "Alice", device: "desktop", ua: UA_DESK, headers: H });
const q7 = a.query({ range: "7j" });
const coh = q7.retention.filter((r) => r.size);
check("rétention : cohorte de 1 joueur, revenu à J+1 et J+7", coh.length === 1 && coh[0].j1.pct === 100 && coh[0].j7.pct === 100 && coh[0].j30.of === 0, coh);
check("DAU/WAU/MAU après retour", q7.kpis.dau.v === 1 && q7.kpis.wau.v === 1 && q7.kpis.mau.v === 1);
const q24 = a.query({ range: "24h" });
check("deltas : 24 h courantes vs 24 h précédentes", q24.kpis.sessions.v === 1 && q24.kpis.sessions.p === 0);
check("chronologie 30 jours = 30 tranches", a.query({ range: "30j" }).timeline.length === 30);
check("chronologie 7 jours = 168 tranches horaires", q7.timeline.length === 168);

// ---------- Persistance ----------
console.log("Persistance");
check("save() écrit la table analytics via commitOne", a.save(true) && commits.includes("analytics") && db.tables.analytics && db.tables.analytics.meta.salt === a.meta.salt);
const b = new Analytics({ db, now, typeInfo, sanitize, timers: false });
check("rechargement : même sel, mêmes clés", b.meta.salt === a.meta.salt && b.keyUser("user-1") === uk);
check("rechargement : événements, sessions, fiches, heures", b.raw.length === a.raw.length && b.sessions.length + b.open.size === a.sessions.length + a.open.size && b.users.size === a.users.size && b.hours.size === a.hours.size, [b.raw.length, b.sessions.length]);
check("rechargement : requête identique", b.query({ range: "30j" }).kpis.signups.v === a.query({ range: "30j" }).kpis.signups.v && b.user(uk).signupAt === a.user(uk).signupAt);
check("démarrages tracés", b.meta.boots.length === 2);
// Bornes : 90 jours et plafond
const c = new Analytics({ db: fakeDb(), now, typeInfo, sanitize, timers: false });
for (let i = 0; i < 4600; i++) c.record({ ts: clock - 100 * DAY + i * 1000, type: "auth.login", detail: "x", actor: { name: "x" } }, {});
for (let i = 0; i < 4400; i++) c.record({ ts: clock - 1000 + i, type: "auth.login", detail: "x", actor: { name: "x" } }, {});
c.prune();
check("journal borné (≤ 4000) et > 90 jours purgé", c.raw.length <= 4000 && c.raw.every((e) => e.t >= clock - 90 * DAY), c.raw.length);
const old = new Analytics({ db: fakeDb(), now, typeInfo, sanitize, timers: false });
old.record({ ts: clock - 120 * DAY, type: "vault.opened", detail: "x", actor: { kind: "user", name: "Ancien" } }, { userId: "old-1" });
old.record({ ts: clock - 100 * DAY, type: "vault.opened", detail: "x", actor: { kind: "user", name: "Mixte" } }, { userId: "mix-1" });
old.record({ ts: clock - DAY, type: "vault.opened", detail: "x", actor: { kind: "user", name: "Mixte" } }, { userId: "mix-1" });
old.prune();
check("fiche pseudonyme effacée après 90 jours sans activité, jours > 90 j purgés", !old.users.has(old.keyUser("old-1")) && old.users.get(old.keyUser("mix-1")).d.length === 1);
const big = Buffer.byteLength(JSON.stringify(c.serialize()));
check("taille sérialisée bornée (< 1,5 Mo)", big < 1.5 * 1048576, big);

// ---------- Reprise de l'historique au premier démarrage ----------
console.log("Reprise");
const bdb = { tables: {}, commitOne() {}, read: (t) => (t === "users" ? { u9: { id: "u9", username: "Zed", email: "zed@gmail.com", createdAt: new Date(clock - 3 * DAY).toISOString(), welcomeVideoSeenAt: new Date(clock - 3 * DAY + MIN).toISOString() } }
  : t === "events" ? { e1: { id: "e1", type: "vault.opened", userId: "u9", detail: "Coffre", createdAt: new Date(clock - 2 * DAY).toISOString() }, e2: { id: "e2", type: "rewards.grant", userId: "u9", detail: "interne", createdAt: new Date(clock - DAY).toISOString() } } : {}) };
const d = new Analytics({ db: bdb, now, typeInfo, sanitize, timers: false });
const z = d.user(d.keyUser("u9"));
check("reprise : comptes et événements visibles importés", z && z.signupAt && z.welcome && z.totals.events === 1, z && z.totals);
check("reprise : événements masqués non importés, pas d'e-mail", !d.raw.some((e) => e.y === "rewards.grant") && !JSON.stringify(d.serialize()).includes("zed@gmail.com"));

console.log(`\nRésultat : ${passes} OK, ${failures} échecs.`);
process.exit(failures ? 1 : 0);
