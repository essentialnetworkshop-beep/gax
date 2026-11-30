"use strict";
// GAX — API Authentification et comptes.
const { HttpError, ok, readBody, requireAuth, cleanString, sessionCookie } = require("./router");
const {
  hashPassword, verifyPassword, totpProvisioning, checkTotp,
  createRecoveryTask, qrSvg, safeEqual, createRateLimiter,
} = require("../lib/security");
const crypto = require("crypto");
const mailer = require("../lib/mailer");
const { uid, now } = require("../lib/util");

function register(reg) {
  // ---------- Inscription ----------
  reg.post("/auth/signup", async (ctx) => {
    const b = await readBody(ctx.req);
    const email = cleanString(b.email, 160);
    const username = cleanString(b.username, 30);
    const password = typeof b.password === "string" ? b.password : null;
    const country = cleanString(b.country, 30);

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, "invalid_email", "Adresse email invalide.");
    }
    if (!username || username.length < 2) throw new HttpError(400, "invalid_username", "Pseudonyme invalide (min 2 caractères).");
    if (!password || password.length < 8) throw new HttpError(400, "weak_password", "Mot de passe trop court (min 8 caractères).");

    const existing = Object.values(ctx.db.read("users")).find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (existing) throw new HttpError(409, "email_taken", "Cette adresse email est déjà enregistrée.");

    const user = ctx.db.insert("users", {
      email,
      username,
      passwordHash: hashPassword(password),
      emailVerified: false,
      emailVerificationTaskId: null,
      totpSecret: null,
      totpEnabled: false,
      avatar: null,
      country: country || null,
      preferences: { locale: "fr", theme: "dark", notifications: { security: true, rewards: true, market: false } },
      devices: [],
      status: "active",
      createdAccountAt: now(),
    });

    // Tâche de vérification d'e-mail : code envoyé par e-mail (Resend) si le service est configuré.
    const task = createRecoveryTask(user.id, "email_verification");
    ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
    ctx.db.patch("users", user.id, { emailVerificationTaskId: task.id });
    ctx.db.insert("events", { userId: user.id, type: "account.created", detail: "Compte créé." });

    // Session immédiate
    const session = ctx.sessions.create(user.id, { device: "web", ip: ctx.ip });
    sessionCookie(ctx.res, session.token);
    const delivery = mailer.enabled() ? "email" : "none";
    if (delivery === "email") mailer.sendVerification(email, username, task.code).catch(() => {});
    const emailVerification = { taskId: task.id, delivery };
    if (process.env.NODE_ENV !== "production" && delivery === "none") emailVerification.code = task.code; // développement local uniquement
    ok(ctx.res, { user: sanitize(ctx.db.get("users", user.id)), emailVerification }, 201);
  });

  // ---------- Connexion (1er facteur) ----------
  reg.post("/auth/login", async (ctx) => {
    const b = await readBody(ctx.req);
    const identifier = cleanString(b.identifier || b.email, 160);
    const password = typeof b.password === "string" ? b.password : null;
    if (!identifier || !password) throw new HttpError(400, "missing_credentials", "Identifiants manquants.");

    const users = Object.values(ctx.db.read("users"));
    const user = users.find((u) => u.email.toLowerCase() === identifier.toLowerCase() || u.username.toLowerCase() === identifier.toLowerCase());
    if (!user || !verifyPassword(password, user.passwordHash)) {
      ctx.db.insert("events", { userId: user ? user.id : null, type: "auth.failed", detail: "Échec de connexion (identifiants)." });
      throw new HttpError(401, "invalid_credentials", "Identifiants incorrects.");
    }
    if (user.status !== "active") throw new HttpError(403, "account_blocked", "Compte désactivé.");

    // 2FA ?
    if (user.totpEnabled) {
      ctx.db.insert("events", { userId: user.id, type: "auth.2fa_required", detail: "2FA demandée." });
      ok(ctx.res, { twoFactorRequired: true, userId: user.id, challengeId: ctx.db.insert("events", { userId: user.id, type: "auth.challenge", detail: "Défi 2FA." }).id });
      return;
    }
    return finalizeLogin(ctx, user);
  });

  // ---------- 2FA (TOTP) ----------
  reg.post("/auth/2fa/verify", async (ctx) => {
    const b = await readBody(ctx.req);
    const userId = cleanString(b.userId, 40);
    const code = String(b.code || "").replace(/\D/g, "");
    if (!userId || code.length !== 6) throw new HttpError(400, "invalid_2fa", "Code 2FA invalide.");
    const user = ctx.db.get("users", userId);
    if (!user || !user.totpEnabled) throw new HttpError(400, "no_2fa", "2FA non activée pour ce compte.");
    if (!checkTotp(user.totpSecret, code)) {
      ctx.db.insert("events", { userId, type: "auth.2fa_failed", detail: "Code 2FA refusé." });
      throw new HttpError(401, "invalid_2fa", "Code 2FA incorrect.");
    }
    return finalizeLogin(ctx, user);
  });

  // ---------- Activation 2FA (provisionnement) ----------
  reg.post("/auth/2fa/enable", async (ctx) => {
    const user = requireAuth(ctx);
    const provisioning = totpProvisioning();
    // Stockage temporaire du secret en attente de confirmation
    ctx.db.update("pending_2fa", (t) => { t[user.id] = provisioning; return t[user.id]; });
    ok(ctx.res, { provisioning: { secret: provisioning.secret, otpauth: provisioning.otpauth, qr: qrSvg(provisioning.otpauth) } });
  });

  reg.post("/auth/2fa/confirm", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const pending = ctx.db.get("pending_2fa", user.id);
    const code = String(b.code || "").replace(/\D/g, "");
    if (!pending || code.length !== 6) throw new HttpError(400, "pending_missing", "Aucune activation 2FA en attente.");
    if (!checkTotp(pending.secret, code)) throw new HttpError(401, "invalid_code", "Code de confirmation incorrect.");
    ctx.db.patch("users", user.id, { totpSecret: pending.secret, totpEnabled: true });
    ctx.db.remove("pending_2fa", user.id);
    ctx.db.insert("events", { userId: user.id, type: "auth.2fa_enabled", detail: "2FA activée." });
    ok(ctx.res, { enabled: true });
  });

  reg.post("/auth/2fa/disable", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const password = typeof b.password === "string" ? b.password : null;
    if (!password || !verifyPassword(password, user.passwordHash)) throw new HttpError(401, "password_required", "Mot de passe requis pour désactiver la 2FA.");
    ctx.db.patch("users", user.id, { totpEnabled: false, totpSecret: null });
    ok(ctx.res, { disabled: true });
  });

  // ---------- Mot de passe oublié ----------
  // Avec e-mails (Resend) : code envoyé par e-mail. Sans : renvoi vers le support (production)
  // ou code affiché (développement local). Réponse identique que le compte existe ou non.
  const resetLimiter = createRateLimiter({ max: 5, windowMs: 15 * 60_000 });
  reg.post("/auth/reset", async (ctx) => {
    const b = await readBody(ctx.req);
    const email = cleanString(b.email, 160);
    if (!email) throw new HttpError(400, "email_required", "Email requis.");
    if (!resetLimiter("reset:" + ctx.ip)) throw new HttpError(429, "rate_limited", "Trop de demandes. Réessayez dans quelques minutes.");
    const user = Object.values(ctx.db.read("users")).find((u) => u.email.toLowerCase() === email.toLowerCase());
    const mail = mailer.enabled();
    const devScreen = process.env.NODE_ENV !== "production" && !mail;
    if (mail) {
      const fakeId = "rt_" + crypto.randomBytes(8).toString("hex");
      if (!user) { ok(ctx.res, { sent: true, emailDelivery: true, taskId: fakeId, note: "Si un compte existe pour cette adresse, un code vient d'y être envoyé." }); return; }
      const task = createRecoveryTask(user.id, "password_reset");
      ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
      ctx.db.insert("events", { userId: user.id, type: "auth.reset_requested", detail: "Demande de réinitialisation (e-mail)." });
      mailer.sendPasswordReset(user.email, user.username, task.code).catch(() => {});
      ok(ctx.res, { sent: true, emailDelivery: true, taskId: task.id, note: "Si un compte existe pour cette adresse, un code vient d'y être envoyé." });
      return;
    }
    const generic = { sent: true, emailDelivery: false, note: "Demande enregistrée. Pour sécuriser votre compte, notre support vérifie votre identité puis vous aide à choisir un nouveau mot de passe." };
    if (!user) { ok(ctx.res, devScreen ? { sent: true, note: "Si un compte existe, un code a été généré." } : generic); return; }
    const task = createRecoveryTask(user.id, "password_reset");
    ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
    ctx.db.insert("events", { userId: user.id, type: "auth.reset_requested", detail: "Demande de réinitialisation." });
    if (!devScreen) { ok(ctx.res, generic); return; }
    ok(ctx.res, { sent: true, taskId: task.id, code: task.code, note: "Développement local : code affiché à l'écran (aucun e-mail configuré)." });
  });

  reg.post("/auth/reset/apply", async (ctx) => {
    const b = await readBody(ctx.req);
    const taskId = cleanString(b.taskId, 40);
    const code = String(b.code || "").replace(/\D/g, "");
    const newPassword = typeof b.newPassword === "string" ? b.newPassword : null;
    if (!taskId || code.length !== 6 || !newPassword || newPassword.length < 8) {
      throw new HttpError(400, "invalid_reset", "Paramètres de réinitialisation invalides.");
    }
    const task = ctx.db.get("recovery_tasks", taskId);
    if (!task || task.kind !== "password_reset" || task.used) throw new HttpError(400, "task_invalid", "Code invalide ou déjà utilisé.");
    if (Date.now() > task.expiresAt) throw new HttpError(410, "task_expired", "Code expiré.");
    if (!safeEqual(task.code, code)) throw new HttpError(401, "code_mismatch", "Code incorrect.");
    ctx.db.patch("recovery_tasks", taskId, { used: true });
    ctx.db.patch("users", task.userId, { passwordHash: hashPassword(newPassword) });
    ctx.db.insert("events", { userId: task.userId, type: "auth.password_reset", detail: "Mot de passe réinitialisé." });
    ok(ctx.res, { done: true });
  });

  // ---------- Session courante (public : 200 même sans connexion, évite une erreur 401 au chargement) ----------
  reg.get("/auth/session", (ctx) => {
    const u = ctx.user;
    ok(ctx.res, { authenticated: !!u, user: u ? { id: u.id, username: u.username, email: u.email, totpEnabled: !!u.totpEnabled, emailVerified: !!u.emailVerified, emailVerificationTaskId: u.emailVerificationTaskId || null, welcomeVideoSeenAt: u.welcomeVideoSeenAt || null } : null });
  });

  // ---------- Vérification d'e-mail : état et renvoi du code ----------
  // Le code n'est JAMAIS renvoyé en production : il part uniquement par e-mail.
  reg.get("/auth/email-code", (ctx) => {
    const user = requireAuth(ctx);
    const t = user.emailVerificationTaskId ? ctx.db.get("recovery_tasks", user.emailVerificationTaskId) : null;
    const delivery = mailer.enabled() ? "email" : "none";
    const out = { verified: !!user.emailVerified, delivery, code: null };
    if (process.env.NODE_ENV !== "production" && delivery === "none" && t && !t.used) out.code = t.code;
    ok(ctx.res, out);
  });
  const verifyMailLimiter = createRateLimiter({ max: 3, windowMs: 10 * 60_000 });
  reg.post("/auth/email-code/send", (ctx) => {
    const user = requireAuth(ctx);
    if (user.emailVerified) { ok(ctx.res, { sent: false, verified: true }); return; }
    if (!mailer.enabled()) throw new HttpError(503, "mail_disabled", "L'envoi d'e-mails n'est pas configuré sur ce serveur.");
    if (!verifyMailLimiter("verify:" + user.id)) throw new HttpError(429, "rate_limited", "Patientez quelques minutes avant de redemander un code.");
    const task = createRecoveryTask(user.id, "email_verification");
    ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
    ctx.db.patch("users", user.id, { emailVerificationTaskId: task.id });
    mailer.sendVerification(user.email, user.username, task.code).catch(() => {});
    ok(ctx.res, { sent: true, taskId: task.id });
  });

  // ---------- Vidéo de bienvenue : vue une seule fois (drapeau côté compte) ----------
  reg.post("/auth/welcome-seen", async (ctx) => {
    const user = requireAuth(ctx);
    let b = {};
    try { b = (await readBody(ctx.req)) || {}; } catch { b = {}; }
    const pct = Math.max(0, Math.min(100, Math.round(Number(b.pct) || 0)));
    const completed = b.completed === true || pct >= 90;
    const at = user.welcomeVideoSeenAt || new Date().toISOString();
    ctx.db.patch("users", user.id, { welcomeVideoSeenAt: at });
    // Mesure d'audience interne : vidéo regardée jusqu'au bout ou passée (pourcentage vu).
    ctx.db.insert("events", { userId: user.id, type: "onboarding.welcome", detail: completed ? "Vidéo de bienvenue regardée jusqu'au bout." : `Vidéo de bienvenue passée à ${pct} %.`, meta: { pct: completed ? Math.max(pct, 100) : pct } });
    ok(ctx.res, { welcomeVideoSeenAt: at });
  });

  // ---------- Déconnexion / appareils ----------
  reg.post("/auth/logout", (ctx) => {
    ctx.sessions.destroy(ctx.sessionToken);
    ctx.res.setHeader("Set-Cookie", "gax_session=; Path=/; HttpOnly; SameSite=Lax" + (String(ctx.req.headers["x-forwarded-proto"]) === "https" ? "; Secure" : "") + "; Max-Age=0");
    ok(ctx.res, { loggedOut: true });
  });

  reg.get("/auth/devices", (ctx) => {
    const user = requireAuth(ctx);
    const sessions = ctx.sessions.allFor(user.id);
    ok(ctx.res, { devices: sessions });
  });

  reg.post("/auth/devices/revoke", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const token = cleanString(b.token, 64);
    if (token === ctx.sessionToken) throw new HttpError(400, "cannot_revoke_current", "Impossible de révoquer la session active depuis elle-même (utilisez logout).");
    ctx.sessions.destroy(token);
    ok(ctx.res, { revoked: true });
  });

  function finalizeLogin(ctx, user) {
    const session = ctx.sessions.create(user.id, { device: ctx.req.headers["user-agent"] ? "browser" : "api", ip: ctx.ip });
    sessionCookie(ctx.res, session.token);
    ctx.db.insert("events", { userId: user.id, type: "auth.login", detail: user.totpEnabled ? "Connexion (avec 2FA)." : "Connexion." });
    ok(ctx.res, { user: sanitize(user), session: { token: session.token, expiresAt: session.expiresAt } });
  }

  function sanitize(u) {
    const { passwordHash, totpSecret, pendingTotpSecret, ...rest } = u;
    return rest;
  }
}

module.exports = { register };
