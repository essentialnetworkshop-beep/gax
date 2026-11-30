"use strict";
// GAX — Mini-framework API : router, contexte, helpers d'erreurs et de lecture du body.
const { now, cleanString } = require("../lib/util");
const { safeEqual } = require("../lib/security");

function createRouter(app) {
  const routes = [];
  const r = {
    add(method, pattern, handler, opts = {}) {
      const keys = [];
      const regex = new RegExp("^" + pattern.replace(/:[A-Za-z_]+/g, (m) => {
        keys.push(m.slice(1));
        return "([^/]+)";
      }) + "$");
      routes.push({ method, regex, keys, handler, opts });
      return r;
    },
    get(p, h, o) { return r.add("GET", p, h, o); },
    post(p, h, o) { return r.add("POST", p, h, o); },
    patch(p, h, o) { return r.add("PATCH", p, h, o); },
    del(p, h, o) { return r.add("DELETE", p, h, o); },

    match(method, path) {
      for (const route of routes) {
        if (route.method !== method) continue;
        const m = route.regex.exec(path);
        if (m) {
          const params = {};
          route.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
          return { handler: route.handler, params, opts: route.opts };
        }
      }
      return null;
    },
  };
  return r;
}

class HttpError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

async function readBody(req, limit = 1_000_000) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "payload_too_large", "Payload trop volumineux.");
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "invalid_json", "Le corps de la requête n'est pas un JSON valide.");
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function ok(res, data = {}, status = 200) {
  sendJson(res, status, { ok: true, ...data });
}

function fail(res, err) {
  if (err instanceof HttpError) {
    sendJson(res, err.status, { ok: false, error: err.code, message: err.message, ...err.extra });
    return;
  }
  // Erreurs simples jetées sous forme d'objet { status, code, message } (services de domaine)
  if (err && typeof err === "object" && err.status && err.message) {
    sendJson(res, err.status, { ok: false, error: err.code || "error", message: err.message, ...(err.extra && typeof err.extra === "object" ? err.extra : {}) });
    return;
  }
  // Ne jamais fuiter de détails internes
  if (process.env.GAX_DEBUG) {
    console.error("GAX 500 ->", err && err.stack ? err.stack : String(err));
  }
  sendJson(res, 500, { ok: false, error: "internal", message: "Erreur interne du serveur." });
}

/** Cookie de session sécurisé (flag Secure uniquement si la requête arrive via HTTPS/TLS). */
function sessionCookie(res, token, maxAgeSec) {
  const secure = String(reqProtocol(res)) === "https" ? "; Secure" : "";
  const attr = "gax_session=" + token + "; Path=/; HttpOnly; SameSite=Lax" + secure + "; Max-Age=" + (maxAgeSec || 7 * 86400);
  res.setHeader("Set-Cookie", attr);
}
function reqProtocol(res) {
  // Proxy inverse TLS : X-Forwarded-Proto s'il est présent, sinon http (dev local).
  const rh = res && res.req ? res.req.headers : {};
  return String(rh["x-forwarded-proto"] || "http").split(",")[0].trim().toLowerCase();
}

/** Auth middleware factory. `user` est injecté dans ctx. Lève une HttpError 401 si non connecté. */
function requireAuth(ctx) {
  if (!ctx.user) {
    throw new HttpError(401, "unauthorized", "Connexion requise.");
  }
  return ctx.user;
}

function sessionFromRequest(req) {
  const h = req.headers["cookie"] || "";
  for (const part of h.split(";")) {
    const kv = part.trim();
    if (kv.startsWith("gax_session=")) return kv.slice("gax_session=".length);
  }
  // Permet aussi un header explicite pour les clients API (virtuel)
  const ah = req.headers["x-gax-session"];
  if (ah) return String(ah);
  return null;
}

module.exports = { createRouter, HttpError, readBody, sendJson, ok, fail, requireAuth, sessionFromRequest, sessionCookie, cleanString, now };
