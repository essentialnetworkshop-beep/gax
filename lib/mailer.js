"use strict";
// GAX — E-mails transactionnels (vérification d'adresse, réinitialisation du mot de passe).
// Fournisseur : Resend (https://resend.com), activé uniquement si GAX_RESEND_API_KEY et GAX_MAIL_FROM
// sont définis. Sans configuration, aucun e-mail n'est envoyé et l'interface masque ces parcours.
const API_URL = "https://api.resend.com/emails";

function config() {
  const key = (process.env.GAX_RESEND_API_KEY || "").trim();
  const from = (process.env.GAX_MAIL_FROM || "").trim();
  return { key, from, enabled: !!(key && from) };
}

function enabled() { return config().enabled; }

function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

function layout(title, intro, code, outro) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#070814;font-family:Arial,Helvetica,sans-serif;color:#e8eaff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070814;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;background:#11132a;border-radius:18px;border:1px solid #2a2d55;padding:28px">
<tr><td style="font-size:22px;font-weight:bold;color:#fff">GAX <span style="color:#22d3ff">·</span> ${esc(title)}</td></tr>
<tr><td style="padding:14px 0;font-size:15px;line-height:1.6;color:#c7cbef">${esc(intro)}</td></tr>
<tr><td align="center" style="padding:10px 0 18px"><div style="display:inline-block;font-size:32px;letter-spacing:8px;font-weight:bold;color:#fff;background:linear-gradient(90deg,#22d3ff,#8b5cf6,#ff4fd8);padding:14px 22px;border-radius:14px">${esc(code)}</div></td></tr>
<tr><td style="font-size:13px;line-height:1.6;color:#8d92c2">${esc(outro)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Envoie un e-mail. Retourne { sent: boolean, id?, error? } ; ne lève jamais. */
async function send({ to, subject, html, text }) {
  const c = config();
  if (!c.enabled) return { sent: false, error: "mail_disabled" };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 10_000);
    const res = await fetch(API_URL, {
      method: "POST", signal: ctrl.signal,
      headers: { Authorization: "Bearer " + c.key, "Content-Type": "application/json" },
      body: JSON.stringify({ from: c.from, to: [to], subject, html, text }),
    });
    clearTimeout(t);
    if (!res.ok) return { sent: false, error: "http_" + res.status };
    const j = await res.json().catch(() => ({}));
    return { sent: true, id: j.id || null };
  } catch (e) {
    return { sent: false, error: e.name === "AbortError" ? "timeout" : "network" };
  }
}

function sendVerification(to, username, code) {
  const intro = `Bienvenue sur GAX, ${username} ! Voici votre code pour confirmer votre adresse e-mail. Il est valable 30 minutes.`;
  const outro = "Si vous n'êtes pas à l'origine de cette inscription, ignorez simplement ce message.";
  return send({ to, subject: "Votre code de vérification GAX : " + code, html: layout("Vérification de l'e-mail", intro, code, outro), text: `${intro}\n\nCode : ${code}\n\n${outro}` });
}

function sendPasswordReset(to, username, code) {
  const intro = `Bonjour ${username}, voici votre code pour choisir un nouveau mot de passe GAX. Il est valable 30 minutes.`;
  const outro = "Si vous n'avez rien demandé, ignorez ce message : votre mot de passe actuel reste inchangé.";
  return send({ to, subject: "Réinitialisation de votre mot de passe GAX", html: layout("Nouveau mot de passe", intro, code, outro), text: `${intro}\n\nCode : ${code}\n\n${outro}` });
}

module.exports = { enabled, send, sendVerification, sendPasswordReset };
