"use strict";
// GAX — API Authentification et comptes.
const { HttpError, ok, readBody, requireAuth, cleanString, sessionCookie } = require("./router");
const {
  hashPassword, verifyPassword, totpProvisioning, checkTotp,
  createRecoveryTask, qrSvg, safeEqual,
} = require("../lib/security");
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

    // Tâche de vérification d'email (code simulé, jamais envoyé par email réel en mode virtuel).
    const task = createRecoveryTask(user.id, "email_verification");
    ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
    ctx.db.patch("users", user.id, { emailVerificationTaskId: task.id });
    ctx.db.insert("events", { userId: user.id, type: "account.created", detail: "Compte créé." });

    // Session immédiate (virtuel)
    const session = ctx.sessions.create(user.id, { device: "web", ip: ctx.ip });
    sessionCookie(ctx.res, session.token);
    ok(ctx.res, { user: sanitize(user), emailVerification: { taskId: task.id, code: task.code, note: "MODE VIRTUEL : code de vérification (jamais envoyé par un vrai e-mail)." } }, 201);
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

  // ---------- Mot de passe oublié (mode virtuel : code simulé) ----------
  reg.post("/auth/reset", async (ctx) => {
    const b = await readBody(ctx.req);
    const email = cleanString(b.email, 160);
    if (!email) throw new HttpError(400, "email_required", "Email requis.");
    const user = Object.values(ctx.db.read("users")).find((u) => u.email.toLowerCase() === email.toLowerCase());
    // Production : aucun e-mail n'est encore envoyé, donc le code n'est JAMAIS renvoyé dans la réponse
    // (sinon n'importe qui pourrait réinitialiser le compte d'autrui). Réponse identique que le compte existe ou non.
    const screenCode = process.env.NODE_ENV !== "production";
    const generic = { sent: true, emailDelivery: false, note: "Si un compte existe pour cette adresse, une demande a été enregistrée. La réinitialisation par e-mail sera activée prochainement : contactez le support via la page Contact." };
    if (!user) { ok(ctx.res, screenCode ? { sent: true, note: "Si un compte existe, un code a été généré." } : generic); return; }
    const task = createRecoveryTask(user.id, "password_reset");
    ctx.db.update("recovery_tasks", (t) => { t[task.id] = task; return task; });
    ctx.db.insert("events", { userId: user.id, type: "auth.reset_requested", detail: "Demande de réinitialisation." });
    if (!screenCode) { ok(ctx.res, generic); return; }
    ok(ctx.res, { sent: true, taskId: task.id, code: task.code, note: "Développement local : code affiché à l'écran (aucun e-mail envoyé)." });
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
    ok(ctx.res, { authenticated: !!u, user: u ? { id: u.id, username: u.username, email: u.email, totpEnabled: !!u.totpEnabled, emailVerified: !!u.emailVerified } : null });
  });

  // ---------- Mode virtuel : code de vérification email (jamais envoyé par e-mail réel) ----------
  reg.get("/auth/email-code", (ctx) => {
    const user = requireAuth(ctx);
    const t = user.emailVerificationTaskId ? ctx.db.get("recovery_tasks", user.emailVerificationTaskId) : null;
    ok(ctx.res, {
      code: t && !t.used ? t.code : null,
      demo: true,
      note: "MODE VIRTUEL : le code est retourné à l'écran ; aucun e-mail réel n'est envoyé.",
    });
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
    const { passwordHash, ...rest } = u;
    return rest;
  }
}

module.exports = { register };
