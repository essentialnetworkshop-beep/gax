"use strict";
// GAX — Tests unitaires de la vérification des publications sociales (fetch simulé, aucun accès réseau).
const { verifyPost, parsePostUrl, mentionsGax } = require("../lib/social-verify");

let passes = 0, failures = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log("  ✅ " + name); }
  else { failures++; console.log("  ❌ " + name + (extra !== undefined ? " — " + JSON.stringify(extra) : "")); }
}
const resp = (status, body, url) => ({ status, ok: status >= 200 && status < 300, url: url || "", text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
/** fetch simulé : table d'URL (préfixe) -> réponse */
function mockFetch(routes) {
  const calls = [];
  const f = async (url) => {
    calls.push(String(url));
    for (const [prefix, r] of routes) if (String(url).startsWith(prefix)) return typeof r === "function" ? r(url) : r;
    throw new Error("réseau coupé (test) : " + url);
  };
  f.calls = calls;
  return f;
}
// Identifiant de tweet récent (snowflake) pour passer le contrôle d'ancienneté
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const recentId = String((BigInt(NOW - 3600_000) - 1288834974657n) << 22n);
const oldId = String((BigInt(NOW - 30 * 86400_000) - 1288834974657n) << 22n);
const xUrl = "https://x.com/neonplayer/status/" + recentId;
const xOembed = (author, text) => resp(200, { author_name: author, author_url: "https://twitter.com/" + author, html: `<blockquote class="twitter-tweet"><p lang="fr">${text}</p>&mdash; ${author} (@${author})</blockquote>` });

(async () => {
  console.log("\nGAX — vérification des publications sociales");

  // ---------- Analyse d'URL ----------
  check("URL absente -> url_required", parsePostUrl("x", "").error === "url_required");
  check("profil X refusé (pas une publication)", parsePostUrl("x", "https://x.com/neonplayer").error === "not_a_post");
  check("page d'accueil Instagram refusée", parsePostUrl("instagram", "https://www.instagram.com/").error === "not_a_post");
  check("chaîne YouTube refusée", parsePostUrl("youtube", "https://www.youtube.com/@gaxofficial").error === "not_a_post");
  check("lien X soumis pour Facebook -> url_mismatch", parsePostUrl("facebook", xUrl).error === "url_mismatch");
  check("faux domaine x.com.evil.io refusé", parsePostUrl("x", "https://x.com.evil.io/a/status/123456").error === "url_mismatch");
  check("javascript: refusé", !!parsePostUrl("x", "javascript:alert(1)").error);
  check("YouTube Shorts accepté", parsePostUrl("youtube", "https://youtube.com/shorts/dQw4w9WgXcQ").key === "youtube:dqw4w9wgxcq");
  check("youtu.be et watch?v= ont la même clé", parsePostUrl("youtube", "https://youtu.be/dQw4w9WgXcQ").key === parsePostUrl("youtube", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3").key);
  check("x.com et twitter.com ont la même clé", parsePostUrl("x", xUrl).key === parsePostUrl("x", "https://twitter.com/neonplayer/status/" + recentId + "?s=20").key);
  check("TikTok vidéo acceptée", !!parsePostUrl("tiktok", "https://www.tiktok.com/@neon.player/video/7312345678901234567").key);
  check("Telegram message accepté", parsePostUrl("telegram", "https://t.me/gaxcommunity/42").key === "telegram:gaxcommunity/42");
  check("mention GAX : #GAXArena", mentionsGax("Je grimpe dans l'Arena #GAXArena"));
  check("pas de mention : « galaxy »", !mentionsGax("Galaxy quest, megax"));

  // ---------- X (oEmbed) ----------
  let f = mockFetch([["https://publish.twitter.com/oembed", xOembed("neonplayer", "Je viens de rejoindre GAX ! #GAX #GAXArena")]]);
  let r = await verifyPost({ network: "x", url: xUrl, fetchImpl: f, now: NOW });
  check("X : publication en ligne avec mention -> verified", r.status === "verified" && r.author === "neonplayer", r);
  check("X : passe par l'oEmbed public", f.calls[0].startsWith("https://publish.twitter.com/oembed?") && f.calls[0].includes(encodeURIComponent(xUrl)));

  f = mockFetch([["https://publish.twitter.com/oembed", resp(404, { error: "not found" })]]);
  r = await verifyPost({ network: "x", url: xUrl, fetchImpl: f, now: NOW });
  check("X : 404 -> rejected not_found", r.status === "rejected" && r.code === "not_found", r);

  f = mockFetch([["https://publish.twitter.com/oembed", xOembed("neonplayer", "Belle journée au soleil")]]);
  r = await verifyPost({ network: "x", url: xUrl, fetchImpl: f, now: NOW });
  check("X : sans mention GAX -> rejected no_mention", r.status === "rejected" && r.code === "no_mention", r);

  f = mockFetch([["https://publish.twitter.com/oembed", xOembed("autrejoueur", "GAX c'est top #GAX")]]);
  r = await verifyPost({ network: "x", url: "https://x.com/i/web/status/" + recentId, handle: "@neonplayer", fetchImpl: f, now: NOW });
  check("X : auteur ≠ pseudo déclaré -> rejected author_mismatch", r.status === "rejected" && r.code === "author_mismatch", r);

  r = await verifyPost({ network: "x", url: "https://x.com/neonplayer/status/" + oldId, fetchImpl: mockFetch([]), now: NOW });
  check("X : publication de plus de 7 jours -> rejected too_old", r.status === "rejected" && r.code === "too_old", r);

  f = mockFetch([["https://publish.twitter.com/oembed", () => { throw new Error("timeout"); }]]);
  r = await verifyPost({ network: "x", url: xUrl, fetchImpl: f, now: NOW });
  check("X : réseau injoignable -> pending (jamais validé)", r.status === "pending" && r.code === "network_unavailable", r);

  r = await verifyPost({ network: "x", url: "https://www.instagram.com/p/Cxyz12345/", fetchImpl: mockFetch([]), now: NOW });
  check("mauvais réseau (lien Instagram pour X) -> rejected url_mismatch", r.status === "rejected" && r.code === "url_mismatch", r);

  // ---------- YouTube ----------
  f = mockFetch([["https://www.youtube.com/oembed", resp(200, { title: "Mon premier coffre légendaire sur GAX", author_name: "Neon Player", author_url: "https://www.youtube.com/@neonplayer" })]]);
  r = await verifyPost({ network: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", handle: "neonplayer", fetchImpl: f, now: NOW });
  check("YouTube : titre avec GAX -> verified", r.status === "verified", r);
  f = mockFetch([
    ["https://www.youtube.com/oembed", resp(200, { title: "Vlog du jour", author_name: "Neon", author_url: "https://www.youtube.com/@neonplayer" })],
    ["https://www.youtube.com/watch", resp(200, '<meta property="og:description" content="Aujourd&#39;hui je teste GAX #GAXArena">')],
  ]);
  r = await verifyPost({ network: "youtube", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", fetchImpl: f, now: NOW });
  check("YouTube : mention dans la description -> verified", r.status === "verified", r);
  f = mockFetch([["https://www.youtube.com/oembed", resp(401, "Unauthorized")]]);
  r = await verifyPost({ network: "youtube", url: "https://youtu.be/dQw4w9WgXcQ", fetchImpl: f, now: NOW });
  check("YouTube : vidéo privée -> rejected private", r.status === "rejected" && r.code === "private", r);

  // ---------- TikTok ----------
  f = mockFetch([["https://www.tiktok.com/oembed", resp(200, { title: "Coffre ouvert sur GAX 🔥 #GAX", author_unique_id: "neon.player", author_name: "Neon" })]]);
  r = await verifyPost({ network: "tiktok", url: "https://www.tiktok.com/@neon.player/video/7312345678901234567", fetchImpl: f, now: NOW });
  check("TikTok : oEmbed avec mention -> verified", r.status === "verified" && r.author === "neon.player", r);
  f = mockFetch([["https://www.tiktok.com/oembed", resp(400, { code: 400, message: "Something went wrong" })]]);
  r = await verifyPost({ network: "tiktok", url: "https://www.tiktok.com/@neon.player/video/7312345678901234567", fetchImpl: f, now: NOW });
  check("TikTok : vidéo supprimée -> rejected not_found", r.status === "rejected" && r.code === "not_found", r);

  // ---------- Telegram ----------
  f = mockFetch([["https://t.me/gaxcommunity/42", resp(200, '<div class="tgme_widget_message_text js-message_text" dir="auto">Rejoignez-moi sur <b>GAX</b> !</div>')]]);
  r = await verifyPost({ network: "telegram", url: "https://t.me/gaxcommunity/42", fetchImpl: f, now: NOW });
  check("Telegram : message public avec mention -> verified", r.status === "verified", r);
  f = mockFetch([["https://t.me/gaxcommunity/43", resp(200, '<div class="tgme_widget_message_error">Post not found</div>')]]);
  r = await verifyPost({ network: "telegram", url: "https://t.me/gaxcommunity/43", fetchImpl: f, now: NOW });
  check("Telegram : message introuvable -> rejected not_found", r.status === "rejected" && r.code === "not_found", r);

  // ---------- Instagram / Facebook (Open Graph) ----------
  f = mockFetch([["https://www.instagram.com/p/Cxyz12345/", resp(200, '<meta property="og:description" content="12 likes - neon.player le 30 novembre 2026 : &quot;Coffre légendaire sur GAX #GAX&quot;">', "https://www.instagram.com/p/Cxyz12345/")]]);
  r = await verifyPost({ network: "instagram", url: "https://www.instagram.com/p/Cxyz12345/", fetchImpl: f, now: NOW });
  check("Instagram : page publique avec mention -> verified", r.status === "verified", r);
  f = mockFetch([["https://www.instagram.com/p/Cxyz12345/", resp(200, "<html>Connexion</html>", "https://www.instagram.com/accounts/login/?next=%2Fp%2FCxyz12345%2F")]]);
  r = await verifyPost({ network: "instagram", url: "https://www.instagram.com/p/Cxyz12345/", fetchImpl: f, now: NOW });
  check("Instagram : mur de connexion -> pending login_wall", r.status === "pending" && r.code === "login_wall", r);
  f = mockFetch([["https://www.facebook.com/neon/posts/pfbid0abc123", resp(404, "")]]);
  r = await verifyPost({ network: "facebook", url: "https://www.facebook.com/neon/posts/pfbid0abc123", fetchImpl: f, now: NOW });
  check("Facebook : 404 -> rejected not_found", r.status === "rejected" && r.code === "not_found", r);

  // ---------- Discord ----------
  r = await verifyPost({ network: "discord", url: "https://discord.com/channels/123456789/223456789/323456789", fetchImpl: mockFetch([]), now: NOW });
  check("Discord : illisible sans connexion -> pending (jamais validé)", r.status === "pending" && r.code === "unverifiable", r);

  console.log(`\nRésultat : ${passes} OK, ${failures} échecs.`);
  process.exit(failures ? 1 : 0);
})();
