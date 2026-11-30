"use strict";
// GAX — Vérification serveur des publications sociales (Mega Airdrop Genesis).
//
// Une publication n'est validée que si elle est réellement en ligne sur le réseau
// de la tâche ET qu'elle mentionne GAX. Étapes :
//   1. URL : https, domaine exact du réseau (sous-domaines compris), lien vers UNE
//      publication (pas un profil ni une page d'accueil) ;
//   2. lecture publique côté serveur (timeout) :
//        X/Twitter → oEmbed public publish.twitter.com
//        YouTube   → oEmbed public youtube.com (+ page pour la description)
//        TikTok    → oEmbed public tiktok.com
//        Reddit    → oEmbed public reddit.com
//        Telegram  → widget public t.me/<canal>/<id>?embed=1
//        Instagram / Facebook → page publique + métadonnées Open Graph
//        Discord   → messages derrière connexion : jamais lisibles
//   3. contenu : mention « GAX » (mot, #hashtag ou lien GAX) ;
//   4. auteur : comparé au pseudo déclaré quand le réseau le fournit.
// Si le réseau ne laisse pas lire la publication (mur de connexion, limitation),
// le résultat est « pending » : jamais validé automatiquement, revérifié plus tard.

const TIMEOUT_MS = 8000;
const MAX_BYTES = 600_000;
const UA = "Mozilla/5.0 (compatible; GAXVerifier/1.0; +https://gax-poss.onrender.com)";

const RULES = {
  x: {
    domains: ["x.com", "twitter.com", "mobile.twitter.com"],
    // /<pseudo>/status/<id>  (ou /i/web/status/<id>)
    match: (u) => { const m = u.pathname.match(/^\/(?:([A-Za-z0-9_]{1,15})|i\/web)\/status(?:es)?\/(\d{5,25})(?:\/|$)/); return m ? { id: m[2], author: m[1] || null } : null; },
  },
  youtube: {
    domains: ["youtube.com", "youtu.be", "m.youtube.com"],
    match: (u) => {
      if (u.hostname.endsWith("youtu.be")) { const m = u.pathname.match(/^\/([\w-]{11})(?:\/|$)/); return m ? { id: m[1] } : null; }
      if (u.pathname === "/watch" && /^[\w-]{11}$/.test(u.searchParams.get("v") || "")) return { id: u.searchParams.get("v") };
      const m = u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})(?:\/|$)/); return m ? { id: m[1] } : null;
    },
  },
  tiktok: {
    domains: ["tiktok.com"],
    match: (u) => { const m = u.pathname.match(/^\/@([\w.-]{2,30})\/(?:video|photo)\/(\d{8,25})(?:\/|$)/); return m ? { id: m[2], author: m[1] } : null; },
  },
  instagram: {
    domains: ["instagram.com"],
    match: (u) => { const m = u.pathname.match(/^\/(?:[\w.]{1,30}\/)?(p|reel|reels|tv)\/([\w-]{5,40})(?:\/|$)/); return m ? { id: m[2] } : null; },
  },
  facebook: {
    domains: ["facebook.com", "fb.watch", "m.facebook.com"],
    match: (u) => {
      const p = u.pathname, q = u.searchParams;
      if (u.hostname.endsWith("fb.watch")) { const m = p.match(/^\/([\w-]{5,})\/?$/); return m ? { id: "w" + m[1] } : null; }
      if ((p === "/permalink.php" || p === "/story.php") && q.get("story_fbid")) return { id: q.get("story_fbid") };
      if (p === "/watch" || p === "/watch/") return q.get("v") ? { id: "v" + q.get("v") } : null;
      if (p === "/photo.php" || p === "/photo" || p === "/photo/") return q.get("fbid") ? { id: "ph" + q.get("fbid") } : null;
      let m = p.match(/^\/share\/(?:p|v|r)\/([\w-]{5,})\/?$/); if (m) return { id: "s" + m[1] };
      m = p.match(/^\/(?:reel|reels)\/(\d{5,})\/?$/); if (m) return { id: "r" + m[1] };
      m = p.match(/^\/([\w.-]{2,80})\/(?:posts|videos|photos)\/(?:[\w.-]+\/)?([\w-]{5,})\/?$/); if (m) return { id: m[2], author: m[1] };
      m = p.match(/^\/groups\/([\w.-]+)\/(?:posts|permalink)\/(\d{5,})\/?$/); if (m) return { id: "g" + m[2] };
      return null;
    },
  },
  reddit: {
    domains: ["reddit.com", "old.reddit.com", "redd.it"],
    match: (u) => {
      if (u.hostname.endsWith("redd.it")) { const m = u.pathname.match(/^\/(\w{4,12})\/?$/); return m ? { id: m[1] } : null; }
      const m = u.pathname.match(/^\/(?:r|u|user)\/[\w-]{2,40}\/comments\/(\w{4,12})(?:\/|$)/); return m ? { id: m[1] } : null;
    },
  },
  telegram: {
    domains: ["t.me", "telegram.me"],
    match: (u) => { const m = u.pathname.match(/^\/(?:s\/)?([A-Za-z][\w]{3,31})\/(\d{1,12})\/?$/); return m ? { id: m[1].toLowerCase() + "/" + m[2], author: m[1], channel: m[1], msg: m[2] } : null; },
  },
  discord: {
    domains: ["discord.com", "discordapp.com"],
    match: (u) => { const m = u.pathname.match(/^\/channels\/(\d{5,25}|@me)\/(\d{5,25})\/(\d{5,25})\/?$/); return m ? { id: m[3] } : null; },
  },
};

const NAMES = { x: "X (Twitter)", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", reddit: "Reddit", telegram: "Telegram", discord: "Discord" };
const VERIFIABLE = { x: "auto", youtube: "auto", tiktok: "auto", reddit: "auto", telegram: "auto", instagram: "best_effort", facebook: "best_effort", discord: "manual" };

function hostMatches(host, domains) {
  host = String(host || "").toLowerCase().replace(/^www\./, "");
  return domains.some((d) => host === d || host.endsWith("." + d));
}

function normHandle(s) { return String(s || "").trim().toLowerCase().replace(/^@/, "").replace(/^https?:\/\/[^/]+\//, "").replace(/\/+$/, ""); }

/** Le texte mentionne-t-il GAX (mot, #hashtag GAX…, ou lien GAX) ? */
function mentionsGax(text, links = []) {
  const t = String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/(^|[^a-z0-9_])[#@$]?gax/.test(t)) return true;
  return links.some((l) => t.includes(String(l).toLowerCase()));
}

function stripHtml(html) {
  return String(html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, " ").trim();
}

function metaContent(html, prop) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop.replace(/[:.]/g, "\\$&")}["'][^>]*>`, "i");
  const tag = (String(html).match(re) || [])[0];
  if (!tag) return null;
  const c = tag.match(/content=["']([^"']*)["']/i);
  return c ? stripHtml(c[1]) : null;
}

/** Analyse l'URL sans réseau : domaine + forme d'un lien de publication. */
function parsePostUrl(network, raw) {
  const rule = RULES[network];
  if (!rule) return { error: "bad_network", message: "Réseau social inconnu." };
  const s = String(raw || "").trim();
  if (!s) return { error: "url_required", message: "Colle le lien de ta publication " + NAMES[network] + " : sans lien, impossible de vérifier qu'elle est en ligne." };
  let u;
  try { u = new URL(s); } catch { return { error: "bad_url", message: "Ce lien n'est pas une adresse web valide." }; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "bad_url", message: "Le lien doit commencer par https://." };
  if (u.username || u.password || (u.port && u.port !== "443" && u.port !== "80")) return { error: "bad_url", message: "Lien refusé." };
  if (!hostMatches(u.hostname, rule.domains)) {
    const other = Object.keys(RULES).find((k) => hostMatches(u.hostname, RULES[k].domains));
    return { error: "url_mismatch", message: other
      ? "Ce lien vient de " + NAMES[other] + ", pas de " + NAMES[network] + " : publie sur " + NAMES[network] + " puis colle le lien de cette publication."
      : "Ce lien ne vient pas de " + NAMES[network] + " (" + rule.domains[0] + ")." };
  }
  u.protocol = "https:";
  const m = rule.match(u);
  if (!m) return { error: "not_a_post", message: "Ce lien ne pointe pas vers une publication " + NAMES[network] + " (profil, page d'accueil ou recherche refusés). Ouvre ta publication et copie son lien." };
  return { url: u, key: network + ":" + String(m.id).toLowerCase(), ...m };
}

async function getText(fetchImpl, url, accept) {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": UA, Accept: accept || "text/html,application/json;q=0.9,*/*;q=0.5", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8" },
    redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  let text = "";
  try { text = (await res.text()).slice(0, MAX_BYTES); } catch { text = ""; }
  return { status: res.status, ok: res.ok, finalUrl: res.url || url, text };
}
const json = (t) => { try { return JSON.parse(t); } catch { return null; } };

/**
 * Vérifie une publication.
 * @returns {Promise<{status:"verified"|"pending"|"rejected", code, message, author?, text?, key?, url?}>}
 */
async function verifyPost({ network, url, handle, links = [], fetchImpl = globalThis.fetch, now = Date.now() }) {
  const p = parsePostUrl(network, url);
  if (p.error) return { status: "rejected", code: p.error, message: p.message };
  const name = NAMES[network];
  const base = { key: p.key, url: p.url.toString() };
  const pending = (code, message) => ({ ...base, status: "pending", code, message });
  const rejected = (code, message) => ({ ...base, status: "rejected", code, message });
  const want = normHandle(handle);

  // X : l'identifiant de tweet encode sa date (snowflake) → refuse les vieilles publications.
  if (network === "x") {
    try {
      const ts = Number((BigInt(p.id) >> 22n) + 1288834974657n);
      if (ts > now + 5 * 60_000) return rejected("not_found", "Publication X introuvable.");
      if (now - ts > 7 * 86400_000) return rejected("too_old", "Cette publication X date de plus de 7 jours : publie le post du jour puis colle son lien.");
    } catch { /* identifiant non numérique : ignoré */ }
  }
  if (network === "discord") return pending("unverifiable", "Discord n'autorise pas la lecture des messages sans connexion : ta publication reste « en attente de vérification » et ne rapporte aucun point automatiquement.");
  if (want && p.author && normHandle(p.author) !== want && network !== "facebook") {
    return rejected("author_mismatch", "Cette publication appartient à @" + p.author + ", pas à ton compte " + name + " déclaré (@" + want + ").");
  }

  let r, author = null, text = "";
  try {
    if (network === "x") {
      r = await getText(fetchImpl, "https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=" + encodeURIComponent(p.url.toString()), "application/json");
      if (r.status === 404 || r.status === 403) return rejected("not_found", "Publication X introuvable : elle est supprimée, privée ou le lien est faux.");
      const d = r.ok ? json(r.text) : null;
      if (!d) return pending("network_unavailable", "X ne répond pas pour le moment : nouvelle vérification automatique dans quelques minutes.");
      author = (String(d.author_url || "").match(/(?:twitter|x)\.com\/([A-Za-z0-9_]{1,15})/i) || [])[1] || null;
      text = stripHtml(d.html);
    } else if (network === "youtube") {
      r = await getText(fetchImpl, "https://www.youtube.com/oembed?format=json&url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + p.id), "application/json");
      if (r.status === 404 || r.status === 400) return rejected("not_found", "Vidéo YouTube introuvable : supprimée ou lien faux.");
      if (r.status === 401 || r.status === 403) return rejected("private", "Cette vidéo YouTube est privée : passe-la en « Publique » ou « Non répertoriée ».");
      const d = r.ok ? json(r.text) : null;
      if (!d) return pending("network_unavailable", "YouTube ne répond pas pour le moment : nouvelle vérification automatique bientôt.");
      author = (String(d.author_url || "").match(/youtube\.com\/@([\w.-]+)/i) || [])[1] || d.author_name || null;
      text = String(d.title || "");
      if (!mentionsGax(text, links)) {
        try {
          const pg = await getText(fetchImpl, "https://www.youtube.com/watch?v=" + p.id);
          text += " " + (metaContent(pg.text, "og:description") || metaContent(pg.text, "description") || "");
        } catch { /* la description est un complément */ }
      }
    } else if (network === "tiktok") {
      r = await getText(fetchImpl, "https://www.tiktok.com/oembed?url=" + encodeURIComponent(p.url.toString()), "application/json");
      const d = json(r.text);
      if (r.status === 404 || r.status === 400 || (d && (d.code === 400 || d.status_msg) && !d.title && !d.author_unique_id)) return rejected("not_found", "Vidéo TikTok introuvable : supprimée, privée ou lien faux.");
      if (!r.ok || !d) return pending("network_unavailable", "TikTok ne répond pas pour le moment : nouvelle vérification automatique bientôt.");
      author = d.author_unique_id || (String(d.author_url || "").match(/@([\w.-]+)/) || [])[1] || null;
      text = String(d.title || "") + " " + stripHtml(d.html || "");
    } else if (network === "reddit") {
      r = await getText(fetchImpl, "https://www.reddit.com/oembed?url=" + encodeURIComponent(p.url.toString()), "application/json");
      if (r.status === 404) return rejected("not_found", "Publication Reddit introuvable : supprimée ou lien faux.");
      const d = r.ok ? json(r.text) : null;
      if (!d) return pending("network_unavailable", "Reddit ne répond pas pour le moment : nouvelle vérification automatique bientôt.");
      author = d.author_name || null;
      text = String(d.title || "") + " " + stripHtml(d.html || "");
    } else if (network === "telegram") {
      r = await getText(fetchImpl, "https://t.me/" + p.channel + "/" + p.msg + "?embed=1&mode=tme");
      if (r.status === 404) return rejected("not_found", "Message Telegram introuvable.");
      if (!r.ok) return pending("network_unavailable", "Telegram ne répond pas pour le moment : nouvelle vérification automatique bientôt.");
      if (/tgme_widget_message_error|Post not found|Message not found/i.test(r.text) || !/tgme_widget_message_text/i.test(r.text)) {
        return rejected("not_found", "Message Telegram introuvable ou privé : seuls les canaux et groupes publics sont vérifiables.");
      }
      const body = (r.text.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || "";
      text = stripHtml(body);
      author = p.channel;
    } else {
      // Instagram / Facebook : page publique + Open Graph. Mur de connexion => en attente.
      r = await getText(fetchImpl, p.url.toString());
      if (r.status === 404 || r.status === 410) return rejected("not_found", "Publication " + name + " introuvable : supprimée ou lien faux.");
      let fu; try { fu = new URL(r.finalUrl); } catch { fu = p.url; }
      if (!hostMatches(fu.hostname, RULES[network].domains)) return pending("login_wall", name + " ne laisse pas lire cette publication sans connexion : elle reste « en attente de vérification ».");
      const login = /\/(accounts\/)?login|checkpoint|\/challenge/i.test(fu.pathname);
      const og = [metaContent(r.text, "og:title"), metaContent(r.text, "og:description"), metaContent(r.text, "description")].filter(Boolean).join(" ");
      if (!r.ok || login || !og) return pending("login_wall", name + " ne laisse pas lire cette publication sans connexion : elle reste « en attente de vérification » et sera revérifiée automatiquement.");
      if (/page isn.t available|contenu n.est pas disponible|content isn.t available|Page introuvable/i.test(og)) return rejected("not_found", "Publication " + name + " introuvable ou privée.");
      text = og;
      // Instagram : « … - pseudo le 30 novembre 2026 : "texte" » ; og:url contient parfois le pseudo
      author = (og.match(/(?:-|–)\s*([\w.]{1,30})\s+(?:on|le)\s/i) || [])[1] || null;
    }
  } catch (e) {
    return pending("network_unavailable", name + " est momentanément injoignable : nouvelle vérification automatique dans quelques minutes.");
  }

  if (want && author && normHandle(author) !== want) {
    return rejected("author_mismatch", "Cette publication a été publiée par @" + author + ", pas par ton compte " + name + " déclaré (@" + want + ").");
  }
  if (!mentionsGax(text, links)) {
    return rejected("no_mention", "La publication est bien en ligne, mais elle ne mentionne pas GAX : ajoute « GAX » ou #GAX (le post du jour les contient déjà), puis réessaie.");
  }
  return { ...base, status: "verified", code: "ok", message: "Publication " + name + " vérifiée en ligne.", author: author || p.author || null, text: text.slice(0, 280) };
}

module.exports = { verifyPost, parsePostUrl, mentionsGax, hostMatches, stripHtml, metaContent, RULES, NAMES, VERIFIABLE };
