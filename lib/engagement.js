"use strict";
// GAX — Service d'engagement social (Mega Airdrop Genesis, GAX Arena).
//
// Objectif : récompenser la participation quotidienne et fairplay à la vie
// de la communauté GAX (récompenses GAX Arena, sans valeur monétaire).
//
//   • 7 réseaux sociaux (X, Facebook, Instagram, YouTube, TikTok, Discord,
//     Reddit) avec liens de publication pré-remplis (intent / sharer) et
//     texte de publication du jour à copier ;
//   • chaque publication vérifiée rapporte des points (10 avec le lien de
//     la publication sur le bon domaine, 5 sans) + bonus de série ;
//   • fairplay vérifié côté serveur : le lien fourni doit correspondre au
//     domaine du réseau déclaré (pas de post sur un autre réseau accepté),
//     1 post par réseau par jour, plafond journalier global de 5 posts
//     (la qualité prime sur la quantité) ;
//   • paliers de récompenses (6 tiers) réclamables quand le seuil de points
//     totaux est atteint — une seule fois chacun ;
//   • classement hebdomadaire public de la communauté.
//
// Les points alimentent aussi le critère minPoints de la campagne Mega
// (voir lib/airdrop.js, seedMegaCampaign) : plus de points = part d'airdrop
// amplifiée au moment de la réclamation.

const { now, cleanString } = require("./util");

const BASE = process.env.GAX_SOCIAL_BASE || "https://gax.game";
const MAX_DAILY = 5;                 // plafond de publications vérifiées par jour
const PTS_WITH_URL = 10;             // points avec lien de publication vérifié
const PTS_WITHOUT_URL = 5;          // points pour simple attestation (sans lien)
const STREAK_BONUS = 2;             // points / jour de série (premier post du jour)
const STREAK_CAP = 7;               // plafond du bonus de série
const KEEP_DAYS = 30;               // rétention de l'historique journalier
const HASHTAGS = "#GAX #GAXArena #MegaAirdrop #Gaming";

const NETWORKS = [
  { id: "x", name: "X (Twitter)", glyph: "𝕏", color: "#37d3ff", domains: ["twitter.com", "x.com"],
    note: "Le post s'ouvre prêt à publier : il ne reste qu'à l'envoyer." },
  { id: "facebook", name: "Facebook", glyph: "f", color: "#4a8cff", domains: ["facebook.com"],
    note: "Le partage s'ouvre avec le texte prêt : publie-le, puis colle le lien de ta publication." },
  { id: "instagram", name: "Instagram", glyph: "IG", color: "#ff7ac3", domains: ["instagram.com"],
    note: "Copie le texte fourni, colle-le dans ton post sur Instagram." },
  { id: "youtube", name: "YouTube", glyph: "▶", color: "#ff5d6c", domains: ["youtube.com", "youtu.be"],
    note: "Fais une courte vidéo, puis colle le titre et la description fournis." },
  { id: "tiktok", name: "TikTok", glyph: "TT", color: "#3dffb0", domains: ["tiktok.com"],
    note: "Copie le texte et les hashtags, puis publie ta vidéo." },
  { id: "discord", name: "Discord", glyph: "DC", color: "#a78bfa", domains: ["discord.com", "discord.gg"],
    note: "Écris dans le salon de la communauté, puis colle le lien de ton message." },
  { id: "reddit", name: "Reddit", glyph: "R", color: "#ffb03a", domains: ["reddit.com"],
    note: "Le post est prêt à envoyer : titre et texte fournis, sur un subreddit gaming." },
];

// Paliers de récompenses (seuils sur points totaux, une seule réclamation chacun)
const TIERS = [
  { tier: 1, name: "Premier pas", threshold: 20, reward: { gax: 100, gems: 50 } },
  { tier: 2, name: "Ambassadeur", threshold: 100, reward: { gax: 400, gems: 200 } },
  { tier: 3, name: "Créateur", threshold: 250, reward: { gax: 1000, gems: 500 } },
  { tier: 4, name: "Évangeliste", threshold: 500, reward: { gax: 2500, gems: 1000 } },
  { tier: 5, name: "Légende", threshold: 1000, reward: { gax: 6000, gems: 2500 } },
  { tier: 6, name: "Gardien Genesis", threshold: 2500, reward: { gax: 15000, gems: 5000 } },
];

// Publications tournantes (1 par jour, même texte sur tous les réseaux)
const TEMPLATES = [
  "Je viens de rejoindre GAX, l'appli qui réunit mon univers gaming : coffres d'objets rares, saisons, classement et marché crypto en direct. Qui me rejoint dans l'Arena ?",
  "Ma série GAX continue aujourd'hui. Un post par jour, des points Genesis en plus, et toujours dans le fairplay. 🎮",
  "Coffre ouvert, objet légendaire obtenu sur GAX ! Le Mega Airdrop Genesis récompense les joueurs réguliers. Rejoins la communauté !",
  "Sur GAX, chaque jour compte : quêtes de saison, coffre quotidien et classement. Je grimpe, et toi ?",
  "La règle d'or de la communauté GAX : de vrais posts, de bons échanges, pas de robot. Ma série avance, d'un jour de plus !",
  "5 réseaux, 10 points par publication, une série qui grandit : le Mega Airdrop Genesis de GAX récompense la régularité, pas la chance.",
  "GAX réunit mes jeux Steam & Epic, mes objets de collection et le marché crypto en temps réel. Objectif du jour : garder ma série.",
  "Chaque publication compte pour le Mega Airdrop Genesis. Plus tu es régulier, plus tes récompenses GAX Arena sont belles.",
  "La communauté GAX grandit jour après jour. Aujourd'hui : 1 publication, 10 points, +1 jour de série.",
  "Saison GAX en cours : on maximise nos points Genesis avec le fairplay. Rendez-vous au sommet du classement !",
];

function dayKeyOf(d = new Date()) { return d.toISOString().slice(0, 10); }

class SocialEngagementService {
  constructor(db, rewards) {
    this.db = db;
    this.rewards = rewards;
  }

  _streakOf(daysMap, todayKey) {
    const tk = todayKey || dayKeyOf();
    const set = new Set(Object.keys(daysMap || {}));
    let s = 0;
    let d = new Date(tk + "T00:00:00Z");
    if (!set.has(dayKeyOf(d))) d = new Date(d.getTime() - 86400000);
    while (set.has(dayKeyOf(d))) { s++; d = new Date(d.getTime() - 86400000); }
    return s;
  }

  weekPointsOf(daysMap) {
    const set = new Set();
    for (let i = 0; i < 7; i++) set.add(dayKeyOf(new Date(Date.now() - i * 86400000)));
    let s = 0;
    for (const k of set) s += (daysMap && daysMap[k] ? daysMap[k].points : 0);
    return s;
  }

  _copyText(n, text, tpl) {
    switch (n.id) {
      case "youtube": return "GAX Mega Airdrop Genesis — jour " + tpl.dayNum + "\n" + text + "\n" + BASE;
      case "reddit": return "GAX Mega Airdrop Genesis : " + text;
      default: return text + " " + HASHTAGS;
    }
  }

  _shareUrl(n, text, tpl) {
    const enc = encodeURIComponent;
    switch (n.id) {
      case "x": return "https://twitter.com/intent/tweet?text=" + enc(text);
      case "facebook": return "https://www.facebook.com/sharer/sharer.php?u=" + enc(BASE) + "&quote=" + enc(text);
      case "reddit": return "https://www.reddit.com/submit?url=" + enc(BASE) + "&title=" + enc("GAX Mega Airdrop Genesis — jour " + tpl.dayNum) + "&text=" + enc(text);
      case "youtube": return "https://www.youtube.com/upload";
      case "tiktok": return "https://www.tiktok.com/upload";
      case "instagram": return "https://www.instagram.com/";
      case "discord": return "https://discord.com/channels/@me";
      default: return BASE;
    }
  }

  /** Vérification d'une publication déclarée (fairplay : domaine du réseau). */
  verify(userId, b = {}) {
    const n = NETWORKS.find((x) => x.id === b.network);
    if (!n) throw { status: 400, code: "bad_network", message: "Réseau social inconnu." };
    const u = this.db.get("users", userId);
    const eng = (u && u.engagement) || { days: {}, totalPoints: 0, totalPosts: 0, claimedTiers: {} };
    const today = dayKeyOf();
    const day = eng.days[today] || { networks: [], points: 0 };
    if (day.networks.includes(n.id)) throw { status: 409, code: "same_day", message: "Déjà publié sur " + n.name + " aujourd'hui (fairplay : 1 post par réseau par jour)." };
    if (day.networks.length >= MAX_DAILY) throw { status: 429, code: "day_cap", message: "Plafond de " + MAX_DAILY + " publications par jour atteint — la qualité prime sur la quantité." };

    let pts = PTS_WITHOUT_URL;
    const postUrl = cleanString(b.postUrl, 500);
    let withUrl = false;
    if (postUrl) {
      let okU = false;
      try {
        const u2 = new URL(postUrl);
        okU = (u2.protocol === "http:" || u2.protocol === "https:") && n.domains.some((d) => u2.hostname.toLowerCase().includes(d));
      } catch { okU = false; }
      if (!okU) throw { status: 400, code: "url_mismatch", message: "Le lien fourni ne correspond pas au domaine de " + n.name + " (fairplay : le post doit être publié sur ce réseau, ou renvoie sans lien)." };
      withUrl = true;
      pts = PTS_WITH_URL;
    }
    let bonus = 0;
    if (!day.networks.length) bonus = STREAK_BONUS * Math.min(Math.max(this._streakOf({ ...eng.days, [today]: day }, today), 1), STREAK_CAP);
    pts += bonus;

    day.networks.push(n.id);
    day.points += pts;
    day.lastAt = now();
    const keys = Object.keys(eng.days).sort();
    while (keys.length + 1 > KEEP_DAYS && keys[0] !== today) { delete eng.days[keys.shift()]; }
    eng.days[today] = day;
    eng.totalPoints = (eng.totalPoints || 0) + pts;
    eng.totalPosts = (eng.totalPosts || 0) + 1;
    this.db.patch("users", userId, { engagement: eng });
    this.db.insert("events", { userId, type: "engagement.post", detail: "Publication " + n.name + " vérifiée (+" + pts + " pts, série " + this._streakOf(eng.days, today) + ")." });
    return {
      network: n.id, points: pts, bonus, withUrl,
      totalPoints: eng.totalPoints, totalPosts: eng.totalPosts,
      streak: this._streakOf(eng.days, today),
      dayCount: day.networks.length, dayMax: MAX_DAILY,
    };
  }

  /** Réclamation d'un palier (seuil atteint + unique). */
  claimTier(userId, tierNum) {
    const t = TIERS.find((x) => x.tier === Number(tierNum));
    if (!t) throw { status: 400, code: "bad_tier", message: "Palier inconnu." };
    const u = this.db.get("users", userId) || {};
    const eng = u.engagement || { days: {}, totalPoints: 0, totalPosts: 0, claimedTiers: {} };
    if (eng.claimedTiers && eng.claimedTiers[t.tier]) throw { status: 409, code: "already", message: "Palier " + t.tier + " (" + t.name + ") déjà réclamé." };
    if ((eng.totalPoints || 0) < t.threshold) throw { status: 403, code: "not_reached", message: "Seuil non atteint : " + (eng.totalPoints || 0) + " / " + t.threshold + " points." };
    eng.claimedTiers = { ...(eng.claimedTiers || {}), [t.tier]: now() };
    this.db.patch("users", userId, { engagement: eng });
    const after = this.rewards.grant(userId, { gax: t.reward.gax, gems: t.reward.gems, xp: 25, reason: "Palier « " + t.name + " » d'engagement Genesis" });
    this.db.insert("events", { userId, type: "engagement.tier", detail: "Palier " + t.tier + " « " + t.name + " » réclamé (+" + t.reward.gax + " GAX, +" + t.reward.gems + " gemmes)." });
    return { tier: { ...t, claimedAt: eng.claimedTiers[t.tier] }, after };
  }

  /** Classement de la communauté (points des 7 derniers jours). */
  leaderboard() {
    const rows = [];
    for (const u of Object.values(this.db.read("users"))) {
      const eng = u.engagement || {};
      rows.push({
        username: u.username || "?",
        weekPoints: this.weekPointsOf(eng.days || {}),
        totalPoints: eng.totalPoints || 0,
        totalPosts: eng.totalPosts || 0,
        streak: this._streakOf(eng.days || {}),
      });
    }
    rows.sort((a, b) => (b.weekPoints - a.weekPoints) || (b.totalPoints - a.totalPoints));
    return rows.slice(0, 10);
  }

  /** Vue agrégée pour l'UI (réseaux + post du jour + stats + paliers + classement). */
  summary(userId) {
    const u = this.db.get("users", userId) || {};
    const eng = u.engagement || { days: {}, totalPoints: 0, totalPosts: 0, claimedTiers: {} };
    const today = dayKeyOf();
    const day = eng.days[today] || { networks: [], points: 0 };
    const tIdx = Math.floor(Date.now() / 86400000) % TEMPLATES.length;
    const tpl = { dayNum: tIdx + 1, text: TEMPLATES[tIdx] };
    const networks = NETWORKS.map((n) => ({
      id: n.id, name: n.name, glyph: n.glyph, color: n.color, note: n.note,
      shareUrl: this._shareUrl(n, tpl.text, tpl),
      copyText: this._copyText(n, tpl.text, tpl),
      verified: day.networks.includes(n.id),
    }));
    const totalPoints = eng.totalPoints || 0;
    return {
      virtual: true, base: BASE,
      template: { dayNum: tpl.dayNum, text: tpl.text, hashtags: HASHTAGS },
      networks,
      fairplay: {
        maxDaily: MAX_DAILY,
        ptsWithUrl: PTS_WITH_URL,
        ptsWithoutUrl: PTS_WITHOUT_URL,
        streakBonus: STREAK_BONUS,
        rules: [
          "1 publication par réseau et par jour — c'est la régularité qui compte, pas la quantité.",
          "Colle le lien de ta publication : +10 points. Sans lien : +5 points.",
          "Bonus de fidélité : le 1er post du jour te donne +2 points × jours de série (maximum 7 jours comptés).",
          "Maximum " + MAX_DAILY + " publications vérifiées par jour — pour éviter le spam.",
          "On reste bienveillant : pas de robot, pas de contenu agressif.",
        ],
      },
      my: {
        totalPoints,
        totalPosts: eng.totalPosts || 0,
        streak: this._streakOf(eng.days || {}),
        weekPoints: this.weekPointsOf(eng.days || {}),
        postsToday: day.networks.length,
        claimedTiers: eng.claimedTiers || {},
        tiers: TIERS.map((t) => ({
          tier: t.tier, name: t.name, threshold: t.threshold, reward: t.reward,
          claimed: !!eng.claimedTiers[t.tier],
          reachable: !eng.claimedTiers[t.tier] && totalPoints >= t.threshold,
          need: Math.max(0, t.threshold - totalPoints),
        })),
      },
      leaderboard: this.leaderboard(),
    };
  }
}

module.exports = { SocialEngagementService, NETWORKS, TIERS, MAX_DAILY, PTS_WITH_URL, PTS_WITHOUT_URL };
