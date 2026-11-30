/* GAX — Vues publiques v1.0 : landing, authentification (coquille), pages légales, contact, 404.
   Dépend des utilitaires globaux d'app.js (h, $, $$, api, toast, state) et de joyfx.js (GAX.*). */

function brandLogo(size = 34) {
  const s = h("span", { class: "logo-wrap", html: `<svg class="logo" viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="lg-gax-${size}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ff"/><stop offset=".55" stop-color="#8b5cf6"/><stop offset="1" stop-color="#ff4fd8"/></linearGradient></defs>
    <rect width="32" height="32" rx="9" fill="#0b0c1f"/><rect x=".75" y=".75" width="30.5" height="30.5" rx="8.5" fill="none" stroke="url(#lg-gax-${size})" stroke-opacity=".6"/>
    <path d="M10 8h9a7 7 0 0 1 0 14h-3" fill="none" stroke="url(#lg-gax-${size})" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="9.5" cy="22" r="2.6" fill="#3cf2c4"/></svg>` });
  return s;
}

function scrollToId(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: GAX.reducedMotion() ? "auto" : "smooth", block: "start" });
}

function siteNav() {
  const link = (id, label) => h("a", { href: "#/", onclick: (e) => { e.preventDefault(); if (state.route !== "landing") { location.hash = "#/"; setTimeout(() => scrollToId(id), 120); } else scrollToId(id); } }, label);
  return h("header", { class: "lnav" },
    h("a", { href: "#/", class: "brand", "aria-label": "Accueil GAX" }, brandLogo(32), h("b", {}, "GAX")),
    h("nav", { "aria-label": "Navigation principale" },
      link("features", "Fonctionnalités"), link("exclusive", "Exclusif"), link("truth", "Transparence"), link("faq", "FAQ")),
    h("div", { class: "spacer" }),
    state.user
      ? h("a", { href: "#/dashboard", class: "btn primary sm" }, "Mon espace →")
      : [h("a", { href: "#login", class: "btn sm ghost hide-xs" }, "Connexion"), h("a", { href: "#signup", class: "btn primary sm" }, "Créer un compte")]);
}

function siteFooter() {
  const y = new Date().getFullYear();
  return h("footer", { class: "foot1" },
    h("div", { class: "lwrap" },
      h("div", { class: "cols" },
        h("div", {},
          h("div", { style: "display:flex;align-items:center;gap:10px;margin-bottom:10px" }, brandLogo(30), h("b", { style: "color:var(--text);font-family:var(--display);font-size:1.1rem" }, "GAX — Gaming Asset Exchange")),
          h("p", { style: "max-width:360px;margin:0" }, "Une seule économie pour tout votre univers gaming : marché crypto en direct, wallet non-custodial et services exclusifs pour les joueurs.")),
        h("div", {}, h("h4", {}, "Produit"),
          h("a", { href: "#signup" }, "Créer un compte"), h("a", { href: "#login" }, "Connexion"), h("a", { href: "#/elite" }, "GAX Elite")),
        h("div", {}, h("h4", {}, "Légal"),
          h("a", { href: "#/legal" }, "Mentions légales"), h("a", { href: "#/cgu" }, "Conditions d'utilisation"), h("a", { href: "#/privacy" }, "Confidentialité")),
        h("div", {}, h("h4", {}, "Aide"),
          h("a", { href: "#/contact" }, "Contact"), h("a", { href: "#/", onclick: (e) => { e.preventDefault(); location.hash = "#/"; setTimeout(() => scrollToId("faq"), 120); } }, "FAQ"))),
      h("div", { class: "legal-line" },
        h("span", {}, "© " + y + " GAX — Édition officielle v1.0"),
        h("span", {}, "Les soldes GAX, gemmes et objets sont virtuels et sans valeur monétaire. Aucun conseil en investissement."))));
}

// ============================================================ Landing
function viewLanding() {
  const root = $("#root");
  const canvas = h("canvas", { class: "hero-fx", "aria-hidden": "true" });
  const btcCard = h("div", { class: "float-card fc2" }, h("span", { class: "ico" }, "📈"), h("div", {}, h("span", { class: "muted" }, "Bitcoin · cours réel"), h("b", { id: "lp-btc" }, "En direct")));
  const squad = h("div", { class: "gamer-squad", html: GAX.gamerSvg(0, 70, 0) + GAX.gamerSvg(2, 62, 0.25) });
  squad.style.display = "flex"; squad.style.justifyContent = "flex-end"; squad.style.gap = "2px";
  const track = h("div", { class: "track" });
  const fillTrack = (items) => { track.replaceChildren(...[...items, ...items].map((x) => h("span", {}, ...x))); };
  fillTrack([["◆ ", h("b", {}, "Marché crypto"), " en temps réel"], ["◆ ", h("b", {}, "Steam"), " & ", h("b", {}, "Epic Games")], ["◆ ", h("b", {}, "GAX Elite")], ["◆ Coffre d'objets ", h("b", {}, "rares")], ["◆ Saisons & ", h("b", {}, "classement")], ["◆ ", h("b", {}, "Wallet"), " non-custodial"]]);

  const feat = (icon, title, text, tag) => h("article", { class: "feat card reveal" }, tag || null, h("div", { class: "fi" }, icon), h("h3", {}, title), h("p", {}, text));
  const real = () => h("span", { class: "badge real tag" }, "Données réelles");
  const virt = (t = "Solde virtuel") => h("span", { class: "badge virtual tag" }, t);
  const excl = (icon, title, text, href, cta) => h("article", { class: "excl card glow-border reveal" },
    h("div", { class: "big-ico" }, icon), h("h3", {}, title), h("p", {}, text),
    h("a", { href: state.user ? href : "#signup", class: "btn sm" }, cta + " →"));
  const stat = (n, suffix, label) => h("div", { class: "stat-box card reveal" }, h("div", { class: "n grad-text" }, h("span", { "data-count": String(n), "data-suffix": suffix }, "0" + suffix)), h("div", { class: "l" }, label));

  root.replaceChildren(h("div", { class: "landing" },
    h("a", { href: "#/", class: "skip-link", onclick: (e) => { e.preventDefault(); scrollToId("main-content"); } }, "Aller au contenu"),
    siteNav(),
    h("main", { id: "main-content" },
      // ---------------- Héro
      h("div", { class: "lwrap" },
        h("section", { class: "hero1" },
          canvas,
          h("div", {},
            h("span", { class: "kicker" }, h("span", { class: "dot-live" }), "Édition officielle 1.0 · Marché crypto en direct"),
            h("h1", {}, "L'économie du jeu vidéo, ", h("span", { class: "grad-text" }, "réunie en un seul univers.")),
            h("p", { class: "lead" }, "GAX rassemble vos jeux, vos récompenses et le marché crypto mondial dans un espace unique, sécurisé et pensé pour les joueurs. Collectionnez, progressez, grimpez au classement — et vivez le futur de l'économie gaming dès aujourd'hui."),
            h("div", { class: "cta" },
              h("a", { href: state.user ? "#/dashboard" : "#signup", class: "btn primary lg" }, state.user ? "Ouvrir mon espace" : "Commencer gratuitement"),
              h("a", { href: "#/", class: "btn lg", onclick: (e) => { e.preventDefault(); scrollToId("exclusive"); } }, "Découvrir l'exclusif ✦")),
            h("div", { class: "trust" },
              h("span", {}, "🔐 2FA TOTP"), h("span", {}, "🗝️ Wallet non-custodial"), h("span", {}, "📈 Cours Binance & CoinGecko"), h("span", {}, "💸 0 € pour commencer"))),
          h("div", { class: "hero-stage", "aria-hidden": "true" },
            h("div", { class: "orb" }), h("div", { class: "ring" }), h("div", { class: "ring r2" }),
            h("div", { class: "photo" }, h("img", { src: "/marketing/happy-gamer.jpg", alt: "", fetchpriority: "high" })),
            h("div", { class: "float-card fc1" }, h("span", { class: "ico" }, "👑"), h("div", {}, h("span", { class: "muted" }, "GAX Elite"), h("b", {}, "Essai 7 jours offert"))),
            btcCard,
            h("div", { class: "float-card fc3" }, h("span", { class: "ico" }, "🐉"), h("div", {}, h("span", { class: "muted" }, "Coffre d'objets rares"), h("b", {}, "Légendaire obtenu !"))),
            squad))),
      h("div", { class: "marq", "aria-hidden": "true" }, track),

      // ---------------- Chiffres (faits produit, pas de statistiques d'utilisateurs)
      h("div", { class: "lwrap" },
        h("section", { class: "sec", style: "padding-top:60px" },
          h("div", { class: "stats-band" },
            stat(100, "", "cryptomonnaies suivies en temps réel"),
            stat(4, "", "services exclusifs pour les joueurs"),
            stat(20, "", "objets rares à collectionner"),
            stat(0, " €", "pour créer votre compte")))),

      // ---------------- Fonctionnalités
      h("div", { class: "lwrap" },
        h("section", { class: "sec", id: "features" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "Fonctionnalités"), h("h2", {}, "Tout votre empire gaming, ", h("span", { class: "grad-text" }, "un seul tableau de bord")), h("p", {}, "Des outils de niveau fintech, une ergonomie de jeu vidéo.")),
          h("div", { class: "feat-grid" },
            feat("📊", "Marché crypto mondial", "Top 100 par capitalisation, bougies, volumes et carnets d'ordres alimentés en direct par Binance et CoinGecko.", real()),
            feat("🕹️", "Connexion Steam & Epic", "Reliez vos comptes via l'API officielle Steam et l'OAuth2 Epic Games. Jamais de mot de passe de jeu demandé.", real()),
            feat("🧭", "Tableau de bord unifié", "Vos actifs, vos récompenses, votre progression et votre activité, réunis dans une vue claire et animée."),
            feat("🗝️", "Wallet non-custodial", "Votre phrase secrète est générée sur votre appareil : le serveur ne connaît que l'adresse publique.", virt()),
            feat("🎯", "Trading en mode entraînement", "Swaps et ordres limites exécutés sur les cours réels, avec un solde virtuel : apprenez sans risquer un centime.", virt("Mode entraînement")),
            feat("🎁", "Récompenses & DeFi", "Bonus quotidiens, roue, battle pass, minage, staking : un terrain de jeu complet avec des gains virtuels.", virt())))),

      // ---------------- Exclusif
      h("div", { class: "lwrap" },
        h("section", { class: "sec", id: "exclusive" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "Services exclusifs"), h("h2", {}, "Ce que vous ne trouverez ", h("span", { class: "grad-text" }, "nulle part ailleurs")), h("p", {}, "Quatre expériences pensées pour la joie de jouer, de collectionner et de progresser.")),
          h("div", { class: "excl-grid" },
            excl("👑", "GAX Elite", "Statut premium : coffre quotidien toutes les 12 h, Coffre Élite, +25 % de gemmes sur les quêtes, cadre holographique. Essai de 7 jours offert.", "#/elite", "Devenir Elite"),
            excl("🎁", "Coffre d'objets rares", "Ouvrez des coffres et collectionnez 20 objets du commun au mythique. Probabilités publiées, tirage côté serveur.", "#/vault", "Ouvrir un coffre"),
            excl("🏆", "Saisons & classement", "Des quêtes trimestrielles basées sur vos vraies actions, des points de saison et un classement entre joueurs inscrits.", "#/season", "Voir les quêtes"),
            excl("🪪", "Profil joueur & estimation", "Niveaux, titres, badges à débloquer et estimation de la valeur de votre inventaire au cours du marché.", "#/player", "Mon profil")))),

      // ---------------- Joie
      h("div", { class: "lwrap" },
        h("section", { class: "sec joy-band" },
          h("div", { class: "joy-photos reveal" },
            h("figure", { class: "p1" }, h("img", { src: "/marketing/web3-gamer.jpg", alt: "Joueuse souriante devant son écran", loading: "lazy" }), h("figcaption", {}, "Illustration")),
            h("figure", { class: "p2" }, h("img", { src: "/marketing/team-dashboard.jpg", alt: "Équipe de joueurs consultant un tableau de bord", loading: "lazy" }), h("figcaption", {}, "Illustration")),
            h("figure", { class: "p3" }, h("img", { src: "/marketing/happy-gamer.jpg", alt: "Joueur ravi avec une manette", loading: "lazy" }), h("figcaption", {}, "Illustration"))),
          h("div", { class: "reveal" },
            h("div", { class: "sec-head", style: "text-align:left;margin:0 0 18px" }, h("div", { class: "eyebrow" }, "La joie de jouer"), h("h2", {}, "Chaque victoire ", h("span", { class: "grad-text" }, "se célèbre.")),
              h("p", {}, "Un objet légendaire tombe ? Une quête est bouclée ? GAX lance les confettis et toute l'équipe saute de joie avec vous.")),
            h("div", { class: "gamer-row", style: "display:flex;gap:4px;margin:6px 0 18px", html: [0, 1, 2, 3].map((i) => GAX.gamerSvg(i, 64, i * 0.2)).join("") }),
            h("button", { class: "btn primary", type: "button", onclick: () => GAX.celebrate({ icon: "🎉", title: "Bienvenue dans le futur du gaming !", text: "Voilà ce que vous ressentirez à chaque récompense sur GAX.", cta: "Encore !", level: "big" }) }, "Essayer la célébration 🎉")))),

      // ---------------- Étapes
      h("div", { class: "lwrap" },
        h("section", { class: "sec" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "Comment ça marche"), h("h2", {}, "Prêt en ", h("span", { class: "grad-text" }, "moins d'une minute"))),
          h("div", { class: "steps" },
            h("div", { class: "step card reveal" }, h("h3", {}, "Créez votre compte"), h("p", {}, "Gratuit, sans carte bancaire. Votre wallet est généré sur votre appareil.")),
            h("div", { class: "step card reveal" }, h("h3", {}, "Réclamez votre coffre de bienvenue"), h("p", {}, "500 GAX, 200 gemmes et 100 XP virtuels pour démarrer l'aventure.")),
            h("div", { class: "step card reveal" }, h("h3", {}, "Jouez, collectionnez, grimpez"), h("p", {}, "Quêtes de saison, coffres rares, classement : chaque action vous fait progresser."))))),

      // ---------------- Transparence
      h("div", { class: "lwrap" },
        h("section", { class: "sec", id: "truth" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "Transparence"), h("h2", {}, "Ce qui est réel, ", h("span", { class: "grad-text" }, "ce qui est virtuel")), h("p", {}, "Nous préférons vous le dire clairement : la confiance est la base d'une économie.")),
          h("div", { class: "truth" },
            h("div", { class: "col card reveal" }, h("span", { class: "badge real" }, "Réel"),
              h("ul", {},
                h("li", {}, "📈 Cours, graphiques, volumes et carnets crypto (Binance, CoinGecko)"),
                h("li", {}, "🕹️ Connexion Steam (API officielle) et Epic Games (OAuth2)"),
                h("li", {}, "🔐 Sécurité du compte : mots de passe hachés, 2FA TOTP, sessions révocables"),
                h("li", {}, "🏆 Classement : uniquement des joueurs réellement inscrits"))),
            h("div", { class: "col card reveal" }, h("span", { class: "badge virtual" }, "Virtuel"),
              h("ul", {},
                h("li", {}, "🪙 Token GAX, gemmes, objets du coffre et points de saison"),
                h("li", {}, "💼 Soldes du wallet GAX et transactions (aucune transaction on-chain)"),
                h("li", {}, "🛒 Achats de la marketplace, DeFi et airdrops (mode entraînement)"),
                h("li", {}, "💎 GAX Elite : s'obtient en jouant, sans aucun paiement")))))),

      // ---------------- FAQ
      h("div", { class: "lwrap" },
        h("section", { class: "sec", id: "faq" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "FAQ"), h("h2", {}, "Vos questions")),
          h("div", { class: "faq1" },
            ...[
              ["GAX est-il gratuit ?", "Oui. La création de compte et l'ensemble des fonctionnalités sont gratuites. GAX Elite aussi : il se débloque avec un essai de 7 jours ou avec les gemmes gagnées en jouant."],
              ["Les prix du marché sont-ils réels ?", "Oui. Les cours, graphiques et carnets proviennent en direct des API publiques de Binance et CoinGecko. Si ces services sont indisponibles, l'interface l'indique clairement."],
              ["Puis-je gagner ou perdre de l'argent réel ?", "Non. Le token GAX, les gemmes, les objets du coffre, le trading et la DeFi fonctionnent avec un solde virtuel, sans valeur monétaire et non convertible en euros. Rien sur GAX ne constitue un conseil en investissement."],
              ["Mes clés et mes comptes de jeu sont-ils en sécurité ?", "Votre phrase secrète est générée sur votre appareil et n'est jamais envoyée au serveur. Les plateformes de jeu se connectent uniquement via leurs mécanismes officiels : nous ne demandons jamais vos mots de passe de jeu."],
              ["Comment fonctionne le coffre d'objets rares ?", "Chaque coffre affiche ses probabilités par rareté. Le tirage est réalisé côté serveur avec un générateur cryptographique. Les objets sont des objets de collection virtuels."],
            ].map(([q, a], i) => h("details", { class: "reveal", ...(i === 0 ? { open: "" } : {}) }, h("summary", {}, q), h("p", {}, a)))))),

      // ---------------- CTA final
      h("div", { class: "lwrap" },
        h("section", { class: "cta-final card glow-border reveal" },
          h("div", { class: "gamer-row", html: [1, 0, 2].map((i, k) => GAX.gamerSvg(i, 72, k * 0.22)).join("") }),
          h("h2", {}, "Rejoignez le ", h("span", { class: "grad-text" }, "futur de l'économie gaming")),
          h("p", {}, "Créez votre compte en quelques secondes et ouvrez votre premier coffre dès aujourd'hui."),
          h("a", { href: state.user ? "#/dashboard" : "#signup", class: "btn primary lg" }, state.user ? "Ouvrir mon espace" : "Créer mon compte GAX")))),
    siteFooter()));

  GAX.heroFx(canvas);
  GAX.reveal(root);
  GAX.autoCount(root);
  // Cours réels du marché : carte BTC + bandeau défilant
  api("/trade/prices").then((d) => {
    const q = (d.quotes || []).filter((x) => x.source !== "sim");
    const btc = q.find((x) => x.symbol === "BTC");
    if (btc && $("#lp-btc")) $("#lp-btc").textContent = fmtUsd(btc.price) + " " + (btc.changePct >= 0 ? "▲" : "▼") + Math.abs(btc.changePct).toFixed(2) + " %";
    if (q.length >= 6) fillTrack(q.slice(0, 12).map((x) => [h("b", {}, x.symbol), " " + fmtUsd(x.price) + " ", h("span", { style: "color:" + (x.changePct >= 0 ? "var(--ok)" : "var(--danger)") }, (x.changePct >= 0 ? "▲ " : "▼ ") + Math.abs(x.changePct).toFixed(2) + " %")]));
  }).catch(() => {});
}

// ============================================================ Coquille d'authentification
function authShell(inner, title, sub) {
  return h("div", { class: "auth1" },
    h("div", { class: "side-art" },
      h("img", { src: "/marketing/web3-gamer.jpg", alt: "" }),
      h("a", { href: "#/", style: "position:absolute;top:28px;left:32px;display:flex;align-items:center;gap:10px;color:#fff" }, brandLogo(32), h("b", { style: "font-family:var(--display);font-size:1.15rem" }, "GAX")),
      h("div", { class: "gamer-row", style: "display:flex;gap:4px;margin-bottom:14px", html: [0, 1, 2].map((i) => GAX.gamerSvg(i, 54, i * 0.2)).join("") }),
      h("h2", {}, "Un seul univers pour ", h("span", { class: "grad-text" }, "tous vos jeux.")),
      h("p", { class: "muted", style: "max-width:420px" }, "Marché crypto en direct, coffres d'objets rares, saisons et statut Elite : votre aventure commence ici.")),
    h("div", { class: "form-col" },
      h("a", { href: "#/", class: "muted", style: "margin:0 auto 18px;width:min(440px,100%)" }, "← Retour à l'accueil"),
      h("div", { class: "form-card card glow-border" },
        h("h2", { style: "font-size:1.6rem" }, title), h("p", { class: "muted", style: "margin:6px 0 22px" }, sub), inner)));
}

// ============================================================ Pages de contenu
function docShell(...content) {
  $("#root").replaceChildren(h("div", { class: "landing" }, siteNav(), h("main", { id: "main-content" }, ...content), siteFooter()));
  window.scrollTo(0, 0);
}
let _siteMeta = null;
async function siteMeta() {
  if (_siteMeta) return _siteMeta;
  try { _siteMeta = await api("/site/meta"); } catch { _siteMeta = { legal: {}, version: "1.0.0" }; }
  return _siteMeta;
}
const LEGAL_UPDATED = "30 novembre 2026";
const todo = (v, label) => (v ? v : h("span", { class: "todo" }, "[" + label + " — à compléter par l'éditeur]"));
const ext = (url, label) => h("a", { href: url, target: "_blank", rel: "noopener noreferrer" }, label || url.replace(/^https?:\/\//, ""));
const mailLink = (e) => h("a", { href: "mailto:" + e }, e);
const dl = (...rows) => h("dl", { class: "legal-dl" }, ...rows.filter(Boolean).flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]));
const docToc = (items) => h("nav", { class: "doc-toc", "aria-label": "Sommaire" }, ...items.map(([id, t]) => h("a", { href: "#", onclick: (e) => { e.preventDefault(); const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); } }, t)));
const sec = (id, title, ...body) => h("section", { id, class: "doc-sec" }, h("h2", {}, title), ...body);
const contactOf = (L) => (L.email ? [mailLink(L.email), " ou le ", h("a", { href: "#/contact" }, "formulaire de contact")] : [h("a", { href: "#/contact" }, "formulaire de contact")]);
const virtualNotice = () => h("div", { class: "legal-callout" },
  h("b", {}, "Valeurs 100 % virtuelles. "),
  "Le token GAX, les gemmes, les objets des coffres, les points de saison et les soldes du wallet GAX n'ont aucune valeur monétaire : ils ne s'achètent pas avec de l'argent réel et ne se revendent, ne se retirent ni ne se convertissent en euros ou en crypto-actifs. GAX ne fournit aucun service sur crypto-actifs au sens du règlement (UE) 2023/1114 « MiCA » et ne délivre aucun conseil en investissement.");

async function viewLegal() {
  const m = await siteMeta(); const L = m.legal || {}; const H = (L.host && typeof L.host === "object") ? L.host : { name: L.host || "Render Services, Inc." };
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Mentions légales"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    h("p", {}, "Conformément à l'article 6 de la loi n° 2004-575 du 21 juin 2004 pour la confiance dans l'économie numérique (LCEN), voici l'identité des intervenants de l'application GAX — Gaming Asset Exchange, accessible notamment à l'adresse ", ext(location.origin), "."),
    docToc([["ml-editeur", "Éditeur"], ["ml-dirpub", "Publication"], ["ml-hebergeur", "Hébergement"], ["ml-service", "Nature du service"], ["ml-pi", "Propriété intellectuelle"], ["ml-resp", "Responsabilité"], ["ml-signal", "Signalement"], ["ml-droit", "Droit applicable"]]),
    sec("ml-editeur", "1. Éditeur de l'application",
      dl(["Nom / dénomination", L.publisher || todo(null, "Nom ou dénomination")],
        ["Forme juridique", todo(L.form, "Forme juridique")],
        L.capital ? ["Capital social", L.capital] : null,
        ["Adresse", todo(L.address, "Adresse du siège ou du domicile professionnel")],
        ["SIREN / RCS", todo(L.registration, "Numéro SIREN / RCS")],
        L.vat ? ["TVA intracommunautaire", L.vat] : null,
        ["E-mail", L.email ? mailLink(L.email) : h("a", { href: "#/contact" }, "formulaire de contact")],
        L.phone ? ["Téléphone", L.phone] : null,
        L.website ? ["Site", ext(L.website)] : null)),
    sec("ml-dirpub", "2. Directeur de la publication",
      h("p", {}, "Directeur de la publication : ", h("b", {}, todo(L.director, "Nom du directeur de la publication")), ". Contact : ", ...contactOf(L), ".")),
    sec("ml-hebergeur", "3. Hébergement",
      dl(["Hébergeur", h("b", {}, H.name || "Render Services, Inc.")],
        H.address ? ["Adresse", H.address] : null,
        H.phone ? ["Téléphone", H.phone] : null,
        H.email ? ["E-mail", mailLink(H.email)] : null,
        H.website ? ["Site", ext(H.website)] : null,
        H.region ? ["Région d'hébergement", H.region] : null),
      L.database ? h("p", {}, "Sauvegarde de la base de données : ", h("b", {}, L.database.name), " — " + L.database.address + " — ", ext(L.database.website), ".") : null),
    sec("ml-service", "4. Nature du service", virtualNotice(),
      h("p", {}, "GAX est une application de divertissement et de pédagogie autour de l'économie du jeu vidéo : suivi de bibliothèques de jeux, coffres d'objets, saisons, classement, et un marché crypto en mode entraînement. Les cours affichés proviennent des API publiques de Binance et CoinGecko : ils sont réels mais fournis à titre informatif, sans garantie d'exactitude, d'exhaustivité ni de disponibilité. Aucun paiement réel n'est accepté à ce jour.")),
    sec("ml-pi", "5. Propriété intellectuelle",
      h("p", {}, "La marque et le logo GAX, l'interface, les textes, les illustrations, les animations et le code source de l'application sont la propriété de l'éditeur ou font l'objet d'une licence. Toute reproduction, représentation ou extraction, totale ou partielle, sans autorisation écrite préalable est interdite (articles L.335-2 et suivants du Code de la propriété intellectuelle)."),
      h("p", {}, "Les polices Inter, Space Grotesk et JetBrains Mono sont distribuées sous licence SIL Open Font License 1.1. Les noms, marques et logos de tiers (Steam / Valve, Epic Games, Binance, CoinGecko…) appartiennent à leurs propriétaires respectifs ; GAX n'est ni affilié à ces sociétés, ni approuvé ou sponsorisé par elles.")),
    sec("ml-resp", "6. Limitation de responsabilité",
      h("p", {}, "L'éditeur s'efforce d'assurer l'exactitude des informations et la disponibilité de l'application, sans pouvoir les garantir. Il ne saurait être tenu responsable des interruptions, des erreurs de données de marché fournies par des tiers, ni des décisions prises sur la base des informations affichées. Les liens vers des sites tiers n'engagent pas l'éditeur.")),
    sec("ml-signal", "7. Signalement d'un contenu illicite",
      h("p", {}, "Tout contenu manifestement illicite peut être signalé à l'éditeur via ", ...contactOf(L), ", en précisant la page concernée et le motif du signalement. Les données personnelles sont traitées comme décrit dans la ", h("a", { href: "#/privacy" }, "Politique de confidentialité"), ".")),
    sec("ml-droit", "8. Droit applicable",
      h("p", {}, "Les présentes mentions sont soumises au droit français. Voir aussi les ", h("a", { href: "#/cgu" }, "Conditions générales d'utilisation"), "."))));
}

async function viewCgu() {
  const m = await siteMeta(); const L = m.legal || {};
  const ed = L.publisher || "l'éditeur";
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Conditions générales d'utilisation"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    docToc([["cgu-1", "Objet"], ["cgu-3", "Compte"], ["cgu-4", "Valeurs virtuelles"], ["cgu-7", "Elite"], ["cgu-10", "Responsabilité"], ["cgu-13", "Litiges"]]),
    sec("cgu-1", "1. Objet et acceptation",
      h("p", {}, "Les présentes conditions générales d'utilisation (« CGU ») encadrent l'accès et l'utilisation de l'application GAX — Gaming Asset Exchange (« le Service »), éditée par ", h("b", {}, ed), " (voir les ", h("a", { href: "#/legal" }, "Mentions légales"), "), par toute personne qui la consulte ou y crée un compte (« l'Utilisateur »). La création d'un compte vaut acceptation des CGU.")),
    sec("cgu-2", "2. Description du Service",
      h("p", {}, "GAX réunit : un tableau de bord gaming, la liaison facultative de comptes Steam et Epic Games, un marché crypto en mode entraînement alimenté par des cours réels, des récompenses (quotidien, roue, battle pass, minage virtuel), des coffres d'objets, des saisons avec quêtes et classement, un profil joueur et le statut GAX Elite. Le Service est actuellement gratuit.")),
    sec("cgu-3", "3. Compte utilisateur",
      h("p", {}, "L'inscription est gratuite et réservée aux personnes âgées d'au moins 15 ans ; en dessous, l'accord d'un titulaire de l'autorité parentale est requis. L'Utilisateur fournit des informations exactes, choisit un mot de passe robuste et en garde la confidentialité ; l'activation de la double authentification (2FA) est fortement recommandée. Un compte est personnel et non cessible.")),
    sec("cgu-4", "4. Valeurs virtuelles", virtualNotice(),
      h("p", {}, "Les fonctions de trading, de DeFi (staking, prêts), d'airdrop et de marketplace s'exercent exclusivement avec ces valeurs virtuelles, en mode entraînement. Elles n'ouvrent droit à aucun gain financier. L'éditeur peut ajuster les paramètres du jeu (gains, décote d'inactivité, prix en gemmes) pour préserver l'équilibre du Service ; les éléments virtuels ne constituent pas un bien appartenant à l'Utilisateur et peuvent être réinitialisés en cas de fraude ou de fermeture du Service.")),
    sec("cgu-5", "5. Wallet",
      h("p", {}, "La phrase secrète du wallet est générée dans le navigateur de l'Utilisateur, qui doit la sauvegarder lui-même ; elle n'est jamais transmise à GAX, qui ne peut donc pas la récupérer. Seule l'adresse publique est enregistrée. Le solde affiché dans GAX est virtuel.")),
    sec("cgu-6", "6. Coffres d'objets",
      h("p", {}, "Les probabilités d'obtention par rareté sont publiées avant chaque ouverture et le tirage repose sur un générateur aléatoire cryptographique. Les coffres s'ouvrent gratuitement ou avec des gemmes virtuelles, jamais avec de l'argent réel ; les objets obtenus ne sont ni échangeables contre de l'argent, ni revendables.")),
    sec("cgu-7", "7. GAX Elite",
      h("p", {}, "Le statut Elite s'obtient par un essai gratuit unique de 7 jours ou contre des gemmes virtuelles. Aucun paiement réel n'est possible à ce jour. Si un abonnement payant est proposé ultérieurement, son prix, sa durée, ses modalités de résiliation et le droit de rétractation de 14 jours (articles L.221-18 et suivants du Code de la consommation) seront présentés et acceptés avant toute souscription, et les présentes CGU seront complétées en conséquence.")),
    sec("cgu-8", "8. Services tiers",
      h("p", {}, "La liaison de comptes Steam ou Epic Games utilise uniquement les mécanismes officiels de ces plateformes (clé Web API Steam fournie par l'Utilisateur, OAuth2 Epic). L'Utilisateur reste soumis à leurs propres conditions. GAX n'automatise aucune action interdite par les éditeurs de jeux et peut supprimer une liaison à tout moment.")),
    sec("cgu-9", "9. Règles de conduite",
      h("p", {}, "Sont notamment interdits : la fraude et l'exploitation de failles, l'usage de robots ou de scripts, la création de comptes multiples pour cumuler des récompenses, l'usurpation d'identité, les pseudonymes injurieux ou trompeurs, et toute atteinte à la sécurité ou au fonctionnement du Service. En cas de manquement, l'éditeur peut, après avertissement sauf urgence, suspendre ou supprimer le compte concerné.")),
    sec("cgu-10", "10. Responsabilité",
      h("p", {}, "Le Service est fourni « en l'état », avec une obligation de moyens. Les données de marché proviennent de tiers et sont indicatives ; aucune information affichée ne constitue un conseil en investissement. L'éditeur n'est pas responsable des décisions prises sur la base de ces informations, des indisponibilités temporaires, ni des dommages liés à une utilisation non conforme. Rien dans les présentes ne limite les droits que l'Utilisateur consommateur tient de la loi.")),
    sec("cgu-11", "11. Propriété intellectuelle",
      h("p", {}, "Le Service et ses contenus sont protégés (voir les ", h("a", { href: "#/legal" }, "Mentions légales"), "). L'Utilisateur bénéficie d'un droit d'usage personnel, non exclusif et non transférable, limité à la durée de son compte.")),
    sec("cgu-12", "12. Durée, résiliation et évolution",
      h("p", {}, "L'Utilisateur peut cesser d'utiliser le Service à tout moment et demander la suppression de son compte via ", ...contactOf(L), ". L'éditeur peut faire évoluer le Service et les CGU ; toute modification substantielle sera signalée dans l'application avant son entrée en vigueur.")),
    sec("cgu-13", "13. Droit applicable et litiges",
      h("p", {}, "Les CGU sont soumises au droit français. En cas de difficulté, l'Utilisateur est invité à contacter d'abord l'éditeur pour rechercher une solution amiable. L'Utilisateur consommateur peut également recourir gratuitement à un médiateur de la consommation (articles L.612-1 et suivants du Code de la consommation) ; à défaut d'accord, les tribunaux compétents sont ceux désignés par les règles de droit commun."))));
}

async function viewPrivacy() {
  const m = await siteMeta(); const L = m.legal || {}; const H = (L.host && typeof L.host === "object") ? L.host : { name: "Render Services, Inc." };
  const row = (...c) => h("tr", {}, ...c.map((x) => h("td", {}, x)));
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Politique de confidentialité"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    h("p", {}, "Cette politique explique quelles données personnelles l'application GAX traite, pourquoi, combien de temps, et comment exercer vos droits, conformément au règlement (UE) 2016/679 (RGPD) et à la loi Informatique et Libertés."),
    docToc([["pc-resp", "Responsable"], ["pc-donnees", "Données & finalités"], ["pc-dest", "Destinataires"], ["pc-duree", "Durées"], ["pc-cookies", "Cookies"], ["pc-droits", "Vos droits"]]),
    sec("pc-resp", "1. Responsable du traitement",
      h("p", {}, "Le responsable du traitement est ", h("b", {}, L.publisher || "l'éditeur"), L.director ? ", représenté par " + L.director : "", " (coordonnées complètes dans les ", h("a", { href: "#/legal" }, "Mentions légales"), "). Contact pour toute question relative à vos données : ", ...contactOf(L), " (sujet « Données personnelles (RGPD) »).")),
    sec("pc-donnees", "2. Données traitées, finalités et bases légales",
      h("div", { class: "table-wrap" }, h("table", { class: "legal-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Données"), h("th", {}, "Finalité"), h("th", {}, "Base légale"))),
        h("tbody", {},
          row("E-mail, pseudonyme, pays (facultatif), mot de passe haché (scrypt + sel, jamais stocké en clair), secret 2FA si activée", "Créer et sécuriser votre compte", "Exécution du contrat (CGU)"),
          row("Adresse publique du wallet (la phrase secrète n'est jamais transmise)", "Afficher votre wallet virtuel", "Exécution du contrat"),
          row("Activité dans l'application : connexions, récompenses, quêtes, coffres, transactions virtuelles, niveau, badges", "Progression, saisons, classement, historique", "Exécution du contrat"),
          row("Adresse IP, type d'appareil, date des sessions", "Sécurité, prévention de la fraude et des abus (limitation de débit)", "Intérêt légitime"),
          row("Mesure d'audience interne, sous identifiant pseudonyme (jamais l'IP ni l'e-mail) : pages vues et temps passé, domaine du site de provenance et paramètres de campagne (utm), type d'appareil, navigateur et système, pays estimé à partir de la langue du navigateur (statistiques agrégées uniquement), progression de la vidéo de bienvenue, actions effectuées dans l'application", "Statistiques internes de fréquentation et amélioration du Service, réalisées exclusivement par l'éditeur sans outil tiers", "Intérêt légitime (mesure d'audience exemptée de consentement)"),
          row("SteamID64, clé Web API Steam, jetons OAuth Epic, bibliothèque de jeux — uniquement si vous liez ces comptes", "Afficher vos jeux et votre temps de jeu", "Consentement (liaison facultative, révocable)"),
          row("Nom, e-mail et contenu des messages envoyés via le formulaire de contact", "Répondre à vos demandes", "Intérêt légitime"),
          row("Pseudonyme, niveau, points de saison, badges", "Classement visible des autres joueurs connectés (jamais votre e-mail)", "Exécution du contrat")))),
      h("p", {}, "Aucune donnée n'est vendue, louée ni utilisée à des fins publicitaires ou de profilage commercial. Aucune décision produisant des effets juridiques n'est prise sur le seul fondement d'un traitement automatisé.")),
    sec("pc-dest", "3. Destinataires et sous-traitants",
      h("p", {}, "Les données sont accessibles uniquement à l'éditeur et à ses sous-traitants techniques, dans la limite de leurs missions :"),
      h("ul", {},
        h("li", {}, h("b", {}, H.name || "Render Services, Inc."), " — hébergement de l'application" + (H.region ? " (région " + H.region + ")" : "") + ". Société établie aux États-Unis : les éventuels transferts sont encadrés par le Data Privacy Framework UE–États-Unis et/ou les clauses contractuelles types de la Commission européenne."),
        L.database ? h("li", {}, h("b", {}, L.database.name), " — sauvegarde de la base de données. Transferts encadrés par les clauses contractuelles types de la Commission européenne.") : null,
        h("li", {}, h("b", {}, "Valve (Steam) et Epic Games"), " — uniquement si vous liez votre compte : vos identifiants de connexion sont envoyés à leurs API officielles pour lire votre profil et votre bibliothèque.")),
      h("p", {}, "Les cours du marché sont récupérés par le serveur GAX auprès des API publiques de ", h("b", {}, "Binance"), " et ", h("b", {}, "CoinGecko"), " sans transmettre aucune donnée vous concernant. Les polices de caractères sont hébergées localement : aucun appel à un service tiers (Google Fonts, CDN, outil d'analyse) n'est effectué depuis votre navigateur.")),
    sec("pc-duree", "4. Durées de conservation",
      h("ul", {},
        h("li", {}, "Compte, données de jeu et journal d'activité : pendant toute la durée du compte ; ils sont supprimés dans un délai d'un mois après votre demande de suppression."),
        h("li", {}, "Sessions de connexion (avec l'adresse IP associée) : 7 jours maximum, conservées en mémoire du serveur uniquement."),
        h("li", {}, "Liaisons Steam / Epic : jusqu'à leur suppression par vos soins ou la suppression du compte."),
        h("li", {}, "Mesure d'audience interne (identifiants pseudonymes, sans IP) : 90 jours au plus pour le détail des visites, des actions et des jours d'activité (fiche pseudonyme effacée après 90 jours sans activité) ; seuls des compteurs horaires agrégés et non nominatifs sont gardés, 35 jours."),
        h("li", {}, "Messages de contact : le temps de traiter la demande, puis 3 ans au plus après le dernier échange."))),
    sec("pc-secu", "5. Sécurité",
      h("p", {}, "Connexion chiffrée (HTTPS), mots de passe hachés avec scrypt et sel unique, cookie de session HttpOnly, protection CSRF, politique de sécurité du contenu (CSP) stricte, limitation de débit et double authentification TOTP disponible.")),
    sec("pc-cookies", "6. Cookies et stockage local",
      h("p", {}, "GAX n'utilise qu'un seul cookie, ", h("code", {}, "gax_session"), " : un cookie technique strictement nécessaire (HttpOnly, SameSite=Lax, Secure en HTTPS, durée de 7 jours) qui vous maintient connecté. Il est exempté de consentement (article 82 de la loi Informatique et Libertés). GAX n'écrit rien dans le stockage local du navigateur (localStorage) : la phrase secrète du wallet est générée dans votre navigateur, affichée pour que vous la sauvegardiez vous-même, et n'est jamais envoyée au serveur. Pour compter les personnes connectées et les pages consultées, un identifiant aléatoire de visite est conservé dans le stockage de session de l'onglet (sessionStorage, effacé à sa fermeture) ; il n'est lié à aucune IP, n'est jamais enregistré en base de données et sert uniquement à la mesure d'audience interne décrite à l'article 2 (côté serveur, il est remplacé par une empreinte pseudonyme non réversible ; exemptée de consentement). Cette mesure est réalisée par " + (L.publisher || "l'éditeur") + " lui-même : aucune donnée n'est transmise à un outil d'analyse tiers. Aucun cookie publicitaire ni traceur tiers n'est déposé : aucun bandeau de consentement n'est donc nécessaire.")),
    sec("pc-droits", "7. Vos droits",
      h("p", {}, "Vous disposez des droits d'accès, de rectification, d'effacement, de limitation, de portabilité et d'opposition, du droit de retirer votre consentement à tout moment (par exemple en supprimant une liaison Steam ou Epic) et du droit de définir des directives sur le sort de vos données après votre décès. Pour les exercer : ", ...contactOf(L), ". Une réponse vous est apportée dans un délai d'un mois ; un justificatif d'identité peut être demandé en cas de doute raisonnable."),
      h("p", {}, "Vous pouvez introduire une réclamation auprès de la Commission nationale de l'informatique et des libertés (CNIL), 3 place de Fontenoy, TSA 80715, 75334 Paris Cedex 07 — ", ext("https://www.cnil.fr"), ".")),
    sec("pc-mineurs", "8. Mineurs",
      h("p", {}, "Le Service est ouvert dès 15 ans ; en dessous, le consentement d'un titulaire de l'autorité parentale est requis (article 45 de la loi Informatique et Libertés). Un parent peut demander la suppression du compte d'un mineur via le formulaire de contact.")),
    sec("pc-evol", "9. Évolution",
      h("p", {}, "Cette politique peut être mise à jour, notamment lors de l'ouverture de paiements ou de nouveaux services ; la date de mise à jour figure en tête de page et toute modification importante sera signalée dans l'application."))));
}

async function viewContact() {
  const m = await siteMeta(); const L = m.legal || {};
  const status = h("p", { class: "hint", role: "status", style: "min-height:1.2em" });
  const form = h("form", { onsubmit: async (e) => {
    e.preventDefault();
    const btn = $("#ct-btn"); btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`;
    try {
      const r = await api("/site/contact", { method: "POST", body: { name: $("#ct-name").value, email: $("#ct-email").value, subject: $("#ct-subject").value, message: $("#ct-msg").value, website: $("#ct-web").value } });
      form.replaceWith(h("div", { class: "empty" }, h("span", { class: "ei" }, "💌"), h("h3", {}, "Message envoyé !"), h("p", {}, r.message)));
      GAX.confetti({ count: 90 });
    } catch (err) { status.textContent = err.message; status.style.color = "var(--danger)"; btn.disabled = false; btn.textContent = "Envoyer le message"; }
  } },
    h("div", { class: "row" },
      h("div", { class: "field" }, h("label", { for: "ct-name" }, "Nom"), h("input", { id: "ct-name", class: "input", required: "", maxlength: "80", autocomplete: "name" })),
      h("div", { class: "field" }, h("label", { for: "ct-email" }, "E-mail"), h("input", { id: "ct-email", class: "input", type: "email", required: "", autocomplete: "email", value: state.user?.email || "" }))),
    h("div", { class: "field" }, h("label", { for: "ct-subject" }, "Sujet"),
      h("select", { id: "ct-subject", class: "input" }, ...["Question générale", "Mon compte", "GAX Elite", "Données personnelles (RGPD)", "Partenariat", "Signaler un problème"].map((s) => h("option", {}, s)))),
    h("div", { class: "field" }, h("label", { for: "ct-msg" }, "Message"), h("textarea", { id: "ct-msg", class: "input", rows: "6", required: "", minlength: "10", maxlength: "4000" })),
    h("input", { id: "ct-web", type: "text", tabindex: "-1", autocomplete: "off", "aria-hidden": "true", style: "position:absolute;left:-9999px;width:1px;height:1px" }),
    status,
    h("button", { id: "ct-btn", class: "btn primary", type: "submit" }, "Envoyer le message"));
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Contact"), h("p", {}, "Une question, une idée, un partenariat ? L'équipe GAX vous lit."),
    L.email ? h("p", {}, "E-mail direct : ", h("a", { href: "mailto:" + L.email }, L.email)) : null,
    form));
}

function viewNotFound() {
  docShell(h("section", { class: "nf" }, h("div", {},
    h("div", { class: "code" }, "404"),
    h("div", { class: "gamer-row", style: "display:flex;justify-content:center;gap:4px;margin:6px 0 12px", html: GAX.gamerSvg(1, 70, 0) }),
    h("h1", { style: "font-size:1.6rem;margin:0 0 8px" }, "Ce niveau n'existe pas (encore)"),
    h("p", { class: "muted", style: "margin:0 0 20px" }, "La page demandée est introuvable. Retournez au point de sauvegarde le plus proche."),
    h("div", { style: "display:flex;gap:10px;justify-content:center;flex-wrap:wrap" },
      h("a", { href: "/#/", class: "btn primary" }, "Retour à l'accueil"),
      state.user ? h("a", { href: "/#/dashboard", class: "btn" }, "Mon tableau de bord") : h("a", { href: "/#signup", class: "btn" }, "Créer un compte")))));
}
