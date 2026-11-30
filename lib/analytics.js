"use strict";
// GAX — Analytique persistante pour le tableau de bord privé « GAX Live ».
//
// Ce qui est conservé (table `analytics` de la base, donc sauvegardée dans Supabase avec le reste) :
//  - un journal brut récent et borné (RAW_CAP événements, 90 jours max) ;
//  - les sessions de navigation (SESS_CAP sessions, 90 jours max) : pages, durées, appareil,
//    navigateur, système, source (référent/UTM), pays estimé (en-tête CDN ou langue du navigateur) ;
//  - des agrégats horaires (35 jours) : pic de connectés, requêtes API, erreurs, latences ;
//  - par joueur (clé pseudonyme) : jours d'activité, inscription, vidéo de bienvenue, 1re action.
// Vie privée : aucune adresse IP, aucun e-mail, aucun identifiant de session brut. Les visiteurs et
// joueurs sont désignés par une clé pseudonyme (HMAC salé, sel aléatoire propre à l'installation).
const crypto = require("crypto");

const MIN = 60_000, HOUR = 3_600_000, DAY = 86_400_000;
const RAW_CAP = 4000;
const SESS_CAP = 1500;
const MAX_AGE = 90 * DAY;
const SESSION_IDLE = 30 * MIN;
const VIEW_GAP = 5 * MIN;
const HOURS_KEEP = 35 * 24;
const USER_DAYS_KEEP = 120;
const VIEWS_PER_SESSION = 40;
const MAX_OPEN = 20_000;
const MAX_USERS = 50_000;
const LAT_BUCKETS = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, Infinity];
const RANGES = {
  live: { span: 30 * MIN, step: "min", label: "Direct (30 min)" },
  "1h": { span: HOUR, step: "min", label: "1 heure" },
  "24h": { span: DAY, step: "hour", label: "24 heures" },
  "7j": { span: 7 * DAY, step: "hour", label: "7 jours" },
  "30j": { span: 30 * DAY, step: "day", label: "30 jours" },
};
// « Première action » : toute action de jeu/économie (hors compte, connexion, navigation, erreurs).
const NOT_ACTION = /^(account\.|auth\.|onboarding\.|page\.view$|server\.error$|profile\.|wallet\.created$|activity\.)/;
const KEY_RE = /^[uv]_[0-9a-f]{10}$/;
const VIEW_RE = /^[a-z0-9-]{1,24}$/;

// ---------- Heure de Paris ----------
const partsFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", weekday: "short", hourCycle: "h23" });
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const partsCache = new Map();
function paris(ts) {
  const hk = Math.floor(ts / HOUR);
  let p = partsCache.get(hk);
  if (!p) {
    const o = {};
    for (const x of partsFmt.formatToParts(new Date(hk * HOUR))) o[x.type] = x.value;
    p = { h: Number(o.hour) % 24, wd: WD.indexOf(o.weekday), day: `${o.year}-${o.month}-${o.day}` };
    p.dn = Math.floor(Date.UTC(Number(o.year), Number(o.month) - 1, Number(o.day)) / DAY);
    if (partsCache.size > 20_000) partsCache.clear();
    partsCache.set(hk, p);
  }
  return p;
}
function dayStart(ts) {
  const p = paris(ts);
  let c = Math.floor(ts / HOUR) * HOUR - p.h * HOUR;
  while (paris(c).dn !== p.dn) c += HOUR;
  while (paris(c - HOUR).dn === p.dn) c -= HOUR;
  return c;
}
const isoParis = (ts) => {
  const d = new Date(ts);
  const f = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return f.format(d);
};

// ---------- Contexte client (agrégé uniquement) ----------
function parseUa(ua) {
  ua = String(ua || "");
  const bot = /bot\b|bot\/|crawl|spider|slurp|headlesschrome|lighthouse|facebookexternalhit|embedly|curl\/|wget|python-requests|go-http-client/i.test(ua);
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet"
    : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Autre";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android"
    : /CrOS/.test(ua) ? "ChromeOS" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Autre";
  return { bot, br, os };
}
function geoOf(headers = {}) {
  const cdn = String(headers["cf-ipcountry"] || headers["x-vercel-ip-country"] || "").toUpperCase();
  const m = /^\s*([a-z]{2,3})(?:[-_]([a-z]{2}))?\b/i.exec(String(headers["accept-language"] || ""));
  const lang = m ? m[1].toLowerCase() : null;
  if (/^[A-Z]{2}$/.test(cdn) && cdn !== "XX" && cdn !== "T1") return { cc: cdn, lang, gs: "cdn" };
  return { cc: m && m[2] ? m[2].toUpperCase() : null, lang, gs: m && m[2] ? "langue" : null };
}
const cleanHost = (h) => { const s = String(h || "").toLowerCase().replace(/^www\./, ""); return /^[a-z0-9.-]{1,80}$/.test(s) && s.includes(".") ? s : null; };
const cleanUtm = (v) => { const s = String(v || "").trim().toLowerCase(); return /^[a-z0-9 ._+-]{1,40}$/.test(s) ? s : null; };
const SOCIAL = [[/(^|\.)google\./, "Google", "Recherche"], [/(^|\.)bing\.com$/, "Bing", "Recherche"], [/duckduckgo\.com$/, "DuckDuckGo", "Recherche"], [/(^|\.)yahoo\./, "Yahoo", "Recherche"], [/qwant\.com$/, "Qwant", "Recherche"],
  [/(^|\.)(x|twitter)\.com$|^t\.co$/, "X / Twitter", "Réseaux sociaux"], [/facebook\.com$|fb\.com$|^m\.facebook/, "Facebook", "Réseaux sociaux"], [/instagram\.com$/, "Instagram", "Réseaux sociaux"],
  [/youtube\.com$|youtu\.be$/, "YouTube", "Réseaux sociaux"], [/tiktok\.com$/, "TikTok", "Réseaux sociaux"], [/reddit\.com$/, "Reddit", "Réseaux sociaux"], [/discord(app)?\.(com|gg)$/, "Discord", "Réseaux sociaux"],
  [/linkedin\.com$|lnkd\.in$/, "LinkedIn", "Réseaux sociaux"], [/t\.me$|telegram\.org$/, "Telegram", "Réseaux sociaux"], [/twitch\.tv$/, "Twitch", "Réseaux sociaux"]];
function classifySource(ref, utm) {
  if (utm && utm.s) return { src: utm.s, ch: "Campagne (UTM)" };
  if (!ref) return { src: "Direct", ch: "Direct" };
  for (const [re, name, ch] of SOCIAL) if (re.test(ref)) return { src: name, ch };
  return { src: ref, ch: "Sites référents" };
}

// ---------- Utilitaires ----------
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
const top = (o, n = 12) => Object.entries(o).map(([k, v]) => ({ k, n: v })).sort((a, b) => b.n - a.n).slice(0, n);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const r1 = (x) => Math.round(x * 10) / 10;
function quantile(sorted, q) { if (!sorted.length) return null; return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]; }
function histQuantile(h, q) {
  const total = h.reduce((s, x) => s + x, 0);
  if (!total) return null;
  let acc = 0;
  for (let i = 0; i < h.length; i++) { acc += h[i]; if (acc >= q * total) return LAT_BUCKETS[i] === Infinity ? 10000 : LAT_BUCKETS[i]; }
  return null;
}
const vname0 = (v) => v || "?";
const latIdx = (ms) => LAT_BUCKETS.findIndex((b) => ms <= b);
function csvCell(v) {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // pas d'injection de formule dans Excel/Sheets
  return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

class Analytics {
  constructor({ db = null, now = () => Date.now(), typeInfo, sanitize, timers = true } = {}) {
    this.db = db;
    this.now = now;
    this.typeInfo = typeInfo || ((t) => ({ cat: "other", label: t }));
    this.sanitize = sanitize || ((s) => String(s || "").slice(0, 180));
    this.raw = [];
    this.sessions = [];
    this.open = new Map(); // clé visiteur -> session en cours
    this.userSess = new Map(); // clé joueur -> clé visiteur de sa session la plus récente
    this.hours = new Map(); // début d'heure -> agrégats
    this.mins = new Map(); // début de minute -> { o, u, v } (mémoire, 3 h)
    this.users = new Map(); // clé joueur -> profil d'activité
    this.lat = []; // [{ t, ms, st }] mémoire (latences récentes)
    this.endpoints = new Map(); // route -> stats depuis le démarrage
    this.bootAt = now();
    this.dirty = false;
    this._load();
    if (timers) {
      const t1 = setInterval(() => { this.closeIdle(); this.save(); }, 60_000);
      if (t1.unref) t1.unref();
    }
  }

  // ---------- Clés pseudonymes ----------
  _h(s) { return crypto.createHmac("sha256", this.meta.salt).update(s).digest("hex").slice(0, 10); }
  keyUser(userId) { return "u_" + this._h("u:" + userId); }
  keyVisitor(sid) { return "v_" + this._h("s:" + sid); }
  static visitorLabel(key) { return "Visiteur " + String(key).slice(2, 6); }

  // ---------- Persistance ----------
  _load() {
    const t = this.db && this.db.tables ? this.db.tables.analytics : null;
    const ok = t && t.meta && typeof t.meta.salt === "string" && t.meta.salt.length >= 32;
    if (ok) {
      this.meta = t.meta;
      this.raw = Array.isArray(t.raw && t.raw.items) ? t.raw.items.filter((e) => e && e.t && e.y) : [];
      this.raw.sort((a, b) => a.t - b.t);
      this.sessions = Array.isArray(t.sess && t.sess.items) ? t.sess.items.filter((s) => s && s.st) : [];
      for (const s of (t.sess && Array.isArray(t.sess.open) ? t.sess.open : [])) if (s && s.vk) this.open.set(s.vk, s);
      for (const [k, v] of (t.hours && Array.isArray(t.hours.items) ? t.hours.items : [])) this.hours.set(Number(k), v);
      for (const [k, v] of Object.entries((t.users && t.users.items) || {})) if (KEY_RE.test(k)) this.users.set(k, v);
    } else {
      this.meta = { v: 1, salt: crypto.randomBytes(32).toString("hex"), since: this.now(), trackSince: this.now(), boots: [] };
      this._backfill();
    }
    this.meta.boots = (this.meta.boots || []).concat(this.now()).slice(-30);
    this.dirty = true;
  }
  /** Premier démarrage : reprend l'historique réel déjà présent (table events + comptes). */
  _backfill() {
    if (!this.db || typeof this.db.read !== "function") return;
    const since = this.now() - MAX_AGE;
    const users = this.db.read("users") || {};
    for (const u of Object.values(users)) {
      if (!u || !u.id) continue;
      const rec = this._user(u.id, u.username, Date.parse(u.createdAt) || null);
      if (u.welcomeVideoSeenAt) rec.w = Date.parse(u.welcomeVideoSeenAt) || null;
    }
    const evs = Object.values(this.db.read("events") || {})
      .filter((e) => e && e.type && Date.parse(e.createdAt) >= since && !this.typeInfo(e.type).hidden)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    let first = null;
    for (const e of evs.slice(-RAW_CAP)) {
      const t = Date.parse(e.createdAt);
      if (first == null) first = t;
      const name = e.userId && users[e.userId] ? users[e.userId].username : null;
      this.record({ ts: t, type: e.type, detail: e.detail, actor: { name: name || "Anonyme" } }, { userId: e.userId || null, meta: e.meta, backfill: true });
    }
    if (first != null) this.meta.since = Math.min(this.meta.since, first);
  }
  serialize() {
    return {
      meta: this.meta,
      raw: { items: this.raw },
      sess: { items: this.sessions, open: [...this.open.values()] },
      hours: { items: [...this.hours.entries()] },
      users: { items: Object.fromEntries(this.users) },
    };
  }
  prune() {
    const t = this.now(), lim = t - MAX_AGE;
    if (this.raw.length && this.raw[0].t < lim) this.raw = this.raw.filter((e) => e.t >= lim);
    if (this.raw.length > RAW_CAP) this.raw.splice(0, this.raw.length - RAW_CAP);
    if (this.sessions.length && this.sessions[0].st < lim) this.sessions = this.sessions.filter((s) => s.st >= lim);
    if (this.sessions.length > SESS_CAP) this.sessions.splice(0, this.sessions.length - SESS_CAP);
    const hLim = Math.floor(t / HOUR) * HOUR - HOURS_KEEP * HOUR;
    for (const k of this.hours.keys()) if (k < hLim) this.hours.delete(k);
    for (const k of this.mins.keys()) if (k < t - 3 * HOUR) this.mins.delete(k);
    // Fiches pseudonymes : jours d'activité limités à 90 jours, fiche supprimée après 90 jours sans activité.
    const dnLim = paris(lim).dn;
    for (const [k, u] of this.users) {
      if (u.d && u.d.length && u.d[0] < dnLim) u.d = u.d.filter((x) => x >= dnLim);
      const last = Math.max(u.l || 0, u.s || 0, u.w || 0);
      if (last && last < lim) this.users.delete(k);
    }
    if (this.lat.length > 5000) this.lat.splice(0, this.lat.length - 5000);
  }
  save(force = false) {
    if (!this.db || !this.db.tables || (!this.dirty && !force)) return false;
    this.prune();
    this.db.tables.analytics = this.serialize();
    if (typeof this.db.commitOne === "function") this.db.commitOne("analytics");
    this.dirty = false;
    return true;
  }

  // ---------- Collecte ----------
  _hour(ts) {
    const k = Math.floor(ts / HOUR) * HOUR;
    let h = this.hours.get(k);
    if (!h) { h = { pk: 0, pu: 0, os: 0, n: 0, e: 0, pv: 0, rq: 0, e4: 0, e5: 0, h: LAT_BUCKETS.map(() => 0) }; this.hours.set(k, h); }
    return h;
  }
  _user(userId, name, createdAt) {
    const key = this.keyUser(userId);
    let u = this.users.get(key);
    if (!u) {
      if (this.users.size >= MAX_USERS) return { d: [], dv: [] };
      u = { n: name ? this.sanitize(name, 32) : "Joueur", s: createdAt || null, f0: null, l: null, d: [], w: null, wp: null, f: null, ev: 0, dv: [] };
      this.users.set(key, u);
    } else if (name) u.n = this.sanitize(name, 32);
    return u;
  }
  _active(u, t, dev) {
    const dn = paris(t).dn;
    if (!u.d.includes(dn)) { u.d.push(dn); u.d.sort((a, b) => a - b); if (u.d.length > USER_DAYS_KEEP) u.d.splice(0, u.d.length - USER_DAYS_KEEP); }
    if (!u.f0 || t < u.f0) u.f0 = t;
    if (!u.l || t > u.l) u.l = t;
    if (dev && !u.dv.includes(dev)) { u.dv.push(dev); if (u.dv.length > 6) u.dv.shift(); }
  }
  _touchView(s, t) {
    if (s.cur == null || s.cur < 0 || !s.vs[s.cur]) return;
    const e = s.vs[s.cur];
    e.du = Math.max(0, Math.min(1800, Math.round((t - s.st) / 1000 - e.o)));
  }
  _close(s) {
    this._touchView(s, s.en);
    s.cur = -1;
    this.open.delete(s.vk);
    this.sessions.push(s);
    if (this.sessions.length > SESS_CAP + 200) this.sessions.splice(0, this.sessions.length - SESS_CAP);
    this.dirty = true;
  }
  closeIdle() {
    const t = this.now();
    for (const s of [...this.open.values()]) if (t - s.en > SESSION_IDLE) this._close(s);
  }
  /**
   * Pulsation de présence (vue courante). `ctx` : { sid, view, userId, name, device, ua, ref, utm, headers, leave }.
   * Renvoie la session (ou null si ignorée : robot, identifiant invalide).
   */
  beat(ctx) {
    const t = this.now();
    const vk = this.keyVisitor(ctx.sid);
    let s = this.open.get(vk);
    if (s && t - s.en > SESSION_IDLE) { this._close(s); s = null; }
    if (ctx.leave) {
      if (s) { this._touchView(s, t); s.en = Math.max(s.en, t); s.cur = -1; this.dirty = true; }
      return s || null;
    }
    const ua = parseUa(ctx.ua);
    if (ua.bot) return null;
    const view = VIEW_RE.test(String(ctx.view || "")) ? String(ctx.view) : "autre";
    if (!s) {
      if (this.open.size >= MAX_OPEN) this.closeIdle();
      if (this.open.size >= MAX_OPEN) return null;
      const ref = cleanHost(ctx.ref);
      const utm = ctx.utm && typeof ctx.utm === "object" ? { s: cleanUtm(ctx.utm.s), m: cleanUtm(ctx.utm.m), c: cleanUtm(ctx.utm.c) } : null;
      const utmOk = utm && (utm.s || utm.m || utm.c) ? utm : null;
      const geo = geoOf(ctx.headers || {});
      const src = classifySource(ref, utmOk);
      s = {
        id: vk + "-" + t.toString(36), vk, k: vk, n: Analytics.visitorLabel(vk), u: 0, a: ctx.userId ? 0 : 1, st: t, en: t, pv: 0, ev: 0, vs: [], cur: -1,
        d: ctx.device === "mobile" || ctx.device === "desktop" ? ctx.device : "desktop", br: ua.br, os: ua.os,
        ref, utm: utmOk, src: src.src, ch: src.ch, cc: geo.cc, lang: geo.lang, gs: geo.gs,
      };
      this.open.set(vk, s);
    } else {
      if (t - s.en > VIEW_GAP) s.cur = -1; else this._touchView(s, t);
      s.en = t;
    }
    if (ctx.userId) {
      const u = this._user(ctx.userId, ctx.name, null);
      const uk = this.keyUser(ctx.userId);
      s.u = 1; s.k = uk; s.n = u.n || s.n;
      this.userSess.set(uk, vk);
      this._active(u, t, s.d + " · " + s.br + " · " + s.os);
    }
    if (s.cur < 0 || !s.vs[s.cur] || s.vs[s.cur].v !== view) {
      s.vs.push({ v: view, o: Math.round((t - s.st) / 1000), du: 0 });
      if (s.vs.length > VIEWS_PER_SESSION) s.vs.splice(1, 1); // garde la page d'entrée
      s.cur = s.vs.length - 1;
      s.pv++;
    }
    this.dirty = true;
    return s;
  }
  /** Événement visible du journal (actions métier, vues, erreurs). */
  record(ev, ctx = {}) {
    const t = ev.ts || this.now();
    const userId = ctx.userId || null;
    const info = this.typeInfo(ev.type);
    const r = { t, y: ev.type, k: "", n: ev.actor && ev.actor.name ? String(ev.actor.name).slice(0, 32) : "" };
    if (ev.type !== "page.view") r.x = this.sanitize(ev.detail || ""); // le détail d'une vue se déduit de la page
    if (ev.view) r.v = ev.view;
    if (ev.device) r.d = ev.device;
    let s = null;
    if (ev.type === "page.view" && ctx.sid) {
      const vk = this.keyVisitor(ctx.sid);
      s = this.open.get(vk) || null;
      r.k = userId ? this.keyUser(userId) : vk;
    } else if (userId) {
      r.k = this.keyUser(userId);
      const vk = this.userSess.get(r.k);
      const cand = vk ? this.open.get(vk) : null;
      if (cand && t - cand.en <= SESSION_IDLE) s = cand;
    }
    if (s) {
      r.s = s.id;
      if (!r.d) r.d = s.d;
      if (!r.v && s.cur >= 0 && s.vs[s.cur]) r.v = s.vs[s.cur].v;
      if (ev.type !== "page.view") s.ev++;
    }
    const m = ctx.meta && typeof ctx.meta === "object" ? ctx.meta : null;
    if (m) {
      const mm = {};
      if (Number.isFinite(Number(m.gax)) && Number(m.gax) >= 0) mm.g = Math.round(Number(m.gax) * 10000) / 10000;
      if (m.game) mm.gm = this.sanitize(m.game, 40);
      if (m.from && m.to) mm.p = this.sanitize(String(m.from) + "→" + String(m.to), 24);
      if (m.symbol) mm.sy = this.sanitize(m.symbol, 10);
      if (m.network) mm.nw = this.sanitize(m.network, 20);
      if (m.item) mm.it = this.sanitize(m.item, 48);
      if (Number.isFinite(Number(m.pct))) mm.pc = Math.max(0, Math.min(100, Math.round(Number(m.pct))));
      if (Object.keys(mm).length) r.m = mm;
    }
    this.raw.push(r);
    if (this.raw.length > RAW_CAP + 250) this.raw.splice(0, this.raw.length - RAW_CAP);
    if (!ctx.backfill || t > this.now() - HOURS_KEEP * HOUR) {
      const h = this._hour(t);
      if (ev.type === "page.view") h.pv++; else h.e++;
    }
    if (userId) {
      const u = this._user(userId, ev.actor && ev.actor.kind === "user" ? ev.actor.name : null, null);
      if (u.d) {
        this._active(u, t, s ? s.d + " · " + s.br + " · " + s.os : null);
        if (ev.type === "account.created") u.s = u.s ? Math.min(u.s, t) : t;
        if (ev.type === "onboarding.welcome") { if (!u.w) u.w = t; u.wp = Math.max(u.wp || 0, r.m && r.m.pc != null ? r.m.pc : 0); }
        if (!NOT_ACTION.test(ev.type) && info.cat !== "error") { if (!u.f || t < u.f) u.f = t; }
        u.ev++;
      }
    }
    this.dirty = true;
    return r;
  }
  /** Échantillon de présence (toutes les 10 s). */
  sample(online) {
    const t = this.now();
    const mk = Math.floor(t / MIN) * MIN;
    const m = this.mins.get(mk) || { o: 0, u: 0, v: 0 };
    m.o = Math.max(m.o, online.total); m.u = Math.max(m.u, online.users); m.v = Math.max(m.v, online.visitors);
    this.mins.set(mk, m);
    const h = this._hour(t);
    h.pk = Math.max(h.pk, online.total); h.pu = Math.max(h.pu, online.users); h.os += online.total; h.n++;
    if (online.total) this.dirty = true;
  }
  /** Requête API terminée (santé : volumes, erreurs, latences). */
  request({ status, ms, route }) {
    const t = this.now();
    const h = this._hour(t);
    h.rq++;
    if (status >= 500) h.e5++; else if (status >= 400) h.e4++;
    const i = latIdx(ms); if (i >= 0) h.h[i]++;
    this.lat.push({ t, ms, st: status });
    if (this.lat.length > 6000) this.lat.splice(0, 1000);
    if (route) {
      let e = this.endpoints.get(route);
      if (!e) { if (this.endpoints.size >= 300) return; e = { n: 0, e4: 0, e5: 0, sum: 0, h: LAT_BUCKETS.map(() => 0) }; this.endpoints.set(route, e); }
      e.n++; e.sum += ms; if (status >= 500) e.e5++; else if (status >= 400) e.e4++; if (i >= 0) e.h[i]++;
    }
  }

  // ---------- Requêtes ----------
  static validRange(r) { return Object.prototype.hasOwnProperty.call(RANGES, r) ? r : "24h"; }
  _filters(o) {
    const type = /^(cat:)?[a-z0-9_.]{1,40}$/.test(o.type || "") ? o.type : null;
    const view = VIEW_RE.test(o.view || "") ? o.view : null;
    const device = o.device === "mobile" || o.device === "desktop" ? o.device : null;
    const who = o.who === "user" || o.who === "visitor" ? o.who : null;
    const q = String(o.q || "").trim().toLowerCase().slice(0, 40);
    const ti = this.typeInfo;
    const typeOk = (y) => !type || (type.startsWith("cat:") ? ti(y).cat === type.slice(4) : y === type);
    return {
      echo: { type, view, device, who, q: q || null },
      any: !!(type || view || device || who || q),
      ev: (e) => typeOk(e.y) && (!view || e.v === view) && (!device || e.d === device)
        && (!who || (who === "user" ? e.k.startsWith("u_") : e.k.startsWith("v_")))
        && (!q || e.k.includes(q) || (e.n || "").toLowerCase().includes(q) || (e.x || "").toLowerCase().includes(q)),
      sess: (s) => (!view || s.vs.some((x) => x.v === view)) && (!device || s.d === device) && (!who || (who === "user" ? !!s.u : !s.u))
        && (!q || s.k.includes(q) || s.vk.includes(q) || (s.n || "").toLowerCase().includes(q)),
    };
  }
  _allSessions() { return this.sessions.concat([...this.open.values()]); }
  _buckets(rg, to) {
    const out = [];
    if (rg.step === "day") {
      let st = dayStart(to);
      const starts = [st];
      for (let i = 1; i < Math.round(rg.span / DAY); i++) { st = dayStart(st - 1); starts.unshift(st); }
      starts.forEach((s, i) => out.push({ t: s, end: i + 1 < starts.length ? starts[i + 1] : Infinity }));
    } else {
      const step = rg.step === "min" ? MIN : HOUR;
      const n = Math.round(rg.span / step);
      const last = Math.floor(to / step) * step;
      for (let i = n - 1; i >= 0; i--) out.push({ t: last - i * step, end: last - i * step + step });
    }
    return out;
  }
  _bucketIndex(buckets, t) {
    let lo = 0, hi = buckets.length - 1;
    if (!buckets.length || t < buckets[0].t) return -1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (buckets[mid].t <= t) lo = mid; else hi = mid - 1; }
    return t < buckets[lo].end ? lo : -1;
  }
  _peak(from, to) {
    let pk = 0, pu = 0, found = false;
    if (to - from <= 3 * HOUR) {
      for (const [k, m] of this.mins) if (k >= from - MIN && k < to) { pk = Math.max(pk, m.o); pu = Math.max(pu, m.u); found = true; }
    }
    if (!found) for (const [k, h] of this.hours) if (k + HOUR > from && k < to) { pk = Math.max(pk, h.pk); pu = Math.max(pu, h.pu); }
    return { pk, pu };
  }
  _health(from, to) {
    let rq = 0, e4 = 0, e5 = 0, p50 = null, p95 = null, p99 = null;
    if (to - from <= 3 * HOUR) {
      const ms = [], open = to >= this.now(); // période courante : inclut l'instant présent
      for (const x of this.lat) if (x.t >= from && (x.t < to || open)) { rq++; if (x.st >= 500) e5++; else if (x.st >= 400) e4++; ms.push(x.ms); }
      ms.sort((a, b) => a - b);
      p50 = quantile(ms, 0.5); p95 = quantile(ms, 0.95); p99 = quantile(ms, 0.99);
    } else {
      const hist = LAT_BUCKETS.map(() => 0);
      for (const [k, h] of this.hours) if (k + HOUR > from && k < to) { rq += h.rq; e4 += h.e4; e5 += h.e5; h.h.forEach((v, i) => { hist[i] += v; }); }
      p50 = histQuantile(hist, 0.5); p95 = histQuantile(hist, 0.95); p99 = histQuantile(hist, 0.99);
    }
    return { rq, e4, e5, err5: pct(e5, rq), err4: pct(e4, rq), p50, p95, p99 };
  }
  _kpis(evs, sess, from, to) {
    const c = {};
    let gConv = 0, gSwap = 0, gMarket = 0, gSend = 0;
    const vaultUsers = new Set(), actors = new Set();
    for (const e of evs) {
      c[e.y] = (c[e.y] || 0) + 1;
      if (e.k && e.y !== "page.view") actors.add(e.k);
      const g = e.m && e.m.g ? e.m.g : 0;
      if (e.y === "game.convert") gConv += g;
      else if (e.y === "trade.swap") gSwap += g;
      else if (e.y === "market.purchased") gMarket += g;
      else if (e.y === "wallet.send") gSend += g;
      if (e.y === "vault.opened" && e.k) vaultUsers.add(e.k);
    }
    const visitors = new Set(), anon = new Set();
    let dur = 0, bounces = 0, pages = 0;
    for (const s of sess) {
      visitors.add(s.u ? s.k : s.vk);
      if (s.a) anon.add(s.vk); // session commencée sans être connecté
      dur += Math.max(0, s.en - s.st); pages += s.pv;
      if (s.pv <= 1 && !s.ev) bounces++;
    }
    const pk = this._peak(from, to);
    const hl = this._health(from, to);
    let signups = c["account.created"] || 0;
    if (!this._fAny) { // sans filtre : les fiches joueurs couvrent toute la période, même au-delà du journal détaillé
      let n = 0; for (const u of this.users.values()) if (u.s && u.s >= from && u.s < to) n++;
      signups = Math.max(signups, n);
    }
    return {
      peak: pk.pk, peakUsers: pk.pu,
      visitors: visitors.size, anonVisitors: anon.size, sessions: sess.length,
      pageviews: c["page.view"] || 0, signups,
      convRate: pct(signups, anon.size),
      logins: c["auth.login"] || 0, loginFails: c["auth.failed"] || 0,
      activeActors: actors.size,
      vaults: c["vault.opened"] || 0, vaultUsers: vaultUsers.size,
      conversions: c["game.convert"] || 0, convGax: r1(gConv),
      swaps: c["trade.swap"] || 0, swapGax: r1(gSwap),
      orders: c["trade.order"] || 0,
      transfers: c["wallet.send"] || 0, transferGax: r1(gSend),
      deposits: c["wallet.deposit"] || 0,
      listings: c["market.listed"] || 0, sales: c["market.purchased"] || 0, unlisted: c["market.unlisted"] || 0, salesGax: r1(gMarket),
      airSubmitted: c["engagement.submitted"] || 0, airValidated: c["engagement.post"] || 0, airPending: c["engagement.pending"] || 0,
      airRejected: c["engagement.rejected"] || 0, airExpired: c["engagement.expired"] || 0, airClaimed: c["airdrop.claimed"] || 0,
      elite: c["elite.activated"] || 0, quests: (c["season.quest"] || 0) + (c["season.claim"] || 0),
      platforms: Object.entries(c).filter(([k]) => /^integration\./.test(k) && !/disconnected/.test(k)).reduce((s, [, v]) => s + v, 0),
      avgSession: sess.length ? Math.round(dur / sess.length / 1000) : null,
      bounceRate: pct(bounces, sess.length),
      pagesPerSession: sess.length ? r1(pages / sess.length) : null,
      errors5xx: hl.e5, requests: hl.rq, errRate: hl.err5, p50: hl.p50, p95: hl.p95,
    };
  }
  _dauWauMau(atDn) {
    let dau = 0, wau = 0, mau = 0;
    for (const u of this.users.values()) {
      if (!u.d || !u.d.length) continue;
      let d1 = false, d7 = false, d30 = false;
      for (let i = u.d.length - 1; i >= 0; i--) {
        const x = u.d[i];
        if (x > atDn) continue;
        if (x === atDn) d1 = true;
        if (x > atDn - 7) d7 = true;
        if (x > atDn - 30) { d30 = true; } else break;
      }
      if (d1) dau++; if (d7) wau++; if (d30) mau++;
    }
    return { dau, wau, mau };
  }
  _retention(nowTs) {
    const today = paris(nowTs).dn;
    // Cohortes hebdomadaires (lundi, heure de Paris) sur 8 semaines.
    const mondayDn = (dn) => dn - ((new Date(dn * DAY).getUTCDay() + 6) % 7);
    const thisMon = mondayDn(today);
    const rows = [];
    for (let w = 7; w >= 0; w--) {
      const start = thisMon - w * 7;
      rows.push({ start, label: new Date(start * DAY).toISOString().slice(0, 10), size: 0, r: { 1: [0, 0], 7: [0, 0], 30: [0, 0] } });
    }
    for (const u of this.users.values()) {
      if (!u.s) continue;
      const sd = paris(u.s).dn;
      const row = rows.find((r) => sd >= r.start && sd < r.start + 7);
      if (!row) continue;
      row.size++;
      for (const N of [1, 7, 30]) {
        if (sd + N > today) continue; // pas encore mesurable
        row.r[N][1]++;
        if ((u.d || []).some((x) => x >= sd + N)) row.r[N][0]++;
      }
    }
    return rows.map((r) => ({
      week: r.label, size: r.size,
      j1: { n: r.r[1][0], of: r.r[1][1], pct: pct(r.r[1][0], r.r[1][1]) },
      j7: { n: r.r[7][0], of: r.r[7][1], pct: pct(r.r[7][0], r.r[7][1]) },
      j30: { n: r.r[30][0], of: r.r[30][1], pct: pct(r.r[30][0], r.r[30][1]) },
    }));
  }
  query(opts = {}) {
    const now = this.now();
    const range = Analytics.validRange(opts.range);
    const rg = RANGES[range];
    const f = this._filters(opts);
    const to = now, from = now - rg.span, pFrom = from - rg.span;
    const evCur = [], evPrev = [];
    for (const e of this.raw) { if (e.t < pFrom || !f.ev(e)) continue; (e.t >= from ? evCur : evPrev).push(e); }
    const sessCur = [], sessPrev = [];
    for (const s of this._allSessions()) { if (s.st < pFrom || !f.sess(s)) continue; (s.st >= from ? sessCur : sessPrev).push(s); }
    this._fAny = f.any;
    const cur = this._kpis(evCur, sessCur, from, to), prev = this._kpis(evPrev, sessPrev, pFrom, from);
    // DAU / WAU / MAU (indépendants des filtres et de la période)
    const tdn = paris(now).dn;
    const au = this._dauWauMau(tdn), auY = this._dauWauMau(tdn - 1), auW = this._dauWauMau(tdn - 7), auM = this._dauWauMau(tdn - 30);
    const kpis = {};
    for (const k of Object.keys(cur)) kpis[k] = { v: cur[k], p: prev[k] };
    kpis.dau = { v: au.dau, p: auY.dau }; kpis.wau = { v: au.wau, p: auW.wau }; kpis.mau = { v: au.mau, p: auM.mau };
    kpis.stickiness = { v: pct(au.dau, au.mau), p: pct(auY.dau, auY.mau) };

    // Chronologie
    const buckets = this._buckets(rg, to).map((b) => ({ t: b.t, end: b.end, online: 0, avg: null, users: 0, pv: 0, ev: 0, cats: {}, rq: 0, e5: 0, signups: 0, visitors: 0 }));
    const rawFrom = this.raw.length ? this.raw[0].t : now;
    for (const e of evCur) {
      const i = this._bucketIndex(buckets, e.t); if (i < 0) continue;
      const b = buckets[i];
      if (e.y === "page.view") b.pv++; else { b.ev++; inc(b.cats, this.typeInfo(e.y).cat); }
      if (e.y === "account.created" && f.any) b.signups++;
    }
    if (!f.any) for (const u of this.users.values()) { if (!u.s || u.s < from) continue; const i = this._bucketIndex(buckets, u.s); if (i >= 0) buckets[i].signups++; }
    const bVis = buckets.map(() => new Set());
    for (const s of sessCur) { const i = this._bucketIndex(buckets, s.st); if (i >= 0) bVis[i].add(s.u ? s.k : s.vk); }
    bVis.forEach((set, i) => { buckets[i].visitors = set.size; });
    if (rg.step === "min") {
      for (const b of buckets) { const m = this.mins.get(b.t); if (m) { b.online = m.o; b.users = m.u; } }
      for (const x of this.lat) { const i = this._bucketIndex(buckets, x.t); if (i >= 0) { buckets[i].rq++; if (x.st >= 500) buckets[i].e5++; } }
    } else {
      for (const [k, h] of this.hours) {
        const i = this._bucketIndex(buckets, k); if (i < 0) continue;
        const b = buckets[i];
        b.online = Math.max(b.online, h.pk); b.users = Math.max(b.users, h.pu); b.rq += h.rq; b.e5 += h.e5;
        b._os = (b._os || 0) + h.os; b._n = (b._n || 0) + h.n;
        if (!f.any && k < rawFrom) { b.pv += h.pv; b.ev += h.e; } // avant le journal détaillé : agrégats horaires
      }
      for (const b of buckets) { if (b._n) b.avg = r1(b._os / b._n); delete b._os; delete b._n; }
    }
    for (const b of buckets) delete b.end;

    // Types d'événements
    const byType = {};
    for (const e of evCur) inc(byType, e.y);
    const types = Object.entries(byType).map(([type, n]) => { const ti = this.typeInfo(type); return { type, n, cat: ti.cat, label: ti.label }; }).sort((a, b) => b.n - a.n);

    // Carte de chaleur jour × heure (au moins 7 jours)
    const hmFrom = Math.min(from, now - 7 * DAY);
    const heat = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const e of this.raw) { if (e.t < hmFrom || !f.ev(e)) continue; const p = paris(e.t); heat[p.wd][p.h]++; }

    // Entonnoir
    const cohort = [...this.users.values()].filter((u) => u.s && u.s >= from && u.s < to);
    const ttfa = cohort.filter((u) => u.f && u.f >= u.s).map((u) => (u.f - u.s) / 1000).sort((a, b) => a - b);
    const funnel = {
      steps: [
        { k: "visit", label: "Visites", n: sessCur.length },
        { k: "signup_view", label: "Page d'inscription vue", n: sessCur.filter((s) => s.vs.some((v) => v.v === "signup")).length },
        { k: "created", label: "Compte créé", n: cohort.length },
        { k: "welcome", label: "Vidéo de bienvenue vue", n: cohort.filter((u) => u.w).length, sub: { label: "regardée jusqu'au bout (≥ 90 %)", n: cohort.filter((u) => u.w && (u.wp || 0) >= 90).length } },
        { k: "first_action", label: "Première action", n: cohort.filter((u) => u.w && u.f).length, sub: { pre: "", label: "au total, avec ou sans vidéo", n: cohort.filter((u) => u.f).length } },
      ],
      medianTimeToFirstActionSec: ttfa.length ? Math.round(quantile(ttfa, 0.5)) : null,
    };

    // Pages
    const pages = {};
    for (const s of sessCur) {
      s.vs.forEach((x, i) => {
        const p = pages[x.v] || (pages[x.v] = { view: x.v, views: 0, durSum: 0, durN: 0, entries: 0, exits: 0, bounces: 0, sessions: new Set() });
        p.views++; p.sessions.add(s.id);
        if (x.du > 0) { p.durSum += x.du; p.durN++; }
        if (i === 0) { p.entries++; if (s.pv <= 1 && !s.ev) p.bounces++; }
        if (i === s.vs.length - 1) p.exits++;
      });
    }
    const pageList = Object.values(pages).map((p) => ({
      view: p.view, views: p.views, sessions: p.sessions.size, avgTimeSec: p.durN ? Math.round(p.durSum / p.durN) : null,
      entries: p.entries, exits: p.exits, exitRate: pct(p.exits, p.views), bounceRate: pct(p.bounces, p.entries),
    })).sort((a, b) => b.views - a.views);

    // Technique, acquisition, géographie
    const tech = { devices: {}, browsers: {}, os: {} }, acq = { channels: {}, sources: {}, campaigns: {}, refs: {} }, geo = { countries: {}, langs: {} };
    let geoSrc = { cdn: 0, langue: 0 };
    for (const s of sessCur) {
      inc(tech.devices, s.d); inc(tech.browsers, s.br || "Autre"); inc(tech.os, s.os || "Autre");
      inc(acq.channels, s.ch || "Direct"); inc(acq.sources, s.src || "Direct");
      if (s.utm) inc(acq.campaigns, [s.utm.s || "—", s.utm.m || "—", s.utm.c || "—"].join(" / "));
      if (s.ref) inc(acq.refs, s.ref);
      inc(geo.countries, s.cc || "Inconnu"); if (s.lang) inc(geo.langs, s.lang);
      if (s.gs) geoSrc[s.gs]++;
    }
    const srcSignups = {};
    for (const s of sessCur) if (s.u) inc(srcSignups, s.src || "Direct");

    // Économie et marketplace
    const byGame = {}, pairs = {}, swapPairs = {}, items = {}, networks = {}, airByNet = {};
    for (const e of evCur) {
      const m = e.m || {};
      if (e.y === "game.convert") { const g = byGame[m.gm || "Autre"] || (byGame[m.gm || "Autre"] = { n: 0, gax: 0 }); g.n++; g.gax += m.g || 0; if (m.p) inc(pairs, m.p); }
      if (e.y === "trade.swap" && m.p) { const sp = swapPairs[m.p] || (swapPairs[m.p] = { n: 0, gax: 0 }); sp.n++; sp.gax += m.g || 0; }
      if ((e.y === "market.purchased" || e.y === "market.listed") && m.it) { const it = items[m.it] || (items[m.it] = { listed: 0, sold: 0, gax: 0 }); if (e.y === "market.listed") it.listed++; else { it.sold++; it.gax += m.g || 0; } }
      if (/^engagement\./.test(e.y)) { const nw = m.nw || "?"; const a = airByNet[nw] || (airByNet[nw] = { submitted: 0, validated: 0, pending: 0, rejected: 0, expired: 0 });
        const map = { "engagement.submitted": "submitted", "engagement.post": "validated", "engagement.pending": "pending", "engagement.rejected": "rejected", "engagement.expired": "expired" };
        if (map[e.y]) a[map[e.y]]++; }
      if (e.y === "wallet.send" && m.sy) inc(networks, m.sy);
    }
    const toList = (o) => Object.entries(o).map(([k, v]) => ({ k, ...v, gax: v.gax != null ? r1(v.gax) : undefined })).sort((a, b) => (b.n || b.sold || b.submitted || 0) - (a.n || a.sold || a.submitted || 0));

    // Joueurs / visiteurs les plus actifs
    const actors = {};
    for (const e of evCur) {
      if (!e.k) continue;
      const a = actors[e.k] || (actors[e.k] = { key: e.k, name: e.n, kind: e.k.startsWith("u_") ? "user" : "visitor", actions: 0, views: 0, last: 0, first: e.t });
      if (e.y === "page.view") a.views++; else a.actions++;
      a.last = Math.max(a.last, e.t); a.first = Math.min(a.first, e.t); if (e.n) a.name = e.n;
    }
    const actorList = Object.values(actors).sort((a, b) => b.actions - a.actions || b.views - a.views).slice(0, 200);

    // Options de filtre (30 derniers jours)
    const optTypes = {}, optViews = {};
    for (const e of this.raw) { if (e.t < now - 30 * DAY) continue; inc(optTypes, e.y); if (e.v) inc(optViews, e.v); }

    return {
      ok: true, now, range, rangeLabel: rg.label, from, to, step: rg.step, filters: f.echo,
      kpis, timeline: buckets, types, heatmap: heat, funnel, retention: this._retention(now),
      pages: pageList,
      tech: { devices: top(tech.devices), browsers: top(tech.browsers), os: top(tech.os) },
      acquisition: { channels: top(acq.channels), sources: top(acq.sources, 20), campaigns: top(acq.campaigns, 20), referrers: top(acq.refs, 20), signupsBySource: top(srcSignups) },
      geo: { countries: top(geo.countries, 30), langs: top(geo.langs, 20), basis: geoSrc },
      economy: { byGame: toList(byGame), convPairs: top(pairs, 15), swapPairs: toList(swapPairs), transferSymbols: top(networks) },
      market: { items: toList(items).slice(0, 30) },
      airdrops: { byNetwork: toList(airByNet) },
      actors: actorList,
      health: this.health(from, to),
      coverage: { rawFrom: this.raw.length ? this.raw[0].t : null, rawCount: this.raw.length, rawCap: RAW_CAP, sessionsFrom: this.sessions.length ? this.sessions[0].st : null, trackSince: this.meta.trackSince, historySince: this.meta.since },
      options: {
        types: Object.entries(optTypes).sort((a, b) => b[1] - a[1]).map(([type, n]) => ({ type, n, label: this.typeInfo(type).label, cat: this.typeInfo(type).cat })),
        views: Object.entries(optViews).sort((a, b) => b[1] - a[1]).map(([view, n]) => ({ view, n })),
      },
    };
  }
  health(from, to) {
    const t = this.now();
    const db = this.db || {};
    const range = from != null ? this._health(from, to) : this._health(t - HOUR, t);
    const endpoints = [...this.endpoints.entries()].map(([route, e]) => ({
      route, n: e.n, e4: e.e4, e5: e.e5, avgMs: e.n ? Math.round(e.sum / e.n) : null, p95: histQuantile(e.h, 0.95), errRate: pct(e.e5, e.n),
    })).sort((a, b) => b.e5 - a.e5 || (b.p95 || 0) - (a.p95 || 0) || b.n - a.n).slice(0, 15);
    const lf = db.persistStatus || null;
    let bytes = null;
    try { bytes = Buffer.byteLength(JSON.stringify(this.serialize())); } catch {}
    return {
      ...range,
      persistence: db.remote ? "supabase" : "local",
      lastFlush: lf ? { ok: lf.ok, at: lf.at, ms: lf.ms, error: lf.error ? this.sanitize(lf.error, 120) : null } : null,
      pendingWrite: !!db.dirty,
      uptimeSec: Math.round((t - this.bootAt) / 1000), bootAt: this.bootAt, boots: (this.meta.boots || []).slice(-10),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576), node: process.version,
      endpoints,
      store: { raw: this.raw.length, rawCap: RAW_CAP, sessions: this.sessions.length, openSessions: this.open.size, sessCap: SESS_CAP, users: this.users.size, hours: this.hours.size, bytes },
    };
  }
  /** Fiche détaillée d'un joueur ou visiteur (clé pseudonyme). */
  user(key) {
    if (!KEY_RE.test(String(key || ""))) return null;
    const u = key.startsWith("u_") ? this.users.get(key) : null;
    const evs = this.raw.filter((e) => e.k === key);
    const sess = this._allSessions().filter((s) => s.k === key || s.vk === key).sort((a, b) => b.st - a.st);
    if (!u && !evs.length && !sess.length) return null;
    const byCat = {}, byType = {};
    let gConv = 0, gSwap = 0;
    for (const e of evs) { inc(byCat, this.typeInfo(e.y).cat); inc(byType, e.y); if (e.y === "game.convert") gConv += (e.m && e.m.g) || 0; if (e.y === "trade.swap") gSwap += (e.m && e.m.g) || 0; }
    const devices = {}, browsers = {}, oss = {}, sources = {};
    let dur = 0, pages = 0, bounces = 0;
    for (const s of sess) { inc(devices, s.d); inc(browsers, s.br); inc(oss, s.os); inc(sources, s.src || "Direct"); dur += s.en - s.st; pages += s.pv; if (s.pv <= 1 && !s.ev) bounces++; }
    const today = paris(this.now()).dn;
    const name = (u && u.n) || (evs.length && evs[evs.length - 1].n) || (sess[0] && sess[0].n) || Analytics.visitorLabel(key);
    const firstSeen = Math.min(...[u && u.f0, evs[0] && evs[0].t, sess.length && sess[sess.length - 1].st].filter(Boolean));
    const lastSeen = Math.max(...[u && u.l, evs.length && evs[evs.length - 1].t, sess[0] && sess[0].en].filter(Boolean));
    return {
      ok: true, key, kind: key.startsWith("u_") ? "user" : "visitor", name,
      firstSeen: Number.isFinite(firstSeen) ? firstSeen : null, lastSeen: Number.isFinite(lastSeen) ? lastSeen : null,
      signupAt: u ? u.s : null, welcome: u && u.w ? { at: u.w, pct: u.wp } : null, firstActionAt: u ? u.f : null,
      activeDays: u ? { total: u.d.length, last30: u.d.filter((d) => d > today - 30).map((d) => new Date(d * DAY).toISOString().slice(0, 10)) } : null,
      contexts: u ? u.dv : [],
      totals: { events: evs.filter((e) => e.y !== "page.view").length, pageviews: evs.filter((e) => e.y === "page.view").length, convGax: r1(gConv), swapGax: r1(gSwap) },
      byCat: top(byCat, 30), byType: top(byType, 40),
      sessionsSummary: { n: sess.length, avgSec: sess.length ? Math.round(dur / sess.length / 1000) : null, pagesPerSession: sess.length ? r1(pages / sess.length) : null, bounceRate: pct(bounces, sess.length) },
      devices: top(devices), browsers: top(browsers), os: top(oss), sources: top(sources),
      sessions: sess.slice(0, 50).map((s) => ({ id: s.id, st: s.st, en: s.en, durSec: Math.round((s.en - s.st) / 1000), pv: s.pv, ev: s.ev, d: s.d, br: s.br, os: s.os, src: s.src, ch: s.ch, cc: s.cc, live: this.open.has(s.vk) && this.now() - s.en < 2 * MIN, views: s.vs.map((x) => ({ v: x.v, at: s.st + x.o * 1000, du: x.du })) })),
      events: evs.slice(-300).reverse().map((e) => ({ t: e.t, type: e.y, label: this.typeInfo(e.y).label, cat: this.typeInfo(e.y).cat, detail: e.x || (e.y === "page.view" ? "Ouvre « " + vname0(e.v) + " »" : ""), view: e.v || null, device: e.d || null, gax: e.m && e.m.g != null ? e.m.g : null, session: e.s || null })),
    };
  }
  /** Export CSV de la vue filtrée (séparateur « ; », UTF-8 avec BOM pour Excel). */
  csv(opts = {}) {
    const range = Analytics.validRange(opts.range);
    const rg = RANGES[range];
    const f = this._filters(opts);
    const to = this.now(), from = to - rg.span;
    const lines = [];
    if (opts.kind === "sessions") {
      lines.push(["debut_paris", "fin_paris", "duree_s", "pages", "actions", "rebond", "cle", "acteur", "connecte", "appareil", "navigateur", "systeme", "source", "canal", "pays_estime", "langue", "parcours"].join(";"));
      for (const s of this._allSessions().filter((s) => s.st >= from && f.sess(s)).sort((a, b) => a.st - b.st)) {
        lines.push([isoParis(s.st), isoParis(s.en), Math.round((s.en - s.st) / 1000), s.pv, s.ev, s.pv <= 1 && !s.ev ? "oui" : "non", s.k, s.n, s.u ? "oui" : "non", s.d, s.br, s.os, s.src, s.ch, s.cc || "", s.lang || "", s.vs.map((x) => x.v + "(" + x.du + "s)").join(" > ")].map(csvCell).join(";"));
      }
    } else {
      lines.push(["date_paris", "type", "libelle", "categorie", "acteur", "cle", "vue", "appareil", "detail", "volume_gax"].join(";"));
      for (const e of this.raw) {
        if (e.t < from || !f.ev(e)) continue;
        const ti = this.typeInfo(e.y);
        lines.push([isoParis(e.t), e.y, ti.label, ti.cat, e.n, e.k, e.v || "", e.d || "", e.x || (e.y === "page.view" ? "Ouvre « " + (e.v || "?") + " »" : ""), e.m && e.m.g != null ? String(e.m.g).replace(".", ",") : ""].map(csvCell).join(";"));
      }
    }
    return "\uFEFF" + lines.join("\r\n") + "\r\n";
  }
}

module.exports = { Analytics, RANGES, parseUa, geoOf, classifySource, csvCell, paris, dayStart, KEY_RE };
