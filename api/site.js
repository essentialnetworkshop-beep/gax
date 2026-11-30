"use strict";
// GAX — API publique du site : métadonnées (édition, mentions légales) et formulaire de contact.
const { ok, readBody, cleanString, HttpError } = require("./router");
const pkg = require("../package.json");
const { createRateLimiter } = require("../lib/security");
const mailer = require("../lib/mailer");
const fs = require("fs");
const path = require("path");
// Version 4K servie localement si le fichier est présent (hors dépôt git : trop lourd).
let _has4k = null;
function has4k() { if (_has4k === null) _has4k = fs.existsSync(path.join(__dirname, "..", "public", "media", "gax-bienvenue-4k.mp4")); return _has4k; }
const contactLimiter = createRateLimiter({ max: 5, windowMs: 10 * 60_000 });

// Valeurs par défaut vérifiées le 30/11/2026 (sources publiques) ; chaque champ reste surchargeable
// par variable d'environnement. Aucune valeur n'est inventée : un champ non vérifié reste à null
// et s'affiche « à compléter » côté interface.
const LEGAL_DEFAULTS = {
  publisher: "Essential Network",            // nom commercial utilisé par l'éditeur (essential-network.fr)
  form: null,                                 // forme juridique : aucune immatriculation trouvée au répertoire SIRENE
  capital: null,
  address: null,                              // adresse du siège / domicile professionnel : non publiée
  registration: null,                         // SIREN / RCS : aucune entité « ESSENTIAL NETWORK » au répertoire SIRENE
  vat: null,
  director: "Florian Blanchard",             // directeur de la publication
  email: "essential.network.shop@gmail.com", // adresse publique d'Essential Network
  phone: null,
  website: "https://essential-network.fr",
};
const HOST = {
  name: "Render Services, Inc.",
  address: "525 Brannan Street, Suite 300, San Francisco, CA 94107, États-Unis",
  phone: "+1 415-319-8186",
  email: "legal@render.com",
  website: "https://render.com",
  region: "Francfort (Allemagne, Union européenne)",
};
const DB_HOST = {
  name: "Supabase Pte. Ltd.",
  address: "65 Chulia Street #38-02/03, OCBC Centre, Singapour 049513",
  website: "https://supabase.com",
};

function legal() {
  const env = process.env;
  const pick = (k, d) => (typeof env[k] === "string" && env[k].trim() ? env[k].trim() : d);
  return {
    publisher: pick("GAX_LEGAL_NAME", LEGAL_DEFAULTS.publisher),
    form: pick("GAX_LEGAL_FORM", LEGAL_DEFAULTS.form),
    capital: pick("GAX_LEGAL_CAPITAL", LEGAL_DEFAULTS.capital),
    address: pick("GAX_LEGAL_ADDRESS", LEGAL_DEFAULTS.address),
    registration: pick("GAX_LEGAL_SIREN", LEGAL_DEFAULTS.registration),
    vat: pick("GAX_LEGAL_VAT", LEGAL_DEFAULTS.vat),
    director: pick("GAX_LEGAL_DIRECTOR", LEGAL_DEFAULTS.director),
    email: pick("GAX_CONTACT_EMAIL", LEGAL_DEFAULTS.email),
    phone: pick("GAX_LEGAL_PHONE", LEGAL_DEFAULTS.phone),
    website: pick("GAX_LEGAL_WEBSITE", LEGAL_DEFAULTS.website),
    host: {
      ...HOST,
      name: pick("GAX_HOST_NAME", HOST.name),
      region: pick("GAX_HOST_REGION", HOST.region),
    },
    database: env.GAX_SUPABASE_URL ? DB_HOST : null,
    updated: "2026-11-30",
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
      payments: { stripe: false, status: "none", note: "Aucun paiement : GAX Arena est gratuit, sa monnaie de jeu n'a pas de valeur monétaire." },
      features: {
        email: mailer.enabled(),
        steamServerKey: !!(process.env.GAX_STEAM_API_KEY || "").trim(),
        epicOAuth: !!(process.env.GAX_EPIC_CLIENT_ID && process.env.GAX_EPIC_CLIENT_SECRET && process.env.GAX_PUBLIC_URL),
        welcomeVideo: { src: "/media/gax-bienvenue-1080p.mp4", poster: "/media/gax-bienvenue-poster.jpg", src4k: (process.env.GAX_WELCOME_VIDEO_4K_URL || "").trim() || (has4k() ? "/media/gax-bienvenue-4k.mp4" : null) },
      },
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

module.exports = { register, legal, LEGAL_DEFAULTS, HOST };
