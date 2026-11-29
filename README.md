# GAX — Gaming Asset Exchange

**ONE GAMING WORLD. ONE WALLET. ONE ECONOMY.**

GAX est une plateforme de gestion d'actifs gaming : elle connecte l'économie numérique de jeux
video compatibles, unifie un wallet Web3 (non-custodial) et met en place une marketplace.
Ce depot contient une **application complete et utilisable** (API + frontend premium + base
de donnees), construite sans aucune dependance externe (Node.js natif uniquement).

> ⚠️ **MODE DEMONSTRATION** — les transactions on-chain, la synchronisation de jeux et les e-mails
> restent **simules** et clairement marques `demo: true` partout (UI + API). Le GAX (token interne)
> est aussi simule. **Les prix, graphiques et carnets du marche mondial sont en revanche REELS**
> (flux publics Binance + CoinGecko), avec repli simule clairement identifie quand les reseaux
> publics sont indisponibles. Aucune clee privee reelle n'est geree, aucune transaction reelle
> n'est jamais executee. L'architecture est prete pour des integractions complétes.

---

## Démarrage

```bash
# Aucun npm install requis (zéro dependance)
node server.js
# Interface : http://localhost:4399
# Health    : http://localhost:4399/healthz
```

Variables d'environnement :
- `PORT` (defaut `4399`)
- `GAX_DATA_DIR` (defaut `./data` — base JSON persistante)
- `GAX_DEBUG=1` — journalise les stacks d'erreurs 500 (developpement uniquement)
- `GAX_PROOF_MAX_MB` (defaut `4`), `GAX_PROOF_DAILY_MAX` (defaut `10`), `GAX_PROOF_MAX_USD` (defaut `1000`) — plafonds des preuves

Tests :
```bash
node test/api.test.js   # 61 tests de bout en bout
```

## Flux de données crypto en temps réel (Phase 3)

`lib/market-data.js` (`RealMarketFeed`) consomme deux API publiques sans clé :

- **Binance Spot** — tickers 24 h (3 700+ paires, top 100 par volume), bougies OHLCV
  (`/klines`), carnet de profondeur (`/depth`), dernières exécutions (`/trades`).
- **CoinGecko** — top 100 mondial par capitalisation (icônes officielles, sparklines 7 j,
  variations 24 h/7 j), statistiques globales (mcap totale, volume, dominances).

Rafraîchissement en arrière-plan (Binance 60 s, CoinGecko 15 min), cache mémoire + disque
(`data/market_cache.json`), modes `live` / `replay` / `offline` annoncés dans chaque réponse
(les prix simulés en repli sont toujours marqués `demo: true`). Les icônes sont mises en
cache côté serveur puis servies localement (`/api/trade/coin-img/:id`) — compatible CSP.
Le moteur d'ordres limites utilise le cours réel quand l'actif est connu (sinon le GAX simulé).

```
gax/
├── server.js            HTTP natif : router, sessions, rate-limit, static SPA
├── lib/
│   ├── db.js            Base de donnees JSON multi-tables, ecritures atomiques
│   ├── security.js      scrypt (mots de passe), sessions, TOTP (RFC 6238), rate-limit, CSRF-like
│   ├── game-engine.js   Moteur d'integration universel (adaptateurs de jeux)
│   ├── wallet.js        Wallet non-custodial (demo) — adresses uniquement cote serveur
│   ├── market-data.js   Flux crypto REEL (Binance + CoinGecko) + repli simule honnete
│   ├── services.js      Moteur de prix + ordres limites (cours reel si actif connu)
│   ├── seed.js          Jeu bibliotheque + marche + prix de reference
│   └── util.js
├── api/
│   ├── router.js        Mini-framework HTTP (routes, HttpError, lecture body)
│   ├── auth.js          signup / login / 2FA / reset / logout / appareils
│   ├── dashboard.js     aggregation portefeuille (prix reels) + notifications + profil
│   ├── wallet.js        wallets / deposes / envois / historique / reseaux (valorisation reel)
│   ├── games.js         bibliotheque / recherche / connect / sync / revoke
│   ├── market.js        marche (achat / vente simules)
│   └── trade.js         top 100 / klines / depth / trades / global / status / swap / ordres
├── public/
│   ├── index.html       SPA (hash router)
│   ├── app.js           Vues : landing, auth, dashboard, wallet, crypto, games, market, ...
│   ├── charts3.js       Graphiques pro (bougies/volume/MA/crosshair) + animations 3D
│   ├── views/           trade.js (bougies + carnet), market.js (marche mondial), defi, rewards
│   └── styles.css / styles2.css / styles3.css   Design system + animations 3D
├── data/                Persistance JSON (creee a l'exécution, + market_cache)
└── test/api.test.js     Suite de tests API (serveur eféfacé sur port aleatoire)
```

## Endpoints clés

| Zone | Endpoint | Description |
|---|---|---|
| Auth | `POST /auth/signup` | Inscription (retourne code de vérification e-mail démo) |
| | `POST /auth/login` | Connexion ; si 2FA active : `twoFactorRequired` |
| | `POST /auth/2fa/verify` | Validation du code TOTP |
| | `POST /auth/2fa/enable` / `confirm` / `disable` | Activation/désactivation 2FA (secret + QR démo) |
| | `POST /auth/reset` / `apply` | Mot de passe oublié (code démo à l'écran) |
| | `GET /auth/devices`, `POST /auth/devices/revoke` | Gestion des sessions/appareils |
| Dashboard | `GET /dashboard/summary` | Solde global, actifs gaming, transactions, alertes, notifications |
| Wallet | `GET /wallet`, `/wallet/networks`, `/wallet/coins` | Wallets, réseaux (démo), prix |
| | `POST /wallet/create` | Registre l'adresse publique (le seed reste côté client) |
| | `POST /wallet/deposit` / `send` | Déposit/envoi simules (statut pending ou confirmed) |
| | `GET /wallet/history` | Historique complet |
| Games | `GET /games`, `/games/:id`, `/games/connections` | Bibliographie, fiche, connexions |
| | `POST /games/:id/connect` | OAuth simule ou suivi manuel — **jamais de mot de passe de jeu** |
| | `POST /games/:id/sync` | Synchronisation (données démo déterministes) + récompenses créditées |
| | `POST /games/:id/disconnect` / `revoke` | Déconnexion / révocation des autorisations |
| Market | `GET /market`, `/market/:id`, `POST /market/:id/buy`, `POST /market/offer` | Marché (démo) |
| Trading réel | `GET /trade/top?limit` | Top 250 mondial (Binance + CoinGecko, repli sim) |
| | `GET /trade/global` | Stats globales CoinGecko (mcap, volume, dominances) |
| | `GET /trade/klines?symbol&interval&limit` | Bougies OHLCV (Binance, repli sim) |
| | `GET /trade/depth?symbol` | Carnet de profondeur (Binance, repli sim) |
| | `GET /trade/trades?symbol` | Dernières exécutions (Binance) |
| | `GET /trade/status` | Mode des flux : live / replay / offline |
| | `GET /trade/coin-img/:id` | Icône officielle (cache serveur, CSP-safe) |
| | `GET /trade/prices` | 24 quotes réelles + GAX (démo) — ticker UI |
| | `POST /trade/convert`, `POST /trade/swap` | Conversion/swap (démo, cours réel si connu) |
| | `POST /trade/orders`, `GET /trade/orders`, `.../cancel`, `GET /trade/history` | Ordres limites (exécutés au cours réel si l'actif y figure) |
| Profil | `GET/PATCH /profile`, `POST /profile/change-password`, `POST /profile/verify-email` | Paramètres |
| Notifications | `GET /notifications`, `POST /notifications/read` | Boîte de réception |
| Airdrop | `GET /airdrops`, `/airdrops/summary`, `/airdrops/:id` | Campagnes, résumé, fiche |
| | `POST /airdrops/:id/claim` (201), `POST /airdrops` (201) | Réclamer / créer (plafonds) |
| Engagement social | `GET /engagement` | Hub GXC : réseaux + post du jour + fairplay + paliers + classement |
| | `POST /engagement/verify` (201) | Déclarer une publication (fairplay : domaine, 1/jour, plafond 5) |
| | `POST /engagement/claim-tier/:n` (201) | Réclamer un palier de points atteint |
| Activité & rétention | `GET /activity` | État de décote : règle, GAX total, jours d'inactivité, scénarios ; appliquée la décote différée (tx `inactivity_decay`) |
| | `POST /activity/simulate-inactivity` (201) | (démo) Remonter l'ancre d'activité de N jours pour tester la décote |
| Analyse marché | `GET /analysis` | Vue d'ensemble : régime risk-on/off, 8 secteurs + overlays, 8 événements géo, méthode, 4 suggestions, top 250 scoré |
| | `GET /analysis/asset/:sym` | Fiche détaillée : score décomposé par pilier + bougies 4 h + événements du secteur (404 si inconnu) |

## Sécurité (implémenté)

- **Mots de passe** : `scrypt` + sel 16 octets, comparaison en temps constant. Jamais stockés en clair.
- **2FA TOTP** : implémentation RFC 6238 (HMAC-SHA1, fenêtre ±1), provisioning via `otpauth://` + QR (SVG démo).
- **Sessions** : jetons aléatoires 192 bits, HttpOnly, SameSite=Lax, TTL 7 j, révocables, purge périodique.
- **Wallet non-custodial** : le seed et les clés privées sont générés **côté navigateur** ; le serveur ne stocke que les adresses publiques (`keyStored: false`). Aucune clé dans les logs, ni dans l'API, ni dans l'admin.
- **Jeux** : aucun mot de passe gaming demandé ; aucune automatisation interdite (bot/scraping) ; seules les intégrations `officialApi: true` autorisent la synchro automatique — toutes sont en mode démo par défaut.
- **HTTP** : CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **Anti-abus** : rate limiting par IP (60 req/min), validation et assainissement des entrées, tailles de corps plafonnées.

## Moteur d'intégration de jeux (extensible)

Chaque jeu est porté par un **adaptateur** implementant une interface standard
(`auth, sync, inventory, rewards, assets, metadata, valuation, export, verification, notifications`).
Ajouter un jeu = ajouter une fiche + un adaptateur, sans toucher au reste de GAX.
`lib/game-engine.js` documente l'interface ; les jeux de démo sont deterministes (pas de valeurs aleatoires entre deux synchro du meme compte).

## Connexions aux plateformes de jeux (Phase 4)

`lib/real-integrations.js` (`RealIntegrations`) relie GAX aux plateformes réelles,
au niveau techniquement possible, **sans jamais demander un mot de passe de jeu** :

- **Steam — API officielle réelle** : l'utilisateur fournit sa clé Web API Steam
  (gratuite, `steamcommunity.com/dev/apikey`) + son SteamID64. GAX appelle en direct
  `GetPlayerSummaries` (profil) puis `GetOwnedGames` (bibliothèque réelle : nombre de
  jeux, heures de jeu, icônes). Rate-limit 1 appel / 2 s par clé. Clé invalide ⇒
  rejet propre.
- **Epic Games — OAuth2 réel** : l'utilisateur fournit le `client_id` / `client_secret`
  de sa propre application Epic + le code d'autorisation. GAX échange le code contre un
  token sur l'endpoint officiel Epic puis lit les entitlements de l'account.
- **Rockstar Games — liaison manuelle** : aucune API publique n'existe. GAX n'en
  invente pas une : liaison déclarative (pseudonyme Social Club), aucun scraping,
  aucune donnée lue ni envoyée.
- **Wizard101 — liaison manuelle** : idem, déclaration de pseudo de royaume.

Endpoints : `GET /integrations` (état des 4 plateformes), `POST /integrations/steam/connect`,
`GET/POST /integrations/steam/library|refresh`, `POST /integrations/epic/connect`,
`POST /integrations/{rockstar|wizard}/link`, `POST /integrations/:platform/disconnect`,
`GET /integrations/:platform`, `GET /integrations/steam/img/:appid` (proxy CSP-safe).

## Preuves de trésorerie & conversion en GAX (Phase 5)

Pour les plateformes SANS API publique (Rockstar, Wizard101, ou tout autre jeu),
GAX propose une **preuve concrète par capture d'écran** de la trésorerie en jeu :

- **Dépôt** : l'utilisateur téléverse une capture (PNG/JPEG/GIF/WebP, vérifiée par
  **signature binaire** — l'extension n'est pas trustée), déclare la quantité de
  monnaie du jeu et sa valeur USD estimée.
- **Intégrité** : le fichier est **haché (SHA-256)** au dépôt ; chaque re-lecture
  re-vérifie le hash (statut `ok` / `tampered` / `missing`) — détection de toute
  modification a posteriori.
- **Conversion en GAX** : `GAX = valeur USD / cours GAX courant`, créditée dans le
  wallet comme transaction `proof_conversion`, entièrement tracée (preuve,
  événement, notification). C'est une **accréditation de démo** (GAX interne) :
  en production, une revue humaine précéderait tout crédit réel.
- **Plafonds anti-abus** : 10 preuves/jour et 1 000 USD/preuve par défaut
  (`GAX_PROOF_DAILY_MAX`, `GAX_PROOF_MAX_USD`), taille max 4 Mo (`GAX_PROOF_MAX_MB`).
- **Sécurité des fichiers** : noms générés côté serveur (aucun champ utilisateur
  dans le chemin), possession stricte (une preuve n'est lisible/convertible que par
  son déposant), image servie `no-store`.

Endpoints : `GET /proofs/summary`, `GET /proofs`, `POST /proofs`,
`GET /proofs/:id/img`, `POST /proofs/:id/convert`, `POST /proofs/:id/cancel`.

## Durcissement sécurité (Phase 5)

- **CSP resserrée** : `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `upgrade-insecure-requests`.
- **Isolement cross-origin** : `Cross-Origin-Opener-Policy` + `Cross-Origin-Resource-Policy`
  (`same-origin`) ; `Permissions-Policy` étendu (geolocation, payment, usb désactivés).
- **HSTS** : émis uniquement si le service est servi en HTTPS (`X-Forwarded-Proto`),
  `max-age=63072000; includeSubDomains; preload`.
- **Cookie de session** : `Secure` de façon conditionnelle (HTTPS), via un helper unique
  `sessionCookie()` (plus de duplication d'attributs dans les routes).

## Mega Airdrop GXC & engagement social (Phase 7)

Campagne d'ultra-large distribution **« Mega Airdrop GXC — Genesis »** (pool
100 000 GAX, 500 parts de 200 GAX + 100 gemmes) qui récompense la
participation **quotidienne et fairplay** à la communauté avant le lancement
du token GXC. Les points d'engagement social sont la clé d'accès et le
multiplicateur : plus un membre publie régulièrement et de bonne foi, plus il
grimpe au classement et amplifie sa part.

- **7 réseaux sociaux** (X/Twitter, Facebook, Instagram, YouTube, TikTok,
  Discord, Reddit) : chaque carte expose le **lien de publication pré-rempli**
  (intent X, sharer Facebook, submit Reddit, upload YouTube/TikTok…) et le
  **texte du post du jour** (10 publications tournantes) à copier-coller,
  avec hashtags `#GAX #GXC #MegaAirdrop`.
- **Publication automatique assistée** : l'utilisateur publie 1 fois/jour sur
  chaque réseau, puis **vérifie** la publication dans GAX (lien de sa pub
  collé : +10 pts, sans lien : +5 pts).
- **Fairplay vérifié côté serveur** : le lien fourni doit matcher le
  **domaine du réseau déclaré** (un post X ne compte pas pour Facebook —
  `url_mismatch` 400), **1 post par réseau par jour** (`same_day` 409),
  plafond global de **5 publications vérifiées/jour** (la qualité prime sur
  la quantité, anti-spam `day_cap` 429). Bienveillance : règles d'or
  affichées, aucun bot ni contenu toxique.
- **Bonus de série** : +2 pts × jours consécutifs (plafonné à 7) sur le
  premier post du jour.
- **Paliers de récompenses** (6 tiers : Initié → Gardien GXC, seuils
  20 / 100 / 250 / 500 / 1000 / 2500 pts) réclamables une seule fois chacun.
- **Critère `minPoints`** : la campagne Mega est réclamable **uniquement** si
  l'utilisateur a ≥ 20 points d'engagement (critère évalué côté serveur,
  `not_eligible` 403 sinon) ; le critère est aussi exposé à la création de
  campagne.
- **Classement communautaire** : top 10 des points des 7 derniers jours
  (public, affiché dans le hub).
- **Sécurité** : toutes les routes `/engagement` sont authentifiées ; les
  points/paliers sont stockés sur l'utilisateur avec ré-évaluation
  idempotente ; les récompenses passent par `rewards.grant` (wallet tracé).

Endpoints : `GET /engagement` (hub : réseaux + post du jour + fairplay + mes
stats/paliers/classement), `POST /engagement/verify` (déclarer une
publication), `POST /engagement/claim-tier/:n` (réclamer un palier atteint).

## Preuves expliquées, retrait suspendu & décote d'inactivité (Phase 8)

- **Espace Preuves & Conversion — rendu explicatif** : le bug racine était
  `index.html` qui chargeait `/views/proofs` (sans `.js`) → le navigateur
  recevait le fallback SPA et `viewProofs` restait undefined (espace blanc /
  non fonctionnel). Corrigé en `/views/proofs.js`. La vue documente désormais
  les deux régimes : (a) **aujourd'hui (démo)** : 4 étapes — capture de
  trésorerie en jeu → dépôt (plafonds, SHA-256) → intégrité re-vérifiée →
  conversion GAX interne tracée ; (b) **au lancement du GXC (flux réel)** :
  revue humaine → allocation de tokens GXC + lock/vesting → retrait post-TGE
  via réseau Web3.
- **Retrait retiré du wallet** : la carte « Envoyer » (retrait démo) est
  remplacée par une carte **« Retrait GXC — NON DISPONIBLE »** : le token
  GXC n'a ni réseau ni TGE, donc aucun retrait on-chain avant le lancement —
  on peut en revanche commencer à **gagner** du GAX/GXC dans l'app (airdrop
  Mega, engagement social, paliers, minage). Les endpoints `POST /wallet/send`
  restent en API (compat tests) mais ne sont plus exposés dans l'UI.
- **Système de décote d'inactivité (rétention des gains)** : `lib/activity.js`
  (ActivityService). Toute requête authentifiée rafraîchit l'horodatage
  `lastActivityAt` (throttlé 30 min). Après **24 h d'absence**, 2 % du GAX
  s'érode par jour d'inactivité (**plafond 30 %**). La décote est appliquée de
  façon **différée** au premier retour (dashboard / `GET /activity`) : prélèvement
  sur les soldes GAX, transaction wallet `inactivity_decay` (sortante, confirmée),
  notification, puis **remise à zéro du compteur**. Toute activité réelle
  annule la décote : les gains restent réservés aux membres actifs, fairplay et
  réguliers. `POST /activity/simulate-inactivity` (démo) remonte l'ancre de N
  jours pour tester le mécanisme sans attendre.

  `GET /activity` expose : règle (2 %/j, max 30 %), GAX total, jours
  d'inactivité, scénarios hypothétiques (3/7/14/30 j) et dernière décote.

Endpoints : `GET /activity`, `POST /activity/simulate-inactivity`.

## Marché mondial ultra-détaillé : centre d'analyse objectif (Phase 9)

L'espace **Marché mondial** devient un centre d'analyse : 250 actifs scorés,
suggestions objectives et surcouche géopolitique/macro.

- **Couverture élargie** : le flux CoinGecko passe du top 100 au **top 250**,
  avec nouveaux champs (variation 30 j, ATH + écart ATH, offre circulaente) ;
  les API `/trade/top` et la recherche acceptent 250.
- **Moteur d'analyse objectif (`lib/analysis.js`)** : chaque actif reçoit un
  **score 0–100** calculé de façon 100 % transparente sur 5 piliers pondérés
  fixes — momentum (30), qualité (25), liquidité (15), stabilité (15),
  opportunité (15) — chaque pilier noté 0–1, pondéré et décomposé (UI :
  barres par pilier). La méthode, la formule et le disclaimer sont exposés
  dans l'UI (`details` repliable).
- **4 suggestions automatiques** : *opportunités relatives* (retard 30 j +
  potentiel), *momentum fort*, *à surveiller* (45–70), *à éviter* (< 45) —
  chaque suggestion pointe ses **raisons chiffrées** (jamais de conseil
  subjectif).
- **Surcouche géopolitique curatée** : 8 événements macro/géo (Fed, ETF,
  énergie, tensions, sanctions, régulation, cycle IA, élections) avec
  **sentiment par secteur** ; 8 secteurs classés (Majeurs, L1, L2, DeFi,
  Oracles & Infra, Gaming/Meme/RWA, Stables, Autres) avec **overlay net
  (−30…+30)** qui module le pilier « opportunité ». Le qualitatif (géopolitique)
  reste explicitement séparé du quantitatif (prix/volumes réels).
- **Régime objectif risk-on / risk-off / neutre** : calculé sur les données
  réelles (mcap globale 24 h, majeurs 24 h, BTC/ETH 7 j, dominance BTC) —
  score −100…+100 avec facteurs explicites ; `indéterminé` si hors-ligne.
- **Fiche détaillée** par actif (clique sur une ligne) : bougies 4 h
  (Binance), décomposition du score par pilier, signal objectif, drapeaux
  (⚑ surchauffe, retard de marché, liquidité, près de l'ATH, volatilité),
  et événements géopolitiques du secteur.

Endpoints : `GET /analysis` (vue d'ensemble : régime, secteurs, événements,
méthode, 4 suggestions, top 250 scoré), `GET /analysis/asset/:sym` (fiche).
`POST /activity/simulate-inactivity` (201) et `GET /activity` restent
disponibles (Phase 8).

## Marketing : preuve sociale ultra-réaliste (Phase 10)

L'interface est revisitée avec des visuels marketing **ultra-réalistes**
(personnes heureuses utilisant l'application) générés par IA, intégrés à
travers l'app pour un rendu bien plus commercial :

- **3 visuels** dans `public/marketing/` (servis statiquement, `no-cache`
  off, cache 1 h) :
  - `happy-gamer.png` — gamer ravi tenant son téléphone (dashboard vert) ;
  - `team-dashboard.png` — équipe de joueurs devant un écran d'analyse ;
  - `web3-gamer.png` — jeune femme ravie avec sa tablette Web3.
- **Landing** (`#/`) : bandeau marketing sous le héro (« Une communauté qui
  grandit chaque jour » + CTA Rejoindre / Découvrir la communauté) + nouvelle
  section **« Ils ont déjà adopté GAX »** (3 cartes de preuve sociale : photo
  + citation + auteur, tilt 3D au survol).
- **Tableau de bord** : bandeau marketing « Fais partie d'une communauté qui
  gagne » (photo équipe + CTA vers l'Airdrop et les Récompenses).
- **Airdrop** : l'héro remplace l'icône 🪂 par le visuel `web3-gamer.png`
  (photo de membre réelle) + texte communauté (badge COMMUNAUTÉ).
- Styles : `.mk-banner` (photo + dégradé + copie + CTA), `.mk-grid` /
  `.mk-card` (cartes photo + citation + hover zoom), respect
  `prefers-reduced-motion`.

Ces visuels sont de la preuve sociale marketing (citations fictives de
démo) : ils ne représentent pas des utilisateurs réels et aucune donnée
personnelle n'est utilisée.

## Refonte visuelle néon premium (Phase 11)

L'interface a été revisitée **traits pour traits** selon la direction
artistique des maquettes de référence (sombre profond indigo, néons
violet/cyan/magenta, cartes glassy arrondies, grands chiffres, CTA jaunes,
orbes 3D flottantes) :

- **Couche thème `public/styles4.css`** (chargée en dernier, surcharge pure
  : le layout, le markup et le JS sont intouchés) :
  - palette néon (fond indigo `#05030d`, violet `#8b5cf6`, cyan `#22d3ee`,
    magenta `#e254ff`, jaune CTA `#ffd11a`) ;
  - fond multi-dégradés + **orbes 3D coniques flottantes** (décoratif,
    `prefers-reduced-motion` respecté) ;
  - sidebar à items pill (actif en dégradé violet + glow), panneaux/cartes
    glassy arrondis 20px avec halo néon ;
  - KPI aux **grands chiffres** (1,7 rem, 800) et labels petits gris,
    valeurs lueuses (accent/cyan/gold) ;
  - boutons : primaire = dégradé violet→magenta + glow, ghost = outline
    néon, classe `gold` = jaune style CTA de maquette ;
  - chips/badges en pills, inputs sombres focus violets, tableaux aux
    lignes néon douces, scrollbar violette.
- **Versionnement** : `?v=16` sur tous les assets (`index.html`), le
  rafraîchissement force la charge du thème.

Le thème est 100 % cosmétique : aucune donnée, logique, endpoint ou test
n'est modifié.

## Mise en ligne sur internet (Phase 13)

L'application est prête pour le cloud : le port et le dossier de données se
lisent via variables d'environnement (`PORT`, `GAX_DATA_DIR`), il n'y a
aucune dépendance npm, et le cookie de session passe automatiquement en
`Secure` quand la requête arrive en HTTPS (détection `X-Forwarded-Proto`).

### A) Accès public immédiat (tunnel gratuit, sans compte)

Le plus rapide pour montrer l'application depuis ta machine :

1. Double-cliquer **`GAX Public.bat`** (dans le dossier `GAX App`).
2. La fenêtre affiche une URL du type
   `https://quelque-chose.trycloudflare.com` (également écrite dans
   `URL PUBLIQUE.txt`).
3. Cette URL est publique : n'importe qui, sur n'importe quel appareil,
   peut y accéder avec un navigateur. Aucune installation, aucun compte.
4. Le lien reste valide **tant que la fenêtre est ouverte et la machine
   allumée**. Pour l'arrêter : **`GAX Private.bat`**.

Détails techniques : le tunnel utilise `cloudflared` (déjà installé sur
cette machine ; sinon le .bat le télécharge automatiquement dans `tools/`).
Le serveur local tourne sur le port 4399 et le tunnel le rebat en HTTPS.
Les données restent dans `GAX App/data/` (la base JSON locale).

### B) Hébergement permanent gratuit (Render.com)

Pour une URL permanente qui tourne 24h/24, sans ta machine :

1. **Compte GitHub** : créer un dépôt (ex. `gax`) et pousser les fichiers
   du dossier `GAX App` (`.gitignore` fourni : `data/`, `*.log`, `.work/`).
2. **Compte Render** (gratuit) : *New → Blueprint* et pointer le dépôt.
   Le fichier **`render.yaml`** fourni configure tout :
   - service Node (port 5000 auto-assigné via `PORT`) ;
   - **disque persistent** monté sur `/var/gax-data` (les données
     survivent aux redémarrages) + variable `GAX_DATA_DIR` ;
   - `healthCheckPath: /healthz` (le service n'est marqué actif qu'une
     fois le serveur qui répond).
3. Après le déploiement (~1 min), Render attribue une URL
   `https://gax-gaming-asset-exchange.onrender.com`.
4. Pour changer le nom d'URL : *Settings → Custom Domains* (ou renommer
   le service dans le blueprint).

Notes : le plan gratuit de Render met le service en veille après ~15 min
sans visite (le premier chargement peut prendre quelques secondes) ; les
données du disque persistent entre les veilles. Pour un vrai service
24h/24, il suffit de mettre le service en `Always On` (payant).

### Ce qui reste à faire avant une vraie production

- **Nom de domaine** + HTTPS sur le domaine propre (Render le gère
  nativement) ;
- **Base de données SQL** à la place du JSON persistant pour les écritures
  simultanées ;
- **Emails réels** (vérification compte, reset) ;
- **Authentification 2FA** : la TOTP est déjà implémentée, brancher un
  vrai flux (code par e-mail/app) ;
- **Ratios de frais / limites** : les plafonds anti-abus sont déjà en
  place (50 Mo body, rate-limit 60 req/min par IP) ;
- **Monitoring** : le `/healthz` existe déjà pour sonde.

## Ce qui est REAL et ce qui est DEMO

| Fonction | Etat |
|---|---|
| Comptes, sessions, 2FA TOTP, reset mdp | **Real** (chiffrement & logique reel ; envoi e-mail simule) |
| Base de donnees persistante (JSON atomique) | **Real** |
| Dashboard agregé, notifications, historique | **Real** (donnees internes a la plateforme) |
| Wallet : creation, soldes, historique | **Real** (gestion locale) — **non-custodial simule** : seed genere cote client, pas de broadcast on-chain |
| **Prix & graphiques du marche mondial** | **REAL** (Binance + CoinGecko : top 100, bougies, carnet, executions, stats globales) — repli simule clairement marque quand les reseaux publics sont indisponibles |
| **Valorisation du portefeuille** | **REAL** : les soldes sont re-evaluees aux cours reels courants |
| Ordres limites | **Hybride** : execute au cours reel si l'actif est sur Binance/CG, sinon moteur GAX simule ; la transaction elle-meme reste une demo |
| Preuves par capture d'ecran + conversion GAX | **Hybride** : hachage SHA-256, integration re-verifiee, plafonds et tracabilite = reel ; le credit GAX est une accreditation de **demo** (revue humaine attendue en production) |
| Decote d'inactivite (reduction des gains) | **Hybride** : mecanisme de reduction et de suivi reel (traçé en wallet), montants en GAX **demo** |
| Moteur d'analyse marché (scores 0-100, suggestions, régime) | **REAL (calcul)** : scores et régime calculés sur prix/volumes **réels** (Binance+CoinGecko) ; pondérations fixes et transparentes |
| Surcouche géopolitique / macro | **DÉMO curatée** : événements + sentiments par secteur curatés (qualitatif), clairement séparés des données chiffrées — à faire vivre par un modérateur en production |
| Connexions plateformes (Steam/Epic) | **REAL** (API Steam officielle + OAuth2 Epic, credentials de l'utilisateur) — Rockstar/Wizard101 : **liaison manuelle declarative** (aucune API publique) |
| Jeux : connect / sync / valuation / recompenses | **DEMO** (aucune API officielle reelle ; deterministe, marque `demo`) |
| Marketplace | **DEMO** (aucun transfert d'actifs reel) |
| QR code | **DEMO** (rendu SVG decoratif, non scannable) |
| Verification e-mail / codes reset | **DEMO** (codes affiches a l'ecran, aucun e-mail envoye) |

Pour passer en production : brancher des reseaux reels (adapters on-chain), des e-mails
reels (SMTP/SES), des API officielles de jeux (OAuth reel + scopes limites) et passer la
persistance JSON vers une base (PostgreSQL) en conservant la couche `lib/db.js` comme interface.

## Deploy 24/7 sur Render (sans PC allume)

1. Cree un compte GitHub (gratuit) puis un nouveau depot vide : `gax`
2. Dans le dossier local :
   git init
   git add .
   git commit -m "GAX initial"
   git remote add origin https://github.com/TON_UTILISATEUR/gax.git
   git push -u origin main
3. Sur https://render.com -> "New" -> "Blueprint" -> choisis le depot `gax`.
   Le fichier `render.yaml` configure tout : service Node, disque
   persistant pour les donnees, sonde /healthz, redemarrage auto.
4. 30 secondes plus tard, tu reçois une URL `https://gax.onrender.com`.
5. (Optionnel) Rattache `gax.essential-network.fr` dans Render ->
   "Custom Domain" : un CNAME `gax` vers le domaine + un enregistrement
   CNAME `gax` -> `ton-service.onrender.com`.

Le deploy est gratuit ; la data vit sur un disque persistant (les comptes,
le wallet, les preuves survivent aux redemarrages).

