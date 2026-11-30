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
                h("li", {}, "💳 Abonnement Elite payant : bientôt disponible (paiement Stripe)")))))),

      // ---------------- FAQ
      h("div", { class: "lwrap" },
        h("section", { class: "sec", id: "faq" },
          h("div", { class: "sec-head reveal" }, h("div", { class: "eyebrow" }, "FAQ"), h("h2", {}, "Vos questions")),
          h("div", { class: "faq1" },
            ...[
              ["GAX est-il gratuit ?", "Oui. La création de compte et l'ensemble des fonctionnalités sont gratuites. Un abonnement GAX Elite payant arrivera plus tard ; en attendant, Elite se débloque avec un essai de 7 jours ou avec des gemmes virtuelles."],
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

async function viewLegal() {
  const m = await siteMeta(); const L = m.legal || {};
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Mentions légales"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    h("h2", {}, "Éditeur du site"),
    h("p", {}, "Raison sociale / nom : ", todo(L.publisher, "Nom ou raison sociale")), h("p", {}, "Adresse : ", todo(L.address, "Adresse")),
    h("p", {}, "Immatriculation : ", todo(L.registration, "SIREN / RCS")), h("p", {}, "Directeur de la publication : ", todo(L.director, "Nom")),
    h("p", {}, "Contact : ", L.email ? h("a", { href: "mailto:" + L.email }, L.email) : h("a", { href: "#/contact" }, "formulaire de contact")),
    h("h2", {}, "Hébergement"), h("p", {}, L.host || "Render Services, Inc."),
    h("h2", {}, "Propriété intellectuelle"), h("p", {}, "La marque GAX, l'interface, les textes, les illustrations et le code sont protégés. Toute reproduction sans autorisation est interdite. Les noms et logos de tiers (Steam, Epic Games, Binance, CoinGecko…) appartiennent à leurs propriétaires respectifs ; GAX n'est ni affilié ni approuvé par eux."),
    h("h2", {}, "Nature du service"), h("p", {}, "GAX est une plateforme de gestion et de divertissement autour des actifs gaming. Le token GAX, les gemmes, les objets de collection, les soldes du wallet GAX, le trading, la DeFi, les airdrops et la marketplace fonctionnent avec des valeurs virtuelles, sans valeur monétaire et non convertibles en monnaie réelle. GAX ne fournit aucun service sur crypto-actifs au sens du règlement MiCA et ne délivre aucun conseil en investissement."),
    h("h2", {}, "Données de marché"), h("p", {}, "Les cours affichés proviennent des API publiques de Binance et CoinGecko, fournis à titre informatif, sans garantie d'exactitude ni de disponibilité.")));
}

function viewCgu() {
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Conditions générales d'utilisation"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    h("h2", {}, "1. Objet"), h("p", {}, "Les présentes conditions encadrent l'utilisation de la plateforme GAX (« le Service ») par toute personne disposant d'un compte (« l'Utilisateur »)."),
    h("h2", {}, "2. Compte"), h("p", {}, "L'inscription est gratuite et réservée aux personnes âgées d'au moins 16 ans ou disposant de l'accord d'un représentant légal. L'Utilisateur est responsable de la confidentialité de ses identifiants ; l'activation de la double authentification (2FA) est fortement recommandée."),
    h("h2", {}, "3. Valeurs virtuelles"), h("p", {}, "Le token GAX, les gemmes, les objets du coffre, les points de saison et les soldes du wallet GAX sont des éléments virtuels de divertissement. Ils n'ont aucune valeur monétaire, ne peuvent être ni achetés avec de l'argent réel, ni revendus, ni retirés, ni convertis en euros ou en crypto-actifs. Les fonctions de trading, de DeFi, d'airdrop et de marketplace s'exercent en mode entraînement."),
    h("h2", {}, "4. Coffres d'objets"), h("p", {}, "Les probabilités d'obtention par rareté sont affichées avant chaque ouverture. Les coffres s'ouvrent gratuitement ou avec des gemmes virtuelles, jamais avec de l'argent réel."),
    h("h2", {}, "5. GAX Elite"), h("p", {}, "Le statut Elite peut être obtenu via un essai gratuit unique de 7 jours ou avec des gemmes virtuelles. Un abonnement payant pourra être proposé ultérieurement : ses conditions tarifaires et le droit de rétractation applicable seront alors communiqués avant toute souscription."),
    h("h2", {}, "6. Connexions tierces"), h("p", {}, "La liaison de comptes Steam ou Epic Games passe exclusivement par les mécanismes officiels de ces plateformes. L'Utilisateur reste soumis à leurs conditions d'utilisation. GAX n'automatise aucune action interdite par les éditeurs de jeux."),
    h("h2", {}, "7. Comportement"), h("p", {}, "Sont interdits : la fraude, l'exploitation de failles, l'usage de robots, l'usurpation d'identité et toute atteinte à la sécurité du Service. GAX peut suspendre un compte en cas de manquement."),
    h("h2", {}, "8. Responsabilité"), h("p", {}, "Les informations de marché sont fournies à titre indicatif. GAX ne saurait être tenu responsable des décisions prises sur la base de ces informations. Le Service est fourni en l'état et peut évoluer."),
    h("h2", {}, "9. Résiliation"), h("p", {}, "L'Utilisateur peut cesser d'utiliser le Service à tout moment et demander la suppression de son compte via la page Contact."),
    h("h2", {}, "10. Droit applicable"), h("p", {}, "Les présentes conditions sont soumises au droit français. En cas de litige, une solution amiable sera recherchée avant toute action ; le consommateur peut recourir gratuitement à un médiateur de la consommation.")));
}

function viewPrivacy() {
  docShell(h("article", { class: "doc card" },
    h("h1", {}, "Politique de confidentialité"), h("div", { class: "updated" }, "Dernière mise à jour : " + LEGAL_UPDATED),
    h("h2", {}, "Données collectées"), h("ul", {},
      h("li", {}, "Compte : adresse e-mail, pseudonyme, pays (facultatif), mot de passe haché (scrypt + sel, jamais stocké en clair)."),
      h("li", {}, "Wallet : adresse publique uniquement. La phrase secrète est générée et conservée sur votre appareil, jamais transmise."),
      h("li", {}, "Activité : journal des actions dans l'application (connexions, récompenses, quêtes) pour la sécurité et les fonctionnalités de progression."),
      h("li", {}, "Contact : nom, e-mail et contenu des messages envoyés via le formulaire.")),
    h("h2", {}, "Finalités et bases légales"), h("p", {}, "Exécution du service (compte, progression, classement), sécurité (prévention de la fraude, 2FA) et réponse à vos demandes. Aucune donnée n'est vendue ni utilisée à des fins publicitaires."),
    h("h2", {}, "Classement public"), h("p", {}, "Votre pseudonyme, votre niveau et vos points de saison apparaissent dans le classement visible par les autres joueurs connectés. Votre e-mail n'y figure jamais."),
    h("h2", {}, "Cookies"), h("p", {}, "Un unique cookie technique de session (HttpOnly, SameSite=Lax) est utilisé pour vous maintenir connecté. Aucun cookie publicitaire ou de mesure d'audience tiers."),
    h("h2", {}, "Hébergement et durée"), h("p", {}, "Les données sont hébergées chez notre hébergeur (voir Mentions légales) et conservées tant que le compte est actif, puis supprimées sur demande."),
    h("h2", {}, "Vos droits"), h("p", {}, "Conformément au RGPD, vous disposez d'un droit d'accès, de rectification, d'effacement, de portabilité et d'opposition. Exercez-les via la page ", h("a", { href: "#/contact" }, "Contact"), ". Vous pouvez également introduire une réclamation auprès de la CNIL (cnil.fr).")));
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
