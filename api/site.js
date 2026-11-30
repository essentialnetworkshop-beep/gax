"use strict";
// GAX — API publique du site : métadonnées (édition, mentions légales) et formulaire de contact.
const { ok, readBody, cleanString, HttpError } = require("./router");
const pkg = require("../package.json");
const { createRateLimiter } = require("../lib/security");
const contactLimiter = createRateLimiter({ max: 5, windowMs: 10 * 60_000 });

function legal() {
  const env = process.env;
  return {
    publisher: env.GAX_LEGAL_NAME || null,
    address: env.GAX_LEGAL_ADDRESS || null,
    registration: env.GAX_LEGAL_SIREN || null,
    director: env.GAX_LEGAL_DIRECTOR || null,
    email: env.GAX_CONTACT_EMAIL || null,
    host: env.GAX_HOST_NAME || "Render Services, Inc. — San Francisco (Californie, États-Unis) — https://render.com",
  };
}

function register(reg, services) {
  const { db } = services;

  reg.get("/site/meta", (ctx) => {
    ok(ctx.res, {
      name: "GAX — Gaming Asset Exchange",
      version: pkg.version,
      edition: "officielle",
      legal: legal(),
      payments: { stripe: false, status: "coming_soon" },
      realData: ["Cours, graphiques et carnets crypto (Binance, CoinGecko)", "Connexion Steam (API officielle) et Epic Games (OAuth2)"],
      virtual: ["Solde du wallet GAX et transactions", "Token GAX", "Achats de la marketplace", "DeFi (staking, prêts)", "Airdrops, gemmes, objets du coffre"],
    });
  });

  reg.post("/site/contact", async (ctx) => {
    if (!contactLimiter("contact:" + ctx.ip)) throw new HttpError(429, "rate_limited", "Trop de messages. Réessayez plus tard.");
    const b = await readBody(ctx.req, 20_000);
    const name = cleanString(b.name, 80);
    const email = cleanString(b.email, 160);
    const subject = cleanString(b.subject, 120) || "Contact";
    const message = typeof b.message === "string" ? b.message.trim().slice(0, 4000) : "";
    if (!name) throw new HttpError(400, "invalid_name", "Indiquez votre nom.");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, "invalid_email", "Adresse e-mail invalide.");
    if (message.length < 10) throw new HttpError(400, "invalid_message", "Votre message doit contenir au moins 10 caractères.");
    if (b.website) throw new HttpError(400, "invalid", "Requête invalide."); // pot de miel anti-robots
    const rec = db.insert("contact_messages", { name, email, subject, message, userId: ctx.user ? ctx.user.id : null, status: "new" });
    ok(ctx.res, { received: true, id: rec.id, message: "Merci ! Votre message a bien été enregistré par l'équipe GAX." }, 201);
  });
}

module.exports = { register, legal };
