"use strict";
// GAX — Connexions de plateformes de jeux RÉELLES (zéro dépendance).
//
// Niveau d'intégration par plateforme (tous les chiffres affichés sont vrais) :
//  • steam    — API officielle Steam (clé Web API de l'utilisateur + SteamID64) :
//               profil + bibliothèque réels (GetPlayerSummaries / GetOwnedGames).
//  • epic     — OAuth2 réel : l'utilisateur fournit le code d'autorisation d'une
//               application Epic enregistrée (client_id + client_secret), GAX échange
//               le code contre un token sur l'endpoint officiel, puis lit les
//               entitlements réels de l'account Epic.
//  • rockstar — AUCUNE API publique n'existe : liaison MANUELLE (pseudonyme + note).
//               GAX ne demande JAMAIS un mot de passe, ne scrape jamais socialclub.
//  • wizard   — (Wizard101) AUCUNE API publique : liaison MANUELLE honnête.
//
// Règles : les tokens/clés fournis par l'utilisateur sont stockés dans la table
// "real_conns" (marqués virtual:false côté données, mais la plateforme est un Mode Arena :
// les clés ne servent qu'aux appels API de l'utilisateur lui-même).
// Rate-limit : 1 appel Steam / 2 s par (clé, steamid) — respect de l'API publique.

const STEAM_BASE = "https://api.steampowered.com/";
const EPIC_TOKEN_URL = "https://account-public-service-prod.ol.epicgames.com/account/api/oauth/token";
const EPIC_ENTITLEMENTS_URL = "https://entitlement-public-service-prod06.ol.epicgames.com/entitlement/api/v1/entitlements";
const STEAM_MIN_GAP_MS = 2000;

const { cleanString } = require("./util");

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

class RealIntegrations {
  constructor(db) {
    this.db = db;
    this._rate = new Map();
  }

  close() { this._rate.clear(); }

  // ---------- Lecture des connexions ----------
  connsOf(userId) {
    return Object.values(this.db.read("real_conns")).filter((c) => c.userId === userId);
  }
  conn(userId, platform) {
    return this.connsOf(userId).find((c) => c.platform === platform) || null;
  }

  /** Insère ou remplace proprement une connexion (id fixe par plateforme). */
  upsert(rec) {
    this.db.remove("real_conns", rec.id); // silencieux si absente
    return this.db.insert("real_conns", rec);
  }

  platforms() {
    return [
      { id: "steam", name: "Steam", level: "real", badge: "CONNEXION RÉELLE — API OFFICIELLE", desc: "Clé Web API Steam de votre compte (gratuite) + SteamID64 : profil et bibliothèque de jeux LUS SUR VOTRE COMPTE STEAM." },
      { id: "epic", name: "Epic Games", level: "oauth", badge: "CONNEXION RÉELLE — OAUTH2", desc: "Échange OAuth2 réel du code d'autorisation (application Epic enregistrée par vos soins) vers un token, puis lecture des entitlements de votre account Epic." },
      { id: "rockstar", name: "Rockstar Games", level: "manual", badge: "LIAISON MANUELLE", desc: "Rockstar n'expose aucune API publique. GAX ne demande jamais de mot de passe et ne scrape jamais Social Club : liaison manuelle (pseudonyme + suivi non automatisé)." },
      { id: "wizard", name: "Wizard101", level: "manual", badge: "LIAISON MANUELLE", desc: "Aucune API publique Wizard101. Liaison manuelle honnête (pseudo du royaume) — aucune donnée réelle n'est lue, aucune donnée n'est envoyée." },
    ];
  }

  // ================= STEAM =================
  _throttle(k) {
    const now = Date.now();
    const wait = STEAM_MIN_GAP_MS - (now - (this._rate.get(k) || 0));
    return wait > 0 ? new Promise((r) => setTimeout(r, wait)).then(() => (this._rate.set(k, Date.now()), true)) : ((this._rate.set(k, now), false));
  }

  async _steam(endpoint, key, steamId, extra = {}) {
    await this._throttle(key + "|" + steamId);
    const qs = new URLSearchParams({ key, steamid: steamId, ...extra });
    const url = STEAM_BASE + endpoint + "?" + qs.toString();
    let resp;
    try {
      resp = await fetch(url, { signal: AbortSignal.timeout(25000), headers: { Accept: "application/json" } });
    } catch {
      throw new HttpError(502, "steam_unavailable", "API Steam injoignable — réessayez plus tard.");
    }
    const txt = await resp.text();
    let data;
    try { data = JSON.parse(txt); } catch { data = null; }
    if (resp.status === 403) throw new HttpError(400, "invalid_key", "Clé Steam Web API rejetée (403). Récupérez-la sur steamcommunity.com/dev/apikey (elle doit appartenir à votre compte, 100 requêtes/jour).");
    if (resp.status === 400 && txt.includes("Required parameter")) throw new HttpError(400, "bad_params", "Paramètres Steam invalides (key/steamid).");
    if (!data || !data.response) throw new HttpError(502, "steam_error", "Réponse inattendue de l'API Steam (" + resp.status + ").");
    if (data.response.errormessage) throw new HttpError(502, "steam_error", data.response.errormessage);
    return data.response;
  }

  /** Vérifie la clé + steamid via GetPlayerSummaries (appel réel). */
  /** Clé Steam du serveur (GAX_STEAM_API_KEY) : permet de connecter Steam avec le seul profil. */
  serverSteamKey() { return (process.env.GAX_STEAM_API_KEY || "").trim() || null; }

  /** Accepte un SteamID64, une URL de profil (/profiles/… ou /id/…) ou un identifiant personnalisé. */
  async resolveSteamId(input, key) {
    let s = String(input || "").trim();
    const m = s.match(/steamcommunity\.com\/(profiles|id)\/([^/?#\s]+)/i);
    if (m) s = m[2];
    if (/^\d{15,20}$/.test(s)) return s;
    if (/^\d+$/.test(s)) throw new HttpError(400, "bad_steamid", "SteamID64 invalide : 17 chiffres, ex. 76561198XXXXXXXXX (visible sur votre profil Steam).");
    if (!/^[A-Za-z0-9_-]{2,64}$/.test(s)) throw new HttpError(400, "bad_steamid", "Profil Steam invalide : collez l'URL de votre profil, votre identifiant personnalisé ou votre SteamID64 (17 chiffres).");
    await this._throttle(key + "|vanity");
    let data = null;
    try {
      const r = await fetch(STEAM_BASE + "ISteamUser/ResolveVanityURL/v1/?" + new URLSearchParams({ key, vanityurl: s }), { signal: AbortSignal.timeout(20000) });
      if (r.status === 403) throw new HttpError(400, "invalid_key", "Clé Steam Web API rejetée (403).");
      data = await r.json().catch(() => null);
    } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(502, "steam_unavailable", "API Steam injoignable — réessayez plus tard."); }
    const sid = data && data.response && data.response.success === 1 ? data.response.steamid : null;
    if (!sid) throw new HttpError(404, "steam_notfound", "Aucun profil Steam ne correspond à « " + s + " ».");
    return sid;
  }

  async steamConnect(userId, apiKey, steamId64, label) {
    apiKey = cleanString(apiKey, 64);
    apiKey = apiKey ? apiKey.trim() : null;
    const userKey = apiKey;
    if (!apiKey) apiKey = this.serverSteamKey();
    if (!apiKey) throw new HttpError(400, "missing_key", "Clé Web API Steam requise (steamcommunity.com/dev/apikey).");
    const sid = await this.resolveSteamId(cleanString(steamId64, 200), apiKey);
    const res = await this._steam("ISteamUser/GetPlayerSummaries/v2/", apiKey, sid);
    const p = (res.players || [])[0];
    if (!p) throw new HttpError(502, "steam_notfound", "Aucun profil trouvé pour ce SteamID / cette combinaison de clé (la clé doit appartenir à ce compte).");
    const rec = this.upsert({
      id: "rc_" + userId + "_steam", userId, platform: "steam", mode: "real",
      label: label || p.personaname || "Steam",
      steamId64: sid, apiKey: userKey || null, usesServerKey: !userKey,
      profile: {
        steamid: p.steamid, personaName: p.personaname, profileUrl: p.profileurl,
        avatar: p.avatar, communityVisibility: p.communityvisibilitystate,
        personaState: p.persona_state, lastLogOff: p.lastlogoff, country: p.loccountrycode,
      },
      virtual: false, source: "steam-web-api",
    });
    this.db.insert("events", { userId, type: "integration.steam_connected", detail: "Steam connecté (API réelle) — " + p.personaname });
    this.db.insert("notifications", { userId, type: "integration", title: "Steam connecté", body: "Profil « " + p.personaname + " » relié via l'API officielle.", virtual: false, read: false });
    return rec;
  }

  /** Bibliothèque réelle (GetOwnedGames) → snapshot persisté. */
  async steamLibrary(userId) {
    const c = this.conn(userId, "steam");
    if (!c) throw new HttpError(409, "not_connected", "Connectez Steam d'abord.");
    const key = c.apiKey || this.serverSteamKey();
    if (!key) throw new HttpError(409, "missing_key", "Reconnectez Steam avec votre clé Web API.");
    const res = await this._steam("IPlayerService/GetOwnedGames/v1/", key, c.steamId64, { include_appinfo: "true", include_played_free_games: "true", include_playtime: "true" });
    const games = (res.games || []).map((g) => ({
      appid: g.appid, name: g.name, playtimeForever: g.playtime_forever || 0,
      image: "https://cdn.cloudflare.steamstatic.com/steam/apps/" + g.appid + "/capsule_231x87.jpg",
      imgAvailable: g.img === 1,
    }));
    const totalMin = games.reduce((s, g) => s + g.playtimeForever, 0);
    this.db.patch("real_conns", c.id, {
      library: { fetchedAt: new Date().toISOString(), count: games.length, totalPlaytimeMin: totalMin, games },
    });
    return { count: games.length, totalPlaytimeMin: totalMin, games: games.slice(0, 100), truncated: games.length > 100, source: "steam-web-api", virtual: false };
  }

  // ================= EPIC (OAuth2 réel) =================
  async epicConnect(userId, b) {
    const clientId = cleanString(b.clientId, 128);
    const clientSecret = cleanString(b.clientSecret, 256);
    const code = cleanString(b.code, 512);
    const redirectUri = cleanString(b.redirectUri, 300) || "http://localhost:4399/api/integrations/epic/callback";
    if (!clientId || !clientSecret || !code) throw new HttpError(400, "missing_fields", "client_id, client_secret et code d'autorisation requis (votre application Epic).");

    const auth = "Basic " + Buffer.from(clientId + ":" + clientSecret).toString("base64");
    const body = new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirectUri }).toString();
    let resp;
    try {
      resp = await fetch(EPIC_TOKEN_URL, {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
        body, signal: AbortSignal.timeout(25000),
      });
    } catch {
      throw new HttpError(502, "epic_unavailable", "Service Epic injoignable — réessayez plus tard.");
    }
    const d = await resp.json().catch(() => ({}));
    if (!resp.ok || !d.access_token) {
      throw new HttpError(400, "epic_auth_failed", "Échange OAuth2 Epic échoué (" + resp.status + " : " + (d.errorMessage || d.message || "vérifiez client_id/client_secret/code et redirect_uri") + ").");
    }
    let entitlements = null;
    try {
      const er = await fetch(EPIC_ENTITLEMENTS_URL, { headers: { Authorization: "bearer " + d.access_token }, signal: AbortSignal.timeout(25000) });
      if (er.ok) {
        const ed = await er.json().catch(() => ({}));
        entitlements = Array.isArray(ed.data)
          ? ed.data.map((x) => ({ appId: x.appId, title: x.catalogItemName || x.catalogItemId, type: x.entitlementType }))
          : null;
      }
    } catch { /* les entitlements sont un confort, le token est déjà validé */ }

    const rec = this.upsert({
      id: "rc_" + userId + "_epic", userId, platform: "epic", mode: "oauth",
      clientId,
      epicToken: {
        // Le token est stocké pour vos propres lectures. En production : coffre fort (KMS).
        refreshToken: d.refresh_token || null,
        expiresAt: Date.now() + (d.expires_in || 14400) * 1000,
        obtainedAt: new Date().toISOString(),
      },
      entitlements: entitlements || [],
      epicAccount: d.account_id ? { id: d.account_id, displayName: d.displayName } : null,
      virtual: false, source: "epic-oauth2",
    });
    this.db.insert("events", { userId, type: "integration.epic_connected", detail: "Epic Games connecté (OAuth2 réel)" });
    this.db.insert("notifications", { userId, type: "integration", title: "Epic Games connecté", body: "Token OAuth2 obtenu — " + (rec.entitlements ? rec.entitlements.length + " entitlements" : "entitlements non listés") + ".", virtual: false, read: false });
    return rec;
  }

  // ================= MANUEL (Rockstar / Wizard101) =================
  manualLink(userId, platform, b) {
    if (!["rockstar", "wizard"].includes(platform)) throw new HttpError(400, "bad_platform", "Cette plateforme n'accepte que la liaison manuelle.");
    const username = cleanString(b.username, 60);
    if (!username) throw new HttpError(400, "username_required", "Pseudonyme requis.");
    const notes = cleanString(b.notes, 300);
    const rec = this.upsert({
      id: "rc_" + userId + "_" + platform, userId, platform, mode: "manual",
      username, notes: notes || null,
      virtual: false, source: "manuel",
      notice: platform === "rockstar"
        ? "Aucune API publique Rockstar. Aucune donnée de Social Club n'est lue ni envoyée ; le suivi reste non automatisé (respect des ToS)."
        : "Aucune API publique Wizard101. Aucune donnée de compte n'est lue ni envoyée ; liaison déclarative uniquement.",
    });
    this.db.insert("events", { userId, type: "integration." + platform + "_linked", detail: "Liaison manuelle : " + username });
    this.db.insert("notifications", { userId, type: "integration", title: platform === "rockstar" ? "Rockstar lié (manuel)" : "Wizard101 lié (manuel)", body: "Pseudonyme « " + username + " » enregistré — aucune donnée réelle lue.", virtual: false, read: false });
    return rec;
  }

  disconnect(userId, platform) {
    const c = this.conn(userId, platform);
    if (!c) throw new HttpError(404, "not_connected", "Aucune connexion pour cette plateforme.");
    this.db.remove("real_conns", c.id);
    this.db.insert("events", { userId, type: "integration." + platform + "_disconnected", detail: "Connexion " + platform + " révoquée." });
    return { disconnected: true };
  }

  // Vue agrégée
  summary(userId) {
    const conns = this.connsOf(userId);
    const byP = {};
    for (const c of conns) byP[c.platform] = c;
    return this.platforms().map((p) => {
      const c = byP[p.id];
      let data = null;
      if (c) {
        data = { connected: true, mode: c.mode, label: c.label || c.username || c.epicAccount?.displayName || null, since: c.createdAt };
        if (p.id === "steam") {
          data.profile = c.profile;
          data.steamId64 = c.steamId64;
          data.library = c.library ? { count: c.library.count, totalPlaytimeMin: c.library.totalPlaytimeMin, fetchedAt: c.library.fetchedAt, top: (c.library.games || []).slice(0, 12) } : null;
        }
        if (p.id === "epic") { data.entitlementCount = (c.entitlements || []).length; data.entitlements = (c.entitlements || []).slice(0, 30); }
        if (c.notice) data.notice = c.notice;
      }
      return { ...p, connected: !!c, data };
    });
  }
}

module.exports = { RealIntegrations };
