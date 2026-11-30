"use strict";
// GAX — Preuves de trésorerie par capture d'écran + conversion en GAX.
//
// Usage : pour les plateformes SANS API publique (Rockstar, Wizard101), l'utilisateur
// fournit une CAPTURE D'ÉCRAN de sa trésorerie en jeu comme preuve concrète, plus la
// valeur estimée en USD. GAX :
//   • vérifie le fichier (taille, type par SIGNATURES BINAIRES — extension non trustée),
//   • le hache (SHA-256) : l'intégrité est RE-VÉRIFIABLE à chaque lecture (détection de
//     toute modification a posteriori),
//   • applique des plafonds (nombre de preuves/jour, valeur max par preuve),
//   • convertit en GAX (token interne, virtuel) au cours courant : GAX = valeur USD / prix GAX,
//     avec traçabilité complète (table proof + transaction wallet + event + notification).
//
// Rappels de sécurité :
//   - jamais de mot de passe de jeu, jamais de scraping ;
//   - noms de fichiers générés côté serveur (aucune entrée utilisateur dans le chemin) ;
//   - possession : chaque preuve est strictement rattachée à son utilisateur ;
//   - la conversion est une accréditation virtuelles (GAX interne), marquée demo:true :
//     en production elle passerait par une revue humaine avant tout crédit réel.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { uid, now, cleanString } = require("./util");

const ALLOWED_TYPES = [
  { ext: "png", mime: "image/png", check: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: "jpg", mime: "image/jpeg", check: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", mime: "image/gif", check: (b) => b.length > 4 && b.toString("ascii", 0, 4) === "GIF8" },
  { ext: "webp", mime: "image/webp", check: (b) => b.length > 11 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP" },
];
const PLATFORMS = ["rockstar", "wizard", "steam", "epic", "other"];

class ProofError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; this.message = message; }
}

class ProofService {
  constructor(db, wallet, uploadsDir, rewards = null) {
    this.db = db;
    this.wallet = wallet;
    this.rewards = rewards;
    this.dir = path.join(uploadsDir, "proofs");
    fs.mkdirSync(this.dir, { recursive: true });
    const mb = Number(process.env.GAX_PROOF_MAX_MB);
    this.maxBytes = Math.max(64 * 1024, (Number.isFinite(mb) && mb > 0 ? mb : 4) * 1024 * 1024);
    const dm = Number(process.env.GAX_PROOF_DAILY_MAX);
    this.dailyMax = Math.max(1, Number.isFinite(dm) && dm > 0 ? Math.floor(dm) : 10);
    const um = Number(process.env.GAX_PROOF_MAX_USD);
    this.maxUsdPerProof = Math.max(1, Number.isFinite(um) && um > 0 ? um : 1000);
  }

  _sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }

  _today() { return now().slice(0, 10); }

  _todayCount(userId) {
    const t = this.db.read("proofs");
    const day = this._today();
    return Object.values(t).filter((p) => p.userId === userId && p.createdAt.startsWith(day)).length;
  }

  /** Crée une preuve : image (base64) + déclaration de trésorerie + valeur USD. */
  createProof(userId, b = {}) {
    const platform = cleanString(b.platform, 20);
    if (!PLATFORMS.includes(platform)) throw new ProofError(400, "bad_platform", "Plateforme inconnue (" + PLATFORMS.join(", ") + ").");
    const currency = cleanString(b.currency, 20) || "USD";
    const amount = Number(b.amount);
    const usdValue = Number(b.usdValue);
    if (!(amount > 0) || !Number.isFinite(amount)) throw new ProofError(400, "bad_amount", "Montant en jeu requis (> 0).");
    if (!(usdValue > 0) || !Number.isFinite(usdValue)) throw new ProofError(400, "bad_usd", "Valeur USD estimée requise (> 0).");
    if (usdValue > this.maxUsdPerProof) throw new ProofError(400, "usd_cap", "Plafond par preuve : " + this.maxUsdPerProof + " USD (ajustez le montant déclaré).");

    // image : base64 (optionnel data-URI), validation par signature binaire
    const raw = String(b.image || "").replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "").trim();
    if (!raw) throw new ProofError(400, "image_required", "Capture d'écran requise (PNG, JPEG, GIF ou WebP).");
    const buf = Buffer.from(raw, "base64");
    if (!buf.length) throw new ProofError(400, "bad_image", "Image illisible.");
    if (buf.length > this.maxBytes) throw new ProofError(400, "file_too_large", "Image trop volumineuse (max " + Math.round(this.maxBytes / 1048576) + " Mo).");
    const type = ALLOWED_TYPES.find((t) => t.check(buf));
    if (!type) throw new ProofError(400, "bad_image", "Type d'image non autorisé (PNG, JPEG, GIF ou WebP attendus, vérifié par signature).");

    // plafond journalier
    if (this._todayCount(userId) >= this.dailyMax) throw new ProofError(429, "daily_cap", "Nombre maximum de preuves/jour atteint (" + this.dailyMax + ").");

    const id = "pf_" + uid(10);
    const fileName = userId + "_" + id + "." + type.ext; // aucun champ utilisateur dans le chemin
    const sha = this._sha256(buf);
    fs.writeFileSync(path.join(this.dir, fileName), buf);

    const rec = this.db.insert("proofs", {
      id, userId, platform, currency, amount: +amount.toFixed(4), usdValue: +usdValue.toFixed(2),
      notes: cleanString(b.notes, 300) || null,
      ext: type.ext, mime: type.mime, size: buf.length,
      file: fileName, sha256: sha,
      status: "pending", integrity: "ok",
      demo: true,
    });
    this.db.insert("events", { userId, type: "proof.submitted", detail: "Preuve " + platform + " déposée (" + rec.id + ", " + usdValue + " USD)." });
    this.db.insert("notifications", { userId, type: "proof", title: "Preuve déposée", body: platform + " : " + usdValue + " USD déclarés — en attente de conversion.", demo: true, read: false });
    return rec;
  }

  /** Re-lecture avec VÉRIFICATION D'INTÉGRITÉ (re-hachage du fichier au repos). */
  listProofs(userId) {
    const t = this.db.read("proofs");
    const rows = Object.values(t).filter((p) => p.userId === userId).sort((a, b) => (a.createdAt > b.createdAt ? -1 : 1));
    return rows.map((p) => ({ ...p, integrityStatus: this.verifyIntegrity(p) }));
  }

  verifyIntegrity(p) {
    try {
      const buf = fs.readFileSync(path.join(this.dir, p.file));
      return this._sha256(buf) === p.sha256 ? "ok" : "tampered";
    } catch {
      return "missing";
    }
  }

  _owned(userId, id) {
    const p = this.db.get("proofs", id);
    if (!p || p.userId !== userId) throw new ProofError(404, "not_found", "Preuve introuvable.");
    return p;
  }

  cancel(userId, id) {
    const p = this._owned(userId, id);
    if (p.status !== "pending") throw new ProofError(409, "not_pending", "Preuve déjà convertie ou annulée.");
    this.db.patch("proofs", id, { status: "canceled", canceledAt: now() });
    this.db.insert("events", { userId, type: "proof.canceled", detail: "Preuve " + id + " annulée avant conversion." });
    return this.db.get("proofs", id);
  }

  /** Conversion en GAX (virtuel) : crédit wallet au cours courant, preuve marquée converted. */
  convert(userId, id) {
    const p = this._owned(userId, id);
    if (p.status !== "pending") throw new ProofError(409, "not_pending", "Preuve déjà convertie ou annulée.");
    const wallets = this.wallet.walletsOf(userId);
    if (!wallets.length) throw new ProofError(400, "no_wallet", "Créez d'abord un wallet pour recevoir le GAX.");
    const gaxPrice = this.wallet.priceUsdOf("GAX") || 0.42;
    const gaxAmount = +(p.usdValue / gaxPrice).toFixed(4);
    const w = wallets[0];
    const tx = this.wallet.recordTransaction(userId, w.id, {
      type: "proof_conversion", symbol: "GAX", amount: gaxAmount, usd: p.usdValue, direction: "in",
      status: "confirmed", note: "Conversion de la preuve " + p.id + " (" + p.platform + ", " + p.usdValue + " USD) au cours " + gaxPrice + " $/GAX (virtuel).",
    });
    const proof = this.db.patch("proofs", p.id, {
      status: "converted",
      convertedAt: now(),
      conversion: { gaxAmount, gaxPrice, at: now(), tx: tx.record.id },
    });
    if (this.rewards) this.rewards.grant(userId, { xp: 60, gems: 30, reason: "Conversion de preuve" });
    this.db.insert("events", { userId, type: "proof.converted", detail: "Preuve " + p.id + " convertie : +" + gaxAmount + " GAX (" + p.usdValue + " USD)." });
    this.db.insert("notifications", { userId, type: "proof", title: "Preuve convertie en GAX", body: "+" + gaxAmount + " GAX crédités (virtuel) — " + p.usdValue + " USD prouvés.", demo: true, read: false });
    return { proof, tx: tx.record, demo: true, note: "Accréditation en mode virtuel : le GAX est un token interne ; en production, la conversion passe par une revue humaine." };
  }

  /** Lecture du fichier (route /proofs/:id/img) — possession obligatoire. */
  readImage(userId, id) {
    const p = this._owned(userId, id);
    const abs = path.join(this.dir, p.file);
    if (!fs.existsSync(abs)) throw new ProofError(410, "file_missing", "Fichier de preuve introuvable (intégrité : " + this.verifyIntegrity(p) + ").");
    return { buf: fs.readFileSync(abs), mime: p.mime, ext: p.ext };
  }

  summary(userId) {
    const rows = this.listProofs(userId);
    const converted = rows.filter((r) => r.status === "converted");
    return {
      total: rows.length,
      pending: rows.filter((r) => r.status === "pending").length,
      convertedUsd: +converted.reduce((s, r) => s + r.usdValue, 0).toFixed(2),
      convertedGax: +converted.reduce((s, r) => s + (r.conversion?.gaxAmount || 0), 0).toFixed(4),
      dailyMax: this.dailyMax,
      maxUsdPerProof: this.maxUsdPerProof,
      proofs: rows,
      demo: true,
    };
  }
}

module.exports = { ProofService, ALLOWED_TYPES, PLATFORMS };
