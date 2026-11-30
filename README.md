# GAX — Gaming Asset Exchange · Édition officielle 1.1

**L'économie du jeu vidéo, réunie en un seul univers.**

GAX rassemble les jeux, les récompenses et le marché crypto mondial d'un joueur dans un espace unique :
marché crypto en temps réel, wallet non-custodial, connexions Steam/Epic, et des **services exclusifs**
(GAX Elite, coffre d'objets rares, saisons avec classement, profil joueur, estimation d'inventaire).
Node.js natif, **zéro dépendance npm**, interface 100 % française.

## Transparence : ce qui est réel, ce qui est GAX Arena

| Domaine | Statut |
|---|---|
| Cours, graphiques OHLCV, carnets, exécutions, stats globales (Binance + CoinGecko) | **Réel** (cours de secours signalé « HORS LIGNE » si les API publiques tombent) |
| Connexion Steam (API officielle Steam Web API) / Epic Games (OAuth2) | **Réel** — clé serveur `GAX_STEAM_API_KEY` (le joueur colle juste son profil) ou clé du joueur ; Epic en 1 clic avec `GAX_EPIC_CLIENT_ID/SECRET` |
| Comptes, mots de passe (scrypt), 2FA TOTP, sessions | **Réel** |
| E-mails transactionnels (vérification, mot de passe oublié) | **Réel** via Resend si `GAX_RESEND_API_KEY` + `GAX_MAIL_FROM` ; sinon parcours support (aucun code exposé en production) |
| Classement de saison | **Réel** : uniquement les comptes inscrits, aucun joueur fictif |
| Marketplace entre joueurs | **Réel dans GAX Arena** : offres publiées par les joueurs, achat en GAX, vendeur crédité, retrait d'offre |
| Transferts entre joueurs | **Réel dans GAX Arena** : envoi instantané à un @pseudo ou une adresse GAX |
| Solde GAX, gemmes, objets, points, Mondes Arena (expéditions), DeFi, airdrops | **GAX Arena** : monnaie de jeu **sans valeur monétaire**, non achetable, non retirable (marqueur API `virtual: true`) |
| GAX Elite | **Gratuit** : essai 7 j ou 1 500 gemmes gagnées en jouant — **aucun paiement** (`/exclusive/elite/checkout` → `410 no_payment`) |

GAX Arena est un choix produit : l'économie de jeu est entièrement fonctionnelle, mais la monnaie n'a aucune
valeur monétaire (pas de dépôt ni de retrait d'argent réel, cadre MiCA respecté). L'API marque ces objets
`virtual: true` ; l'interface parle de « Solde GAX », « Recharge Arena », « Mondes Arena ». Aucun faux chiffre
d'utilisateurs ni faux témoignage.

## Vidéo de bienvenue

Juste après l'inscription, une modale plein écran lit `public/media/gax-bienvenue-1080p.mp4` (affiche
`gax-bienvenue-poster.jpg`) : lecture auto en sourdine, bouton son, « Passer », « Commencer l'aventure » à la fin,
« Voir en 4K » si une version 4K est disponible. Affichée une seule fois (drapeau `welcomeVideoSeenAt`, posé par
`POST /api/auth/welcome-seen`), revisionnable depuis le Profil. `prefers-reduced-motion` : pas de lecture auto.
La version 4K (3840×2160) est trop lourde pour git : la déposer dans `public/media/gax-bienvenue-4k.mp4` sur le
serveur ou l'héberger ailleurs et renseigner `GAX_WELCOME_VIDEO_4K_URL` (origine ajoutée à `media-src`).

## Démarrage

```bash
node server.js            # aucun npm install requis
# Interface : http://localhost:4399   ·   Santé : http://localhost:4399/healthz
npm test                  # tests d'intégration de bout en bout
```

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `PORT` | Port HTTP (défaut `4399`, fourni par Render) |
| `NODE_ENV=production` | Active le mode production (aucun code de reset/vérification exposé, outils de test désactivés, gabarit HTML mis en cache) |
| `GAX_RESEND_API_KEY`, `GAX_MAIL_FROM` | *Optionnel* — e-mails transactionnels via Resend (ex. `GAX <bienvenue@votre-domaine.fr>`, domaine vérifié chez Resend). Sans eux : parcours support |
| `GAX_STEAM_API_KEY` | *Optionnel* — clé Steam Web API du serveur : les joueurs relient Steam avec la seule URL de profil |
| `GAX_EPIC_CLIENT_ID`, `GAX_EPIC_CLIENT_SECRET` | *Optionnel* — application Epic Games (dev.epicgames.com) : bouton « Se connecter avec Epic Games ». Redirect URI à déclarer : `GAX_PUBLIC_URL` + `/api/integrations/epic/callback` (nécessite `GAX_PUBLIC_URL`) |
| `GAX_ARENA_DAILY_REFILL_USD` | *Optionnel* — plafond de Recharge Arena par joueur et par 24 h glissantes (défaut `1000`, en équivalent USD indicatif) |
| `GAX_WELCOME_VIDEO_4K_URL` | *Optionnel* — URL HTTPS de la vidéo de bienvenue 4K (sinon `public/media/gax-bienvenue-4k.mp4` si présent) |
| `GAX_SUPABASE_URL`, `GAX_SUPABASE_SERVICE_ROLE_KEY` | Persistance Supabase (obligatoires ensemble ; secrets, jamais dans le code) |
| `GAX_PERSISTENCE_REQUIRED=1` | Refuse de démarrer sans stockage distant |
| `GAX_PUBLIC_URL` | URL publique canonique (ex. `https://gax.onrender.com`) pour Open Graph, `canonical`, `robots.txt`, `sitemap.xml` (sinon déduite de la requête) |
| `GAX_LEGAL_NAME`, `GAX_LEGAL_DIRECTOR` | Éditeur et directeur de la publication (défauts : « Essential Network », « Florian Blanchard ») |
| `GAX_LEGAL_FORM`, `GAX_LEGAL_CAPITAL`, `GAX_LEGAL_ADDRESS`, `GAX_LEGAL_SIREN`, `GAX_LEGAL_VAT`, `GAX_LEGAL_PHONE` | Identité légale complémentaire (affichée « à compléter » tant qu'absente — aucune valeur inventée) |
| `GAX_CONTACT_EMAIL` | E-mail de contact public (défaut : `essential.network.shop@gmail.com`) |
| `GAX_LEGAL_WEBSITE` | Site de l'éditeur (défaut : `https://essential-network.fr`) |
| `GAX_HOST_NAME`, `GAX_HOST_REGION` | Hébergeur affiché (défaut : Render Services, Inc., 525 Brannan Street, Suite 300, San Francisco, CA 94107 ; région Francfort) |
| `GAX_DATA_DIR` | Dossier de la base JSON locale (défaut `./data`, ignoré par git) |
| `GAX_ADMIN_TOKEN` | *Optionnel* — secret (≥ 24 caractères) qui active l'API d'activité en direct `/api/admin/live/*` lue par le tableau de bord privé (`live/`). Absent : ces routes répondent 404 |
| `GAX_DEBUG=1` | Journalise les stacks d'erreurs 500 (développement uniquement) |
| `GAX_PROOF_MAX_MB`, `GAX_PROOF_DAILY_MAX`, `GAX_PROOF_MAX_USD` | Plafonds des preuves |

## Architecture

```
server.js              HTTP natif : API, sessions, rate-limit, SPA, SEO (robots/sitemap), 404, /healthz
lib/
  db.js                Base JSON multi-tables + snapshot Supabase
  security.js          scrypt, sessions, TOTP, rate-limit, en-têtes (CSP stricte)
  market-data.js       Flux crypto RÉEL Binance + CoinGecko (+ repli signalé)
  exclusive.js         Services exclusifs : Elite, coffre, saisons, profil, estimation
  rewards.js, defi.js, airdrop.js, engagement.js, activity.js, proofs.js, wallet.js, game-engine.js, analysis.js …
api/
  exclusive.js         /api/exclusive/*        site.js   /api/site/meta, /api/site/contact
  auth.js dashboard.js wallet.js trade.js market.js games.js rewards.js defi.js …
public/
  index.html           SEO + Open Graph (gabarit {{ORIGIN}} rempli par le serveur), manifest, favicon
  theme.css            Design system v1.0 (néon, verre dépoli, responsive, prefers-reduced-motion)
  joyfx.js             Confettis, célébrations avec gamers SVG animés, compteurs, héro canvas, transitions
  views/site.js        Landing, authentification, mentions légales, CGU, confidentialité, contact, 404
  views/exclusive.js   GAX Elite, Coffre, Saison & classement, Profil joueur + estimation
  fonts/               Inter, Space Grotesk, JetBrains Mono (OFL, servies localement)
  marketing/           Visuels (illustrations) + og-cover.png
```

## Services exclusifs (v1.0)

| Service | Endpoints | Détails |
|---|---|---|
| GAX Elite | `GET /exclusive/elite`, `POST /exclusive/elite/trial`, `POST /exclusive/elite/gems`, `POST /exclusive/elite/checkout` (410) | Essai unique 7 j, 30 j contre 1 500 gemmes gagnées en jouant, aucun paiement. Avantages : coffre quotidien 12 h, Coffre Élite, +25 % de gemmes sur les quêtes, cadre et badge |
| Coffre d'objets rares | `GET /exclusive/vault`, `POST /exclusive/vault/open` | 3 coffres (quotidien gratuit, Néon 120 💎, Élite 250 💎 réservé Elite), 20 objets, 5 raretés, probabilités publiées, tirage `crypto.randomInt` côté serveur |
| Saison & classement | `GET /exclusive/season`, `POST /exclusive/season/claim`, `GET /exclusive/leaderboard` | Saisons trimestrielles, 8 quêtes mesurées sur le journal d'événements réel, points de saison, classement des joueurs inscrits |
| Profil joueur | `GET /exclusive/profile` | Niveau, titre, 10 badges, vitrine de collection, statistiques |
| Estimation d'inventaire | `GET /exclusive/valuation` | Crypto au cours réel + valeurs virtuelles séparées, historique journalier construit uniquement à partir des consultations |
| Site public | `GET /site/meta`, `POST /site/contact`, `GET /auth/session` | Méta et mentions légales, formulaire de contact (stocké dans `contact_messages`, anti-spam), session publique |

## Espace Jeux et monnaies de jeu (v1.1)

Chaque monde GAX Arena a sa monnaie (AXR Éclats d'Axion, NXC Crédits Nexara, NTR Jetons Nitro, MYF Braises mythiques,
SNL Insignes Sentinel, ORB Cristaux d'énergie), gagnée en expédition et convertible en GAX à un taux fixe exprimé en GAX
(`lib/game-currency.js`). Un moteur de conversion unique (`createPricer`) sert `/trade/convert`, `/trade/swap`, le wallet et
l'espace Jeux : un symbole inconnu vaut 0 (plus jamais 1 $ par défaut). Les anciens soldes « <Monde> XP » sont migrés
automatiquement vers la monnaie du monde. Tout reste un solde interne **sans valeur monétaire**.

## Airdrop : vérification réelle des publications (v1.1)

Une publication n'est validée que si le serveur la retrouve **en ligne** (`lib/social-verify.js`) :
lien obligatoire, domaine exact du réseau (sous-domaines compris), lien d'une publication précise (profils et pages d'accueil refusés),
publication accessible (délai 8 s), mention de GAX (#GAX, @GAX, $GAX, lien gax), auteur cohérent avec le compte déclaré,
lien jamais réutilisé (table `social_posts`), compte social rattaché à un seul joueur.

| Réseau | Vérification |
|---|---|
| X, YouTube, TikTok, Reddit | Automatique (oEmbed public officiel) |
| Telegram (canaux publics) | Automatique (widget public `?embed=1`) |
| Instagram, Facebook | Si la publication est publique ; sinon **en attente** (revérifiée toutes les 10 min à 8 h, expirée sans points après 48 h) |
| Discord | Jamais automatique : toujours **en attente** (aucune lecture possible sans connexion) |

Une publication en attente occupe le créneau du jour mais ne rapporte **aucun point** tant qu'elle n'est pas confirmée.

## Endpoints clés

| Zone | Endpoint | Description |
|---|---|---|
| Auth | `POST /auth/signup` | Inscription (e-mail de vérification envoyé si Resend est configuré ; code renvoyé en développement local uniquement) |
| | `GET /auth/email-code`, `POST /auth/email-code/send` | État de vérification / renvoi du code par e-mail (jamais le code en production) |
| | `POST /auth/welcome-seen` | Marque la vidéo de bienvenue comme vue |
| | `POST /auth/login` | Connexion ; si 2FA active : `twoFactorRequired` |
| | `POST /auth/2fa/verify` | Validation du code TOTP |
| | `POST /auth/2fa/enable` / `confirm` / `disable` | Activation/désactivation 2FA (secret + lien otpauth) |
| | `POST /auth/reset` / `apply` | Mot de passe oublié (code par e-mail si Resend ; sinon support ; code affiché en développement local uniquement) |
| | `GET /auth/devices`, `POST /auth/devices/revoke` | Gestion des sessions/appareils |
| Dashboard | `GET /dashboard/summary` | Solde global, actifs gaming, transactions, alertes, notifications |
| Wallet | `GET /wallet`, `/wallet/networks`, `/wallet/coins` | Wallets, réseau GAX Arena, prix |
| | `POST /wallet/create` | Registre l'adresse publique (le seed reste côté client) |
| | `POST /wallet/deposit` | Recharge Arena (plafond 24 h, `429 refill_cap`) |
| | `POST /wallet/send` | Transfert instantané vers un @pseudo ou une adresse GAX |
| | `GET /wallet/history` | Historique complet |
| Games | `GET /games`, `/games/:id`, `/games/connections` | Mondes GAX Arena, fiche, mondes rejoints |
| | `POST /games/:id/connect` | Rejoindre un Monde Arena |
| | `POST /games/:id/sync` | Lancer une expédition (objets de collection + récompenses créditées) |
| | `POST /games/:id/disconnect` / `revoke` | Déconnexion / révocation des autorisations |
| Espace Jeux | `GET /games/catalog` | Tous les jeux : 6 mondes (monnaie, taux, solde, rejoint), plateformes liables (Steam, Epic, Rockstar, Wizard101), actifs cibles |
| | `POST /games/:id/convert/quote`, `POST /games/:id/convert` (201) | Devis puis conversion monnaie du monde ⇄ GAX/USDT/ETH/SOL/MATIC (0,5 % de frais, solde vérifié ; recevoir une monnaie exige d'avoir rejoint le monde) |
| Market | `GET /market`, `/market/:id`, `POST /market/:id/buy`, `POST /market/offer`, `POST /market/:id/cancel` | Marketplace entre joueurs en GAX (vendeur crédité) |
| Plateformes | `POST /integrations/steam/connect`, `GET /integrations/epic/authorize`, `GET /integrations/epic/callback` | Steam Web API (URL de profil, identifiant ou SteamID64) ; OAuth2 Epic en 1 clic |
| Trading réel | `GET /trade/top?limit` | Top 250 mondial (Binance + CoinGecko, repli sim) |
| | `GET /trade/global` | Stats globales CoinGecko (mcap, volume, dominances) |
| | `GET /trade/klines?symbol&interval&limit` | Bougies OHLCV (Binance, repli sim) |
| | `GET /trade/depth?symbol` | Carnet de profondeur (Binance, repli sim) |
| | `GET /trade/trades?symbol` | Dernières exécutions (Binance) |
| | `GET /trade/status` | Mode des flux : live / replay / offline |
| | `GET /trade/coin-img/:id` | Icône officielle (cache serveur, CSP-safe) |
| | `GET /trade/prices` | 24 quotes réelles + GAX (virtuel) — ticker UI |
| | `POST /trade/convert`, `POST /trade/swap` | Conversion/swap (mode entraînement, cours réel si connu) |
| | `POST /trade/orders`, `GET /trade/orders`, `.../cancel`, `GET /trade/history` | Ordres limites (exécutés au cours réel si l'actif y figure) |
| Profil | `GET/PATCH /profile`, `POST /profile/change-password`, `POST /profile/verify-email` | Paramètres |
| Notifications | `GET /notifications`, `POST /notifications/read` | Boîte de réception |
| Airdrop | `GET /airdrops`, `/airdrops/summary`, `/airdrops/:id` | Campagnes, résumé, fiche |
| | `POST /airdrops/:id/claim` (201), `POST /airdrops` (201) | Réclamer / créer (plafonds) |
| Engagement social | `GET /engagement` | Hub Genesis : 8 réseaux + post du jour + fairplay + paliers + classement (revérifie les publications en attente) |
| | `POST /engagement/verify` (201 vérifiée / 202 en attente) | Lien de publication **obligatoire**, vérifié en ligne côté serveur (voir ci-dessous) |
| | `POST /engagement/recheck` | « Revérifier maintenant » les publications en attente |
| | `POST /engagement/claim-tier/:n` (201) | Réclamer un palier de points atteint |
| Activité & rétention | `GET /activity` | État de décote : règle, GAX total, jours d'inactivité, scénarios ; appliquée la décote différée (tx `inactivity_decay`) |
| | `POST /activity/simulate-inactivity` (201) | Outil de développement (404 en production) |
| Analyse marché | `GET /analysis` | Vue d'ensemble : régime risk-on/off, 8 secteurs + overlays, 8 événements géo, méthode, 4 suggestions, top 250 scoré |
| | `GET /analysis/asset/:sym` | Fiche détaillée : score décomposé par pilier + bougies 4 h + événements du secteur (404 si inconnu) |

## Sécurité (implémenté)

- **Mots de passe** : `scrypt` + sel 16 octets, comparaison en temps constant. Jamais stockés en clair.
- **2FA TOTP** : implémentation RFC 6238 (HMAC-SHA1, fenêtre ±1), provisioning via un lien `otpauth://` et le secret affiché (pas de QR code tant qu'un encodeur QR standard n'est pas intégré).
- **Sessions** : jetons aléatoires 192 bits, HttpOnly, SameSite=Lax, TTL 7 j, révocables, purge périodique.
- **Wallet non-custodial** : le seed et les clés privées sont générés **côté navigateur** ; le serveur ne stocke que les adresses publiques (`keyStored: false`). Aucune clé dans les logs, ni dans l'API, ni dans l'admin.
- **Jeux** : aucun mot de passe gaming demandé ; aucune automatisation interdite (bot/scraping) ; seules les intégrations `officialApi: true` autorisent la synchro automatique — les Mondes GAX Arena sont des jeux internes à GAX.
- **HTTP** : CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **Anti-abus** : rate limiting par IP (60 req/min), validation et assainissement des entrées, tailles de corps plafonnées.


## Déploiement Render

1. Créer la table Supabase (voir `GUIDE DEPLOY RENDER.txt`).
2. Render → **New → Blueprint** → dépôt `gax` (le fichier `render.yaml` est lu automatiquement).
3. Renseigner `GAX_SUPABASE_URL`, `GAX_SUPABASE_SERVICE_ROLE_KEY` (secrets) puis, une fois l'URL connue,
   `GAX_PUBLIC_URL` et les mentions légales (`GAX_LEGAL_*`, `GAX_CONTACT_EMAIL`).
4. Vérifier `https://<service>.onrender.com/healthz` → `{"ok":true,"edition":"officielle"}`.

## Activité en direct et tableau de bord privé

- **Journal d'activité** (`lib/live.js`) : bus en mémoire (anneau de 2000 événements, 24 h reconstruites au démarrage depuis la table `events`). Chaque action notable est journalisée : vues de page, inscription, connexion/échec/déconnexion, coffre, conversion, swap/ordres, transfert, recharge, marketplace, airdrop soumis/validé/en attente/refusé/expiré, Elite, saison, liaison de plateforme, erreurs 5xx.
- **Présence** (`public/presence.js`) : pulsation anonyme toutes les 20 s (identifiant de session aléatoire, vue, appareil). « En ligne » = vu dans les 60 dernières secondes ; rien n'est persisté.
- **Données masquées** : jamais de mot de passe, jeton, IP ni e-mail complet (`f***@gmail.com`).
- **Analytique détaillée** (`lib/analytics.js`) : historique persistant et borné dans la table `analytics` (sauvegardée avec le snapshot Supabase `gax_state`, écrite toutes les 60 s et à l'arrêt) — journal compact de 4000 événements, 1500 sessions, agrégats horaires 35 jours, fiches pseudonymes, tout purgé à 90 jours. Identifiants pseudonymes HMAC (`u_…` joueur, `v_…` visiteur, sel aléatoire), aucune IP, pays estimé (en-tête CDN ou langue du navigateur, agrégé), robots exclus. Au premier démarrage, l'historique réel existant (comptes + table `events`, 90 jours) est repris.
  Mesures : en ligne/pic, DAU/WAU/MAU, sessions (durée, rebond, pages/session), temps par page, sources/UTM, appareils/navigateurs/OS, pays/langues, entonnoir visite → page d'inscription → compte → vidéo de bienvenue → première action, cohortes J1/J7/J30, volumes en unités de Solde GAX (conversions, swaps, transferts, ventes Marketplace), airdrops par réseau, santé de l'API (taux d'erreur, p50/p95/p99, persistance, uptime). Périodes direct/1h/24h/7j/30j avec comparaison à la période précédente, filtres type/page/appareil/joueur-visiteur/recherche, export CSV.
- **API admin** (`Authorization: Bearer GAX_ADMIN_TOKEN`, comparaison à temps constant, **404** sans le bon token, aucun CORS) : `GET /api/admin/live/snapshot`, `GET /api/admin/live/stream` (SSE, keep-alive 15 s), `POST /api/admin/live/ticket` (ticket SSE à usage unique, 60 s), `GET /api/admin/live/analytics?range=&type=&view=&device=&who=&q=`, `GET /api/admin/live/user?key=u_…`, `GET /api/admin/live/export?kind=events|sessions` (CSV).
- **Tableau de bord** (GAX Live v2 : navigation Vue d'ensemble, Temps réel, Audience, Acquisition, Entonnoir, Rétention, Économie, Marketplace, Airdrops, Utilisateurs, Santé ; graphiques SVG animés sans CDN, infobulles, tiroirs de détail, tableaux triables) : service séparé dans `live/` (zéro dépendance), accessible uniquement après connexion côté serveur (cookie de session signé `__Host-`, HttpOnly, Secure, SameSite=Strict ; verrouillage progressif), HTTPS forcé, HSTS, CSP stricte, `X-Frame-Options: DENY`, noindex. Le navigateur ne parle qu'à ce service, qui interroge GAX côté serveur. Déploiement : voir `GUIDE DEPLOY RENDER.txt`.

## Avant d'encaisser de l'argent réel

- **Paiements** : GAX n'encaisse rien aujourd'hui (Elite gratuit). Un abonnement payant demanderait Stripe Checkout + webhooks.
- **E-mails transactionnels** : renseigner `GAX_RESEND_API_KEY` et `GAX_MAIL_FROM` (domaine vérifié chez Resend).
- **QR code 2FA** : intégrer un encodeur QR standard (aujourd'hui lien `otpauth://` + secret).
- **Crypto réelle** : toute conservation ou échange réel de crypto-actifs pour le public en France/UE relève de
  MiCA (agrément CASP auprès de l'AMF) — c'est pourquoi GAX reste en valeurs virtuelles.
- **Base de données** : le snapshot JSON convient à une instance ; passer à PostgreSQL pour monter en charge.
- **Mentions légales** : compléter l'adresse, la forme juridique et le SIREN de l'éditeur dès l'immatriculation (variables `GAX_LEGAL_*`).
