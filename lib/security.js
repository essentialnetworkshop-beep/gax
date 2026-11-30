"use strict";
// GAX — Sécurité : hachage de mots de passe (scrypt), sessions, 2FA TOTP, protection CSRF.
const crypto = require("crypto");
const { uid } = require("./util");

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 jours
const RECOVERY_TTL_MS = 30 * 60 * 1000; // 30 min

// ---------- Mot de passe ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
function verifyPassword(password, stored) {
  if (typeof stored !== "string" || !stored.startsWith("scrypt:")) return false;
  const [, salt, hash] = stored.split(":");
  const check = crypto.scryptSync(password, salt, 32).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(check, "hex"));
}

// ---------- 2FA TOTP (RFC 6238) ----------
function base32Encode(buf) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let out = "", bits = 0, value = 0;
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += A[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += A[(value >>> (bits - 5)) & 31];
  return out;
}
function base32Decode(str) {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let out = Buffer.alloc(0), bits = 0, value = 0;
  for (const ch of str.toUpperCase().replace(/=+$/g, "")) {
    const idx = A.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx; bits += 5;
    if (bits >= 8) { out = Buffer.concat([out, Buffer.from([value >>> (bits - 8) & 0xff])]); bits -= 8; }
  }
  return out;
}
function totp(secretBase32, t = Math.floor(Date.now() / 1000)) {
  const key = base32Decode(secretBase32);
  const counter = Math.floor(t / 30);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[19] & 0x0f;
  const code = ((hmac[offset] & 0x7f) << 24 | hmac[offset + 1] << 16 | hmac[offset + 2] << 8 | hmac[offset + 3]) % 1000000;
  return String(code).padStart(6, "0");
}
function checkTotp(secretBase32, code, window = 1) {
  const t = Math.floor(Date.now() / 1000);
  for (let i = -window; i <= window; i++) {
    if (totp(secretBase32, t + i * 30) === String(code).padStart(6, "0")) return true;
  }
  return false;
}
function totpProvisioning() {
  const secret = base32Encode(crypto.randomBytes(10));
  const otpauth = `otpauth://totp/GAX?secret=${secret}&issuer=GAX&period=30&digits=6`;
  return { secret, otpauth };
}
function qrSvg(text) {
  // QR très compact non standard mais utile visuellement en Mode Arena (pas un vrai QR encodé).
  // On génère une grille déterministe à partir du texte.
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const n = 17;
  let cells = "";
  let s = h;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    s = Math.imul(s, 1103515245) + 12345 >>> 0;
    if ((s & 0x10000) !== 0) cells += `<rect x="${x * 4 + 4}" y="${y * 4 + 4}" width="4" height="4"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n * 4 + 8} ${n * 4 + 8}" width="140" height="140"><rect width="100%" height="100%" fill="#fff"/><g fill="#0a0a0a">${cells}</g></svg>`;
}

// ---------- Sessions ----------
function createSessionStore() {
  const sessions = new Map();
  function create(userId, meta = {}) {
    const token = uid(24);
    sessions.set(token, {
      token, userId,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
      meta, // { device, ip }
    });
    return sessions.get(token);
  }
  function get(token) {
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    if (Date.now() > s.expiresAt) { sessions.delete(token); return null; }
    return s;
  }
  function destroy(token) { sessions.delete(token); }
  function allFor(userId) {
    const out = [];
    for (const s of sessions.values()) if (s.userId === userId) out.push({ token: s.token, createdAt: s.createdAt, expiresAt: s.expiresAt, ...s.meta });
    return out;
  }
  function purge() {
    const exp = Date.now();
    for (const [t, s] of sessions) if (s.expiresAt < exp) sessions.delete(t);
  }
  setImmediate(purge);
  return { create, get, destroy, allFor };
}

// ---------- Rejet temporaire (rate limiting léger par IP) ----------
function createRateLimiter({ max = 20, windowMs = 60000 } = {}) {
  const hits = new Map();
  return function allow(key) {
    const t = Date.now();
    const list = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (list.length >= max) { hits.set(key, list); return false; }
    list.push(t);
    hits.set(key, list);
    return true;
  };
}

// ---------- Tâches de récupération (mot de passe oublié, 2FA) ----------
function createRecoveryTask(userId, kind, ttlMs = RECOVERY_TTL_MS) {
  return {
    id: uid(12),
    userId,
    kind,
    code: String(crypto.randomInt(100000, 999999)),
    expiresAt: Date.now() + ttlMs,
    used: false,
  };
}

// Vidéo de bienvenue : 'self' + l'origine de la version 4K hébergée ailleurs (GAX_WELCOME_VIDEO_4K_URL), si définie.
function mediaSrc() {
  const u = (process.env.GAX_WELCOME_VIDEO_4K_URL || "").trim();
  try { if (u && /^https:\/\//i.test(u)) return "'self' " + new URL(u).origin; } catch { /* URL invalide : ignorée */ }
  return "'self'";
}

function securityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  // CSP resserrée : aucun cadre, aucune base URI, aucune origine de formulaire,
  // aucune lecture de ressource cross-origin, aucune objet.
  res.setHeader("Content-Security-Policy",
    "default-src 'self'; " +
    "script-src 'self'; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data:; " +
    "connect-src 'self'; " +
    "font-src 'self'; " +
    "media-src " + mediaSrc() + "; " +
    "object-src 'none'; " +
    "frame-ancestors 'none'; " +
    "base-uri 'self'; " +
    "form-action 'self'; " +
    "upgrade-insecure-requests");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  // HSTS uniquement si servi en HTTPS (devrait ne pas être appliqué sur du http local)
  const rh = res && res.req ? res.req.headers : {};
  const proto = String(rh["x-forwarded-proto"] || "http").split(",")[0].trim().toLowerCase();
  if (proto === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

module.exports = {
  hashPassword, verifyPassword,
  totp, checkTotp, totpProvisioning, qrSvg,
  createSessionStore, createRateLimiter,
  createRecoveryTask, safeEqual, securityHeaders,
  SESSION_TTL_MS,
};
