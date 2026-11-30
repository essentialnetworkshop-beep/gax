"use strict";
// GAX — Service d'engagement social (Mega Airdrop Genesis, GAX Arena).
//
// Objectif : récompenser la participation quotidienne et fairplay à la vie
// de la communauté GAX (récompenses GAX Arena, sans valeur monétaire).
//
//   • 7 réseaux sociaux (X, Facebook, Instagram, YouTube, TikTok, Discord,
//     Reddit) avec liens de publication pré-remplis (intent / sharer) et
//     texte de publication du jour à copier ;
//   • chaque publication rapporte des points (10 + bonus de série) UNIQUEMENT
//     si le serveur la retrouve en ligne sur le bon réseau et qu'elle
//     mentionne GAX (voir lib/social-verify.js) ; lien obligatoire, unique,
//     auteur cohérent avec le compte déclaré ;
//   • réseau illisible sans connexion => « en attente de vérification »,
//     revérifiée automatiquement, jamais validée d'office ;
//   • 1 post par réseau par jour, plafond journalier global de 5 posts ;
//   • paliers de récompenses (6 tiers) réclamables quand le seuil de points
//     totaux est atteint — une seule fois chacun ;
//   • classement hebdomadaire public de la communauté.
//
// Les points alimentent aussi le critère minPoints de la campagne Mega
// (voir lib/airdrop.js, seedMegaCampaign) : plus de points = part d'airdrop
// amplifiée au moment de la réclamation.

const { now, cleanString } = require("./util");
const { verifyPost, parsePostUrl, VERIFIABLE } = require("./social-verify");

const BASE = process.env.GAX_SOCIAL_BASE || "https://gax.game";
const MAX_DAILY = 5;                 // plafond de publications vérifiées par jour
const PTS_WITH_URL = 10;             // points avec lien de publication vérifié
const PTS_WITHOUT_URL = 0;          // sans lien : aucune validation possible
const STREAK_BONUS = 2;             // points / jour de série (premier post du jour)
const STREAK_CAP = 7;               // plafond du bonus de série
const KEEP_DAYS = 30;               // rétention de l'historique journalier
const HASHTAGS = "#GAX #GAXArena #MegaAirdrop #Gaming";
const RECHECK_DELAYS_MS = [10, 20, 40, 60, 120, 240, 480].map((m) => m * 60_000); // revérifications
const PENDING_TTL_MS = 48 * 3600_000; // au-delà : « non vérifiable », aucun point

const NETWORKS = [
  { id: "x", name: "X (Twitter)", glyph: "𝕏", color: "#37d3ff",
    note: "Le post s'ouvre prêt à publier : envoie-le, puis colle le lien du post." },
  { id: "facebook", name: "Facebook", glyph: "f", color: "#4a8cff",
    note: "Publie en mode « Public », puis colle le lien de ta publication." },
  { id: "instagram", name: "Instagram", glyph: "IG", color: "#ff7ac3",
    note: "Copie le texte dans ton post (compte public), puis colle le lien du post." },
  { id: "youtube", name: "YouTube", glyph: "▶", color: "#ff5d6c",
    note: "Vidéo ou Short public avec « GAX » dans le titre ou la description." },
  { id: "tiktok", name: "TikTok", glyph: "TT", color: "#3dffb0",
    note: "Copie le texte et les hashtags dans ta vidéo publique, puis colle son lien." },
  { id: "telegram", name: "Telegram", glyph: "TG", color: "#5ec8ff",
    note: "Publie dans un canal ou groupe public, puis colle le lien du message (t.me/…)." },
  { id: "reddit", name: "Reddit", glyph: "R", color: "#ffb03a",
    note: "Le post est prêt : titre et texte fournis, sur un subreddit gaming." },
  { id: "discord", name: "Discord", glyph: "DC", color: "#a78bfa",
    note: "Discord exige une connexion pour lire un message : vérification manuelle uniquement." },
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
      case "telegram": return "https://t.me/share/url?url=" + enc(BASE) + "&text=" + enc(text + " " + HASHTAGS);
      default: return BASE;
    }
  }

  _eng(userId) {
    const u = this.db.get("users", userId) || {};
    const eng = u.engagement || {};
    eng.days = eng.days || {}; eng.claimedTiers = eng.claimedTiers || {};
    eng.totalPoints = eng.totalPoints || 0; eng.totalPosts = eng.totalPosts || 0;
    return { u, eng };
  }

  /** Pseudo déjà rattaché à un autre joueur sur ce réseau ? */
  _handleOwner(network, handle) {
    const h = String(handle || "").toLowerCase();
    if (!h) return null;
    return Object.values(this.db.read("users")).find((x) => x.socialHandles && String(x.socialHandles[network] || "").toLowerCase() === h) || null;
  }

  /**
   * Soumission d'une publication : vérifiée en ligne avant toute validation.
   * Réponse : { status: "verified" | "pending", ... } — un refus lève une erreur 4xx.
   */
  /** Vérifie une publication et journalise la soumission et son issue (flux d'activité). */
  async verify(userId, b = {}) {
    const n = NETWORKS.find((x) => x.id === b.network);
    const name = n ? n.name : "réseau inconnu";
    this.db.insert("events", { userId, type: "engagement.submitted", detail: "Publication " + name + " soumise à vérification.", meta: { network: name } });
    try {
      return await this._verify(userId, b);
    } catch (err) {
      if (err && err.status && err.status < 500) this.db.insert("events", { userId, type: "engagement.rejected", detail: "Publication " + name + " refusée : " + (err.code || "erreur") + ".", meta: { network: name } });
      throw err;
    }
  }

  async _verify(userId, b = {}) {
    const n = NETWORKS.find((x) => x.id === b.network);
    if (!n) throw { status: 400, code: "bad_network", message: "Réseau social inconnu." };
    const { u, eng } = this._eng(userId);
    const today = dayKeyOf();
    const day = eng.days[today] || { networks: [], points: 0 };
    day.pending = day.pending || [];
    if (day.networks.includes(n.id)) throw { status: 409, code: "same_day", message: "Déjà publié sur " + n.name + " aujourd'hui (fairplay : 1 post par réseau par jour)." };
    if (day.pending.includes(n.id)) throw { status: 409, code: "same_day", message: "Ta publication " + n.name + " du jour est déjà en attente de vérification." };
    if (day.networks.length + day.pending.length >= MAX_DAILY) throw { status: 429, code: "day_cap", message: "Plafond de " + MAX_DAILY + " publications par jour atteint — la qualité prime sur la quantité." };

    const parsed = parsePostUrl(n.id, cleanString(b.postUrl, 500));
    if (parsed.error) throw { status: 400, code: parsed.error, message: parsed.message };

    // Une publication ne compte qu'une seule fois, tous comptes confondus.
    const prev = this.db.get("social_posts", parsed.key);
    if (prev && prev.status !== "rejected") {
      throw { status: 409, code: "url_reused", message: prev.userId === userId ? "Tu as déjà soumis cette publication : publie le post du jour pour gagner de nouveaux points." : "Cette publication a déjà été utilisée par un autre compte." };
    }

    // Pseudo déclaré (mémorisé par réseau, unique entre joueurs).
    const handles = { ...(u.socialHandles || {}) };
    const declared = cleanString(b.handle, 60);
    if (declared) {
      const h = declared.trim().replace(/^@/, "").toLowerCase();
      if (!/^[\w.-]{2,60}$/.test(h)) throw { status: 400, code: "bad_handle", message: "Pseudo " + n.name + " invalide." };
      if (handles[n.id] && handles[n.id] !== h) throw { status: 409, code: "handle_locked", message: "Ton compte " + n.name + " est déjà enregistré (@" + handles[n.id] + "). Contacte le support pour le changer." };
      const owner = this._handleOwner(n.id, h);
      if (owner && owner.id !== userId) throw { status: 409, code: "handle_taken", message: "Ce compte " + n.name + " est déjà lié à un autre joueur GAX." };
      handles[n.id] = h;
    }

    const r = await verifyPost({ network: n.id, url: parsed.url.toString(), handle: handles[n.id], links: [BASE.replace(/^https?:\/\//, "")] });
    if (r.status === "rejected") throw { status: 400, code: r.code, message: r.message };

    // Rattache l'auteur constaté au joueur (empêche de soumettre les posts des autres).
    if (r.status === "verified" && r.author && !handles[n.id]) {
      const a = String(r.author).toLowerCase();
      const owner = this._handleOwner(n.id, a);
      if (owner && owner.id !== userId) throw { status: 409, code: "author_taken", message: "Cette publication vient d'un compte " + n.name + " déjà lié à un autre joueur GAX." };
      handles[n.id] = a;
    }
    this.db.patch("users", userId, { socialHandles: handles });

    const rec = { id: parsed.key, userId, network: n.id, url: r.url, dayKey: today, status: r.status, code: r.code, author: r.author || null, submittedAt: now(), attempts: 1, lastCheckAt: now() };
    if (r.status === "pending") {
      rec.nextCheckAt = Date.now() + RECHECK_DELAYS_MS[0];
      this.db.update("social_posts", (t) => { t[rec.id] = rec; return rec; });
      day.pending.push(n.id);
      eng.days[today] = day;
      this.db.patch("users", userId, { engagement: eng });
      this.db.insert("events", { userId, type: "engagement.pending", detail: "Publication " + n.name + " en attente de vérification.", meta: { network: n.name } });
      return { status: "pending", network: n.id, code: r.code, message: r.message, points: 0, totalPoints: eng.totalPoints, dayCount: day.networks.length + day.pending.length, dayMax: MAX_DAILY };
    }
    rec.verifiedAt = now();
    this.db.update("social_posts", (t) => { t[rec.id] = rec; return rec; });
    return { status: "verified", message: r.message, author: rec.author, ...this._credit(userId, n, today) };
  }

  /** Crédite les points d'une publication vérifiée sur le jour de soumission. */
  _credit(userId, n, dayKey) {
    const { eng } = this._eng(userId);
    const today = dayKeyOf();
    const day = eng.days[dayKey] || { networks: [], points: 0 };
    day.pending = (day.pending || []).filter((x) => x !== n.id);
    let pts = PTS_WITH_URL, bonus = 0;
    if (!day.networks.length) bonus = STREAK_BONUS * Math.min(Math.max(this._streakOf({ ...eng.days, [dayKey]: day }, today), 1), STREAK_CAP);
    pts += bonus;
    if (!day.networks.includes(n.id)) day.networks.push(n.id);
    day.points += pts;
    day.lastAt = now();
    const keys = Object.keys(eng.days).sort();
    while (keys.length + 1 > KEEP_DAYS && keys[0] !== dayKey) { delete eng.days[keys.shift()]; }
    eng.days[dayKey] = day;
    eng.totalPoints += pts;
    eng.totalPosts += 1;
    this.db.patch("users", userId, { engagement: eng });
    this.db.insert("events", { userId, type: "engagement.post", detail: "Publication " + n.name + " vérifiée en ligne (+" + pts + " pts, série " + this._streakOf(eng.days, today) + ").", meta: { network: n.name } });
    return {
      network: n.id, points: pts, bonus, withUrl: true,
      totalPoints: eng.totalPoints, totalPosts: eng.totalPosts,
      streak: this._streakOf(eng.days, today),
      dayCount: day.networks.length + day.pending.length, dayMax: MAX_DAILY,
    };
  }

  /** Revérifie les publications en attente arrivées à échéance (toutes, ou celles d'un joueur). */
  async recheckPending(userId = null, force = false) {
    const due = Object.values(this.db.read("social_posts")).filter((p) => p.status === "pending" && (!userId || p.userId === userId) && (force || (p.nextCheckAt || 0) <= Date.now()));
    const out = [];
    for (const p of due.slice(0, 25)) {
      const n = NETWORKS.find((x) => x.id === p.network);
      if (!n) continue;
      const u = this.db.get("users", p.userId);
      if (!u) continue;
      const age = Date.now() - new Date(p.submittedAt).getTime();
      let r;
      try { r = await verifyPost({ network: p.network, url: p.url, handle: (u.socialHandles || {})[p.network], links: [BASE.replace(/^https?:\/\//, "")] }); }
      catch { r = { status: "pending", code: "network_unavailable" }; }
      const release = () => {
        const { eng } = this._eng(p.userId);
        const day = eng.days[p.dayKey];
        if (day) { day.pending = (day.pending || []).filter((x) => x !== p.network); this.db.patch("users", p.userId, { engagement: eng }); }
      };
      if (r.status === "verified") {
        this.db.patch("social_posts", p.id, { status: "verified", code: "ok", verifiedAt: now(), lastCheckAt: now(), author: r.author || p.author });
        const c = this._credit(p.userId, n, p.dayKey);
        this.db.insert("notifications", { userId: p.userId, type: "airdrop", title: "Publication " + n.name + " vérifiée ✅", body: "+" + c.points + " points Genesis.", virtual: true, read: false });
        out.push({ id: p.id, status: "verified" });
      } else if (r.status === "rejected") {
        this.db.patch("social_posts", p.id, { status: "rejected", code: r.code, lastCheckAt: now() });
        release();
        this.db.insert("notifications", { userId: p.userId, type: "airdrop", title: "Publication " + n.name + " refusée", body: r.message, virtual: true, read: false });
        this.db.insert("events", { userId: p.userId, type: "engagement.rejected", detail: "Publication " + n.name + " refusée à la revérification : " + r.code + ".", meta: { network: n.name } });
        out.push({ id: p.id, status: "rejected" });
      } else if (age >= PENDING_TTL_MS) {
        this.db.patch("social_posts", p.id, { status: "expired", code: r.code, lastCheckAt: now() });
        release();
        this.db.insert("notifications", { userId: p.userId, type: "airdrop", title: "Publication " + n.name + " non vérifiable", body: n.name + " n'a pas permis de lire ta publication sous 48 h : aucun point n'a été attribué.", virtual: true, read: false });
        this.db.insert("events", { userId: p.userId, type: "engagement.expired", detail: "Publication " + n.name + " non vérifiable sous 48 h.", meta: { network: n.name } });
        out.push({ id: p.id, status: "expired" });
      } else {
        const attempts = (p.attempts || 1) + 1;
        this.db.patch("social_posts", p.id, { attempts, lastCheckAt: now(), code: r.code, nextCheckAt: Date.now() + RECHECK_DELAYS_MS[Math.min(attempts - 1, RECHECK_DELAYS_MS.length - 1)] });
        out.push({ id: p.id, status: "pending" });
      }
    }
    return out;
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
    const handles = u.socialHandles || {};
    const posts = Object.values(this.db.read("social_posts")).filter((p) => p.userId === userId);
    const networks = NETWORKS.map((n) => {
      const pend = posts.find((p) => p.network === n.id && p.status === "pending");
      return {
        id: n.id, name: n.name, glyph: n.glyph, color: n.color, note: n.note,
        shareUrl: this._shareUrl(n, tpl.text, tpl),
        copyText: this._copyText(n, tpl.text, tpl),
        verified: day.networks.includes(n.id),
        pending: pend ? { url: pend.url, submittedAt: pend.submittedAt, nextCheckAt: pend.nextCheckAt ? new Date(pend.nextCheckAt).toISOString() : null, code: pend.code } : null,
        handle: handles[n.id] || null,
        verification: VERIFIABLE[n.id] || "auto",
      };
    });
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
          "Lien obligatoire : GAX vérifie que ta publication est bien en ligne sur le réseau choisi et qu'elle mentionne GAX (+10 points).",
          "Une publication ne compte qu'une fois, et uniquement depuis ton propre compte (le premier pseudo vérifié est rattaché à ton profil).",
          "Si le réseau ne laisse pas lire la publication, elle reste « en attente de vérification » : aucun point tant qu'elle n'est pas confirmée.",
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
        postsToday: day.networks.length + (day.pending || []).length,
        pendingCount: posts.filter((p) => p.status === "pending").length,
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
