"use strict";
// GAX — Activité en direct (bus d'événements en mémoire + présence) pour le tableau de bord
// privé « GAX Live ». Aucun mot de passe, token, e-mail complet ni adresse IP n'est exposé.
//
// Sources :
//  - chaque insertion dans la table `events` (actions métier, déjà persistée -> l'historique
//    des 24 dernières heures est reconstruit au démarrage) ;
//  - les pulsations de présence du client public (POST /api/presence/beat) : vues de pages,
//    appareils, visiteurs anonymes et joueurs connectés (non persistées) ;
//  - les erreurs serveur 5xx.
// Accès admin : GET /api/admin/live/snapshot, GET /api/admin/live/stream (SSE),
// POST /api/admin/live/ticket — uniquement avec `Authorization: Bearer <GAX_ADMIN_TOKEN>`
// (ou un ticket à usage unique valable 60 s pour le flux). Toute requête non autorisée,
// ou l'absence de GAX_ADMIN_TOKEN, reçoit un 404 indiscernable d'une route inexistante.
const crypto = require("crypto");
const { Analytics } = require("./analytics");

const RING_SIZE = 2000;
const ONLINE_MS = 60_000;
const HISTORY_MS = 24 * 3600_000;
const TICKET_TTL_MS = 60_000;
const MAX_SIDS = 20_000;
const MAX_STREAMS = 10;
const KEEPALIVE_MS = 15_000;
const PRESENCE_PUSH_MS = 5_000;

// Catalogue des types : catégorie, icône, libellé. `hidden` = compté nulle part (bruit interne).
const CATS = {
  nav: { label: "Navigation", icon: "👁" },
  signup: { label: "Inscriptions", icon: "🎉" },
  auth: { label: "Connexions", icon: "🔑" },
  security: { label: "Sécurité", icon: "🛡" },
  vault: { label: "Coffres", icon: "🎁" },
  convert: { label: "Conversions", icon: "⇄" },
  trade: { label: "Trading", icon: "📈" },
  transfer: { label: "Transferts", icon: "➤" },
  wallet: { label: "Wallet", icon: "👛" },
  market: { label: "Marketplace", icon: "🛒" },
  airdrop: { label: "Airdrops", icon: "🪂" },
  elite: { label: "Elite", icon: "👑" },
  season: { label: "Saison & quêtes", icon: "🏆" },
  games: { label: "Jeux", icon: "🎮" },
  platform: { label: "Plateformes", icon: "🔗" },
  rewards: { label: "Récompenses", icon: "★" },
  defi: { label: "DeFi", icon: "∞" },
  proof: { label: "Preuves", icon: "🧾" },
  onboarding: { label: "Onboarding", icon: "🎬" },
  error: { label: "Erreurs serveur", icon: "🛑" },
  other: { label: "Autres", icon: "•" },
};
const TYPES = {
  "page.view": ["nav", "Vue"],
  "account.created": ["signup", "Inscription"],
  "account.email_verified": ["auth", "E-mail vérifié"],
  "auth.login": ["auth", "Connexion"],
  "auth.logout": ["auth", "Déconnexion"],
  "auth.failed": ["security", "Échec de connexion"],
  "auth.2fa_required": ["security", "2FA demandée"],
  "auth.2fa_failed": ["security", "Code 2FA refusé"],
  "auth.2fa_enabled": ["security", "2FA activée"],
  "auth.reset_requested": ["security", "Mot de passe oublié"],
  "auth.password_reset": ["security", "Mot de passe réinitialisé"],
  "auth.password_changed": ["security", "Mot de passe modifié"],
  "auth.challenge": ["security", "Défi 2FA", true],
  "vault.opened": ["vault", "Coffre ouvert"],
  "game.convert": ["convert", "Conversion"],
  "proof.converted": ["convert", "Preuve convertie"],
  "trade.swap": ["trade", "Swap"],
  "trade.order": ["trade", "Ordre placé"],
  "trade.order_canceled": ["trade", "Ordre annulé"],
  "trade.order_filled": ["trade", "Ordre exécuté"],
  "wallet.send": ["transfer", "Transfert"],
  "wallet.deposit": ["wallet", "Recharge Arena"],
  "wallet.created": ["wallet", "Wallet créé"],
  "wallet.game_reward": ["games", "Butin d'expédition"],
  "market.purchased": ["market", "Achat"],
  "market.listed": ["market", "Mise en vente"],
  "market.unlisted": ["market", "Annonce retirée"],
  "engagement.submitted": ["airdrop", "Publication soumise"],
  "engagement.post": ["airdrop", "Publication validée"],
  "engagement.pending": ["airdrop", "Publication en attente"],
  "engagement.rejected": ["airdrop", "Publication refusée"],
  "engagement.expired": ["airdrop", "Publication expirée"],
  "engagement.tier": ["airdrop", "Palier Genesis"],
  "airdrop.claimed": ["airdrop", "Airdrop réclamé"],
  "airdrop.created": ["airdrop", "Campagne créée"],
  "elite.activated": ["elite", "Elite activé"],
  "season.quest": ["season", "Quête terminée"],
  "season.claim": ["season", "Récompense de saison"],
  "game.connected": ["games", "Monde rejoint"],
  "game.disconnected": ["games", "Monde quitté"],
  "game.revoked": ["games", "Autorisations révoquées"],
  "rewards.grant": ["rewards", "Gain", true],
  "rewards.gift": ["rewards", "Coffre de démarrage"],
  "rewards.daily": ["rewards", "Récompense quotidienne"],
  "rewards.wheel": ["rewards", "Roue de chance"],
  "rewards.mined": ["rewards", "Minage"],
  "rewards.bp_premium": ["rewards", "Battle pass premium"],
  "defi.open": ["defi", "Position DeFi ouverte"],
  "defi.close": ["defi", "Position DeFi clôturée"],
  "proof.submitted": ["proof", "Preuve déposée"],
  "proof.canceled": ["proof", "Preuve annulée"],
  "activity.decay": ["wallet", "Décote d'inactivité"],
  "profile.updated": ["auth", "Profil modifié"],
  "onboarding.welcome": ["onboarding", "Vidéo de bienvenue"],
  "server.error": ["error", "Erreur serveur"],
};
function typeInfo(type) {
  const t = TYPES[type];
  if (t) return { cat: t[0], label: t[1], hidden: !!t[2] };
  if (/^integration\./.test(type)) return { cat: "platform", label: /disconnected/.test(type) ? "Plateforme déliée" : "Plateforme liée", hidden: false };
  const p = String(type).split(".")[0];
  return { cat: CATS[p] ? p : "other", label: type, hidden: false };
}

// ---------- Masquage ----------
const EMAIL_RE = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const IPV6_RE = /\b(?:[0-9a-f]{1,4}:){3,7}[0-9a-f]{1,4}\b/gi;
const LONG_SECRET_RE = /\b[A-Za-z0-9_\-]{32,}\b/g; // jetons, hachés, clés : jamais affichés
function maskEmail(e) { return String(e || "").replace(EMAIL_RE, "$1***@$2"); }
function sanitize(text, max = 180) {
  let s = String(text == null ? "" : text);
  s = s.replace(EMAIL_RE, "$1***@$2").replace(IPV4_RE, "[IP masquée]").replace(IPV6_RE, "[IP masquée]").replace(LONG_SECRET_RE, "[masqué]");
  s = s.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}
const VIEW_RE = /^[a-z0-9-]{1,24}$/;
const SID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const deviceFromUa = (ua) => (/Mobi|Android|iPhone|iPad|iPod|Windows Phone/i.test(String(ua || "")) ? "mobile" : "desktop");
const visitorName = (sid) => "Visiteur " + crypto.createHash("sha256").update(String(sid)).digest("hex").slice(0, 4);
const parisDay = (ms) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

class LiveHub {
  constructor({ db, adminToken = process.env.GAX_ADMIN_TOKEN, now = () => Date.now(), timers = true } = {}) {
    this.db = db;
    this.now = now;
    this.token = adminToken && String(adminToken).length >= 24 ? String(adminToken) : null;
    this._hkey = crypto.randomBytes(32);
    this.ring = [];
    this.seq = 0;
    this.listeners = new Set();
    this.presence = new Map(); // sid -> { userId, name, view, device, firstSeen, lastSeen }
    this.minutes = []; // [{ t, online, users, visitors, views, actions }]
    this.tickets = new Map();
    this.authFails = new Map();
    this.day = parisDay(now());
    this.counters = {};
    this.uniques = new Set();
    this.streams = new Set();
    // Analytique persistante (table `analytics`) : historique, sessions, entonnoir, rétention, santé.
    this.analytics = new Analytics({ db, now, typeInfo, sanitize, timers });
    this._boot();
    if (timers) {
      const t1 = setInterval(() => this._sample(), 10_000);
      const t2 = setInterval(() => this._prune(), 60_000);
      const t3 = setInterval(() => this._pushPresence(), PRESENCE_PUSH_MS);
      const t4 = setInterval(() => { for (const s of this.streams) s.write(": ka\n\n"); }, KEEPALIVE_MS);
      for (const t of [t1, t2, t3, t4]) if (t.unref) t.unref();
    }
  }

  get enabled() { return !!this.token; }

  // ---------- Journal ----------
  _actorOf(userId) {
    if (!userId) return { kind: "system", name: "Anonyme" };
    const u = this.db && this.db.get("users", userId);
    return u ? { kind: "user", name: sanitize(maskEmail(u.username), 32), key: this.analytics.keyUser(userId) } : { kind: "system", name: "Compte supprimé" };
  }
  _make(type, { userId = null, actor = null, detail = "", ts = this.now(), view = null, device = null } = {}) {
    const info = typeInfo(type);
    return {
      id: ++this.seq, ts, type, cat: info.cat, icon: (CATS[info.cat] || CATS.other).icon, label: info.label,
      detail: sanitize(detail), actor: actor || this._actorOf(userId), view, device, hidden: info.hidden,
    };
  }
  _rollDay(ts) {
    const d = parisDay(ts);
    if (d !== this.day) { this.day = d; this.counters = {}; this.uniques = new Set(); }
  }
  _count(ev) {
    if (parisDay(ev.ts) !== this.day) return;
    const k = ev.type === "page.view" ? "pageviews" : ev.cat;
    this.counters[k] = (this.counters[k] || 0) + 1;
    const key = ev.type;
    this.counters["t:" + key] = (this.counters["t:" + key] || 0) + 1;
  }
  _push(ev, broadcast = true, ctx = {}) {
    if (ev.hidden) return null;
    delete ev.hidden;
    if (ctx.record !== false) { try { this.analytics.record(ev, ctx); } catch {} }
    this.ring.push(ev);
    if (this.ring.length > RING_SIZE) this.ring.splice(0, this.ring.length - RING_SIZE);
    this._rollDay(this.now());
    this._count(ev);
    const m = this._minute(ev.ts);
    if (m) { if (ev.type === "page.view") m.views++; else m.actions++; }
    if (broadcast) for (const fn of this.listeners) { try { fn(ev); } catch {} }
    return ev;
  }
  emit(type, opts = {}) { return this._push(this._make(type, opts), true, { userId: opts.userId || null, sid: opts.sid || null, meta: opts.meta || null }); }
  /** Branché sur db.insert("events", …) : chaque action métier devient un événement en direct. */
  fromDbEvent(rec) {
    if (!rec || !rec.type) return null;
    return this.emit(rec.type, { userId: rec.userId || null, detail: rec.detail || "", ts: Date.parse(rec.createdAt) || this.now(), meta: rec.meta || null });
  }
  _boot() {
    if (!this.db) return;
    const since = this.now() - HISTORY_MS;
    const evs = Object.values(this.db.read("events") || {})
      .filter((e) => e && e.type && Date.parse(e.createdAt) >= since)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    for (const e of evs.slice(-RING_SIZE * 2)) this._push(this._make(e.type, { userId: e.userId, detail: e.detail, ts: Date.parse(e.createdAt) }), false, { record: false });
  }

  // ---------- Présence ----------
  beat({ sid, view, device, userId = null, leave = false, ua = "", ref = null, utm = null, headers = null }) {
    if (!SID_RE.test(String(sid || ""))) return { ok: false };
    const t = this.now();
    if (leave) { this.presence.delete(sid); try { this.analytics.beat({ sid, leave: true }); } catch {} return { ok: true }; }
    const v = VIEW_RE.test(String(view || "")) ? String(view) : "autre";
    const dev = device === "mobile" || device === "desktop" ? device : deviceFromUa(ua);
    let p = this.presence.get(sid);
    if (!p) {
      if (this.presence.size >= MAX_SIDS) this._prune(true);
      if (this.presence.size >= MAX_SIDS) return { ok: false };
      p = { firstSeen: t, lastSeen: 0, view: null };
      this.presence.set(sid, p);
    }
    const changed = p.view !== v;
    if (!changed && t - p.lastSeen < 3_000 && p.userId === userId) return { ok: true }; // anti-rafale
    p.userId = userId || null;
    p.device = dev;
    p.lastSeen = t;
    let sess = null;
    try { sess = this.analytics.beat({ sid, view: v, userId, name: userId ? this._actorOf(userId).name : null, device: dev, ua, ref, utm, headers }); } catch {}
    this._rollDay(t);
    if (this.uniques.size < 100_000) this.uniques.add(userId ? "u:" + userId : "s:" + sid);
    if (changed) {
      p.view = v;
      const vk = this.analytics.keyVisitor(sid);
      const actor = userId ? this._actorOf(userId) : { kind: "visitor", name: Analytics.visitorLabel(vk), key: vk };
      this._push(this._make("page.view", { actor, detail: "Ouvre « " + v + " »", view: v, device: dev, ts: t }), true, { userId, sid, record: !!sess });
    }
    return { ok: true };
  }
  online() {
    const t = this.now();
    const users = new Set(), byView = {}, byDevice = { mobile: 0, desktop: 0 }, people = [];
    let visitors = 0;
    const seenUser = new Set();
    for (const [sid, p] of this.presence) {
      if (t - p.lastSeen > ONLINE_MS) continue;
      const key = p.userId ? "u:" + p.userId : "s:" + sid;
      if (seenUser.has(key)) continue;
      seenUser.add(key);
      if (p.userId) users.add(p.userId); else visitors++;
      byView[p.view || "autre"] = (byView[p.view || "autre"] || 0) + 1;
      byDevice[p.device] = (byDevice[p.device] || 0) + 1;
      const vk = this.analytics.keyVisitor(sid);
      people.push({ kind: p.userId ? "user" : "visitor", name: p.userId ? this._actorOf(p.userId).name : Analytics.visitorLabel(vk), key: p.userId ? this.analytics.keyUser(p.userId) : vk, view: p.view, device: p.device, since: p.firstSeen, lastSeen: p.lastSeen });
    }
    people.sort((a, b) => (a.kind === b.kind ? b.lastSeen - a.lastSeen : a.kind === "user" ? -1 : 1)); // joueurs connectés d'abord
    return {
      total: users.size + visitors, users: users.size, visitors,
      byView: Object.entries(byView).map(([view, count]) => ({ view, count })).sort((a, b) => b.count - a.count),
      byDevice, people: people.slice(0, 50), windowSec: ONLINE_MS / 1000,
    };
  }
  _minute(ts) {
    const t = Math.floor(ts / 60_000) * 60_000;
    if (ts < this.now() - 3600_000) return null;
    let m = this.minutes.find((x) => x.t === t);
    if (!m) {
      m = { t, online: 0, users: 0, visitors: 0, views: 0, actions: 0 };
      this.minutes.push(m);
      this.minutes.sort((a, b) => a.t - b.t);
      while (this.minutes.length > 60) this.minutes.shift();
    }
    return m;
  }
  _sample() {
    const o = this.online();
    const m = this._minute(this.now());
    if (!m) return;
    m.online = Math.max(m.online, o.total); m.users = Math.max(m.users, o.users); m.visitors = Math.max(m.visitors, o.visitors);
    try { this.analytics.sample(o); } catch {}
  }
  series() {
    this._sample();
    const end = Math.floor(this.now() / 60_000) * 60_000;
    const out = [];
    for (let i = 59; i >= 0; i--) {
      const t = end - i * 60_000;
      const m = this.minutes.find((x) => x.t === t);
      out.push(m ? { ...m } : { t, online: 0, users: 0, visitors: 0, views: 0, actions: 0 });
    }
    return out;
  }
  _prune(hard = false) {
    const t = this.now();
    const ttl = hard ? ONLINE_MS : 5 * 60_000;
    for (const [sid, p] of this.presence) if (t - p.lastSeen > ttl) this.presence.delete(sid);
    for (const [k, v] of this.tickets) if (v < t) this.tickets.delete(k);
    for (const [k, v] of this.authFails) if (v.reset < t) this.authFails.delete(k);
  }
  today() {
    this._rollDay(this.now());
    const c = this.counters;
    return {
      day: this.day,
      uniqueVisitors: this.uniques.size,
      pageviews: c.pageviews || 0,
      signups: c.signup || 0,
      logins: c["t:auth.login"] || 0,
      conversions: c.convert || 0,
      vaults: c.vault || 0,
      trades: c.trade || 0,
      transfers: c.transfer || 0,
      market: c.market || 0,
      airdrops: c.airdrop || 0,
      airdropsValidated: c["t:engagement.post"] || 0,
      airdropsPending: c["t:engagement.pending"] || 0,
      airdropsRejected: c["t:engagement.rejected"] || 0,
      elite: c.elite || 0,
      errors: c.error || 0,
      byCat: Object.fromEntries(Object.entries(c).filter(([k]) => !k.startsWith("t:"))),
    };
  }
  snapshot(limit = 300) {
    return {
      now: this.now(), online: this.online(), series: this.series(), today: this.today(),
      events: this.ring.slice(-limit), cats: CATS, ringSize: RING_SIZE,
      note: "Pseudos publics uniquement ; e-mails masqués ; aucune adresse IP ni aucun secret.",
    };
  }

  // ---------- Accès admin ----------
  _tokenOk(given) {
    if (!this.token || !given) return false;
    const a = crypto.createHmac("sha256", this._hkey).update(String(given)).digest();
    const b = crypto.createHmac("sha256", this._hkey).update(this.token).digest();
    return crypto.timingSafeEqual(a, b);
  }
  _bearer(req) {
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ""));
    return m ? m[1] : null;
  }
  // Clé interne d'anti-bruteforce (jamais exposée) : dernière adresse ajoutée par le proxy Render.
  _failKey(req) {
    const xff = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
    return xff.length ? xff[xff.length - 1] : String(req.socket && req.socket.remoteAddress || "?");
  }
  _locked(req) {
    const f = this.authFails.get(this._failKey(req));
    return !!(f && f.n >= 20 && f.reset > this.now());
  }
  _fail(req) {
    const k = this._failKey(req), t = this.now();
    const f = this.authFails.get(k) || { n: 0, reset: t + 10 * 60_000 };
    f.n++; this.authFails.set(k, f);
  }
  issueTicket() {
    const tk = crypto.randomBytes(32).toString("base64url");
    this.tickets.set(tk, this.now() + TICKET_TTL_MS);
    return tk;
  }
  consumeTicket(tk) {
    if (!tk || !this.tickets.has(tk)) return false;
    const exp = this.tickets.get(tk);
    this.tickets.delete(tk); // usage unique, même expiré
    return exp >= this.now();
  }

  // ---------- HTTP ----------
  _json(res, status, obj) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
    res.end(JSON.stringify(obj));
  }
  _notFound(res) { this._json(res, 404, { ok: false, error: "not_found", message: "Endpoint inconnu." }); }

  /**
   * Routes du module. Renvoie true si la requête a été traitée.
   * `user` : utilisateur de la session publique (pour la présence).
   */
  async handle(req, res, url, user, readBody) {
    const p = url.pathname;
    if (p === "/api/presence/beat") {
      if (req.method !== "POST") return this._notFound(res), true;
      let b = {};
      try { b = await readBody(req, 2_000); } catch { b = {}; }
      if (!b || typeof b !== "object") b = {};
      const r = this.beat({ sid: b.sid, view: b.view, device: b.device, leave: !!b.leave, userId: user ? user.id : null, ua: req.headers["user-agent"],
        ref: typeof b.ref === "string" ? b.ref : null, utm: b.utm && typeof b.utm === "object" ? b.utm : null, headers: req.headers });
      res.writeHead(204, { "Cache-Control": "no-store" });
      res.end();
      return r.ok || true;
    }
    if (!p.startsWith("/api/admin/live/")) return false;
    // Aucun CORS : seul le serveur « GAX Live » (proxy) appelle ces routes.
    if (!this.enabled || this._locked(req)) return this._notFound(res), true;
    const route = p.slice("/api/admin/live/".length);
    const bearerOk = this._tokenOk(this._bearer(req));
    if (route === "ticket" && req.method === "POST") {
      if (!bearerOk) { this._fail(req); return this._notFound(res), true; }
      return this._json(res, 201, { ok: true, ticket: this.issueTicket(), expiresInSec: TICKET_TTL_MS / 1000 }), true;
    }
    if (route === "snapshot" && req.method === "GET") {
      if (!bearerOk) { this._fail(req); return this._notFound(res), true; }
      return this._json(res, 200, { ok: true, ...this.snapshot(Math.min(2000, Number(url.searchParams.get("limit")) || 300)) }), true;
    }
    // Analytique détaillée : jeton Bearer uniquement (pas de ticket).
    if ((route === "analytics" || route === "user" || route === "export") && req.method === "GET") {
      if (!bearerOk) { this._fail(req); return this._notFound(res), true; }
      const q = Object.fromEntries(url.searchParams);
      if (route === "analytics") return this._json(res, 200, this.analytics.query(q)), true;
      if (route === "user") {
        const d = this.analytics.user(q.key);
        return (d ? this._json(res, 200, d) : this._notFound(res)), true;
      }
      const kind = q.kind === "sessions" ? "sessions" : "events";
      const body = this.analytics.csv({ ...q, kind });
      const day = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(this.now()));
      res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="gax-${kind}-${Analytics.validRange(q.range)}-${day}.csv"`, "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
      res.end(body);
      return true;
    }
    if (route === "stream" && req.method === "GET") {
      const ok = bearerOk || this.consumeTicket(url.searchParams.get("ticket"));
      if (!ok) { this._fail(req); return this._notFound(res), true; }
      if (this.streams.size >= MAX_STREAMS) return this._json(res, 503, { ok: false, error: "too_many_streams", message: "Trop de flux ouverts." }), true;
      this.stream(req, res);
      return true;
    }
    return this._notFound(res), true;
  }
  stream(req, res) {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive", "X-Accel-Buffering": "no", "X-Robots-Tag": "noindex, nofollow",
    });
    if (res.socket && res.socket.setNoDelay) res.socket.setNoDelay(true);
    const send = (event, data, id) => res.write((id ? "id: " + id + "\n" : "") + "event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n");
    res.write("retry: 4000\n\n");
    send("hello", this.snapshot());
    const onEv = (ev) => send("activity", ev, ev.id);
    this.listeners.add(onEv);
    this.streams.add(res);
    res._liveSend = send;
    const close = () => { this.listeners.delete(onEv); this.streams.delete(res); };
    req.on("close", close);
    res.on("error", close);
  }
  _pushPresence() {
    if (!this.streams.size) return;
    const data = { now: this.now(), online: this.online(), today: this.today(), series: this.series().slice(-2) };
    for (const s of this.streams) { try { s._liveSend("presence", data); } catch {} }
  }
}

module.exports = { LiveHub, sanitize, maskEmail, typeInfo, CATS, TYPES, deviceFromUa, visitorName };
