# GAX — Gaming Asset Exchange · Édition officielle 1.0

**L'économie du jeu vidéo, réunie en un seul univers.**

GAX rassemble les jeux, les récompenses et le marché crypto mondial d'un joueur dans un espace unique :
marché crypto en temps réel, wallet non-custodial, connexions Steam/Epic, et des **services exclusifs**
(GAX Elite, coffre d'objets rares, saisons avec classement, profil joueur, estimation d'inventaire).
Node.js natif, **zéro dépendance npm**, interface 100 % française.

## Transparence : ce qui est réel, ce qui est virtuel

| Domaine | Statut |
|---|---|
| Cours, graphiques OHLCV, carnets, exécutions, stats globales (Binance + CoinGecko) | **Réel** (repli simulé clairement signalé si les API publiques tombent) |
| Connexion Steam (API officielle) / Epic Games (OAuth2) | **Réel** (identifiants de l'utilisateur) |
| Comptes, mots de passe (scrypt), 2FA TOTP, sessions | **Réel** |
| Classement de saison | **Réel** : uniquement les comptes inscrits, aucun joueur fictif |
| Estimation d'inventaire | **Hybride** : actifs crypto valorisés au cours réel, le reste en valeur virtuelle (sources affichées) |
| Token GAX, gemmes, objets du coffre, points de saison | **Virtuel** (sans valeur monétaire, non achetable, non retirable) |
| Soldes et transactions du wallet GAX | **Virtuel** (aucune transaction on-chain) |
| Trading (swap, ordres limites) | **Mode entraînement** : cours réels, solde virtuel |
| Marketplace, DeFi (staking/prêts), airdrops, minage, battle pass | **Virtuel** |
| Jeux du Game Hub hors Steam/Epic (sync, valorisation) | **Virtuel** (données déterministes) |
| Abonnement GAX Elite payant | **Bientôt disponible** — `POST /api/exclusive/elite/checkout` répond `501 payment_unavailable` tant que Stripe n'est pas branché |
| E-mails (vérification, mot de passe oublié) | **Non activés** — en production le code de réinitialisation n'est jamais exposé ; l'utilisateur est orienté vers le support |

L'API conserve le marqueur technique `demo: true` sur les objets virtuels (compatibilité) ; l'interface les présente
comme « Solde virtuel », « Mode entraînement » ou « Bientôt disponible ». Aucun faux chiffre d'utilisateurs ni faux
témoignage : les visuels marketing sont légendés « Illustration ».

## Démarrage

```bash
node server.js            # aucun npm install requis
# Interface : http://localhost:4399   ·   Santé : http://localhost:4399/healthz
npm test                  # tests d'intégration de bout en bout (196 vérifications)
```

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `PORT` | Port HTTP (défaut `4399`, fourni par Render) |
| `NODE_ENV=production` | Active le mode production (aucun code de reset exposé, gabarit HTML mis en cache) |
| `GAX_SUPABASE_URL`, `GAX_SUPABASE_SERVICE_ROLE_KEY` | Persistance Supabase (obligatoires ensemble ; secrets, jamais dans le code) |
| `GAX_PERSISTENCE_REQUIRED=1` | Refuse de démarrer sans stockage distant |
| `GAX_PUBLIC_URL` | URL publique canonique (ex. `https://gax.onrender.com`) pour Open Graph, `canonical`, `robots.txt`, `sitemap.xml` (sinon déduite de la requête) |
| `GAX_LEGAL_NAME`, `GAX_LEGAL_DIRECTOR` | Éditeur et directeur de la publication (défauts : « Essential Network », « Florian Blanchard ») |
| `GAX_LEGAL_FORM`, `GAX_LEGAL_CAPITAL`, `GAX_LEGAL_ADDRESS`, `GAX_LEGAL_SIREN`, `GAX_LEGAL_VAT`, `GAX_LEGAL_PHONE` | Identité légale complémentaire (affichée « à compléter » tant qu'absente — aucune valeur inventée) |
| `GAX_CONTACT_EMAIL` | E-mail de contact public (défaut : `essential.network.shop@gmail.com`) |
| `GAX_LEGAL_WEBSITE` | Site de l'éditeur (défaut : `https://essential-network.fr`) |
| `GAX_HOST_NAME`, `GAX_HOST_REGION` | Hébergeur affiché (défaut : Render Services, Inc., 525 Brannan Street, Suite 300, San Francisco, CA 94107 ; région Francfort) |
| `GAX_DATA_DIR` | Dossier de la base JSON locale (défaut `./data`, ignoré par git) |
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
| GAX Elite | `GET /exclusive/elite`, `POST /exclusive/elite/trial`, `POST /exclusive/elite/gems`, `POST /exclusive/elite/checkout` (501) | Essai unique 7 j, 30 j contre 1 500 gemmes virtuelles, abonnement 4,99 €/mois prévu (Stripe). Avantages : coffre quotidien 12 h, Coffre Élite, +25 % de gemmes sur les quêtes, cadre et badge |
| Coffre d'objets rares | `GET /exclusive/vault`, `POST /exclusive/vault/open` | 3 coffres (quotidien gratuit, Néon 120 💎, Élite 250 💎 réservé Elite), 20 objets, 5 raretés, probabilités publiées, tirage `crypto.randomInt` côté serveur |
| Saison & classement | `GET /exclusive/season`, `POST /exclusive/season/claim`, `GET /exclusive/leaderboard` | Saisons trimestrielles, 8 quêtes mesurées sur le journal d'événements réel, points de saison, classement des joueurs inscrits |
| Profil joueur | `GET /exclusive/profile` | Niveau, titre, 10 badges, vitrine de collection, statistiques |
| Estimation d'inventaire | `GET /exclusive/valuation` | Crypto au cours réel + valeurs virtuelles séparées, historique journalier construit uniquement à partir des consultations |
| Site public | `GET /site/meta`, `POST /site/contact`, `GET /auth/session` | Méta et mentions légales, formulaire de contact (stocké dans `contact_messages`, anti-spam), session publique |

## Endpoints clés

| Zone | Endpoint | Description |
|---|---|---|
| Auth | `POST /auth/signup` | Inscription (retourne code de vérification e-mail (affiché, e-mails non activés)) |
| | `POST /auth/login` | Connexion ; si 2FA active : `twoFactorRequired` |
| | `POST /auth/2fa/verify` | Validation du code TOTP |
| | `POST /auth/2fa/enable` / `confirm` / `disable` | Activation/désactivation 2FA (secret + lien otpauth) |
| | `POST /auth/reset` / `apply` | Mot de passe oublié (code affiché en développement uniquement ; jamais en production) |
| | `GET /auth/devices`, `POST /auth/devices/revoke` | Gestion des sessions/appareils |
| Dashboard | `GET /dashboard/summary` | Solde global, actifs gaming, transactions, alertes, notifications |
| Wallet | `GET /wallet`, `/wallet/networks`, `/wallet/coins` | Wallets, réseaux (virtuels), prix |
| | `POST /wallet/create` | Registre l'adresse publique (le seed reste côté client) |
| | `POST /wallet/deposit` / `send` | Déposit/envoi simules (statut pending ou confirmed) |
| | `GET /wallet/history` | Historique complet |
| Games | `GET /games`, `/games/:id`, `/games/connections` | Bibliographie, fiche, connexions |
| | `POST /games/:id/connect` | OAuth simule ou suivi manuel — **jamais de mot de passe de jeu** |
| | `POST /games/:id/sync` | Synchronisation (données virtuelles déterministes) + récompenses créditées |
| | `POST /games/:id/disconnect` / `revoke` | Déconnexion / révocation des autorisations |
| Market | `GET /market`, `/market/:id`, `POST /market/:id/buy`, `POST /market/offer` | Marché (virtuel) |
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
| Engagement social | `GET /engagement` | Hub GXC : réseaux + post du jour + fairplay + paliers + classement |
| | `POST /engagement/verify` (201) | Déclarer une publication (fairplay : domaine, 1/jour, plafond 5) |
| | `POST /engagement/claim-tier/:n` (201) | Réclamer un palier de points atteint |
| Activité & rétention | `GET /activity` | État de décote : règle, GAX total, jours d'inactivité, scénarios ; appliquée la décote différée (tx `inactivity_decay`) |
| | `POST /activity/simulate-inactivity` (201) | (test) Remonter l'ancre d'activité de N jours pour tester la décote |
| Analyse marché | `GET /analysis` | Vue d'ensemble : régime risk-on/off, 8 secteurs + overlays, 8 événements géo, méthode, 4 suggestions, top 250 scoré |
| | `GET /analysis/asset/:sym` | Fiche détaillée : score décomposé par pilier + bougies 4 h + événements du secteur (404 si inconnu) |

## Sécurité (implémenté)

- **Mots de passe** : `scrypt` + sel 16 octets, comparaison en temps constant. Jamais stockés en clair.
- **2FA TOTP** : implémentation RFC 6238 (HMAC-SHA1, fenêtre ±1), provisioning via un lien `otpauth://` et le secret affiché (pas de QR code tant qu'un encodeur QR standard n'est pas intégré).
- **Sessions** : jetons aléatoires 192 bits, HttpOnly, SameSite=Lax, TTL 7 j, révocables, purge périodique.
- **Wallet non-custodial** : le seed et les clés privées sont générés **côté navigateur** ; le serveur ne stocke que les adresses publiques (`keyStored: false`). Aucune clé dans les logs, ni dans l'API, ni dans l'admin.
- **Jeux** : aucun mot de passe gaming demandé ; aucune automatisation interdite (bot/scraping) ; seules les intégrations `officialApi: true` autorisent la synchro automatique — les autres jeux restent en mode virtuel.
- **HTTP** : CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **Anti-abus** : rate limiting par IP (60 req/min), validation et assainissement des entrées, tailles de corps plafonnées.


## Déploiement Render

1. Créer la table Supabase (voir `GUIDE DEPLOY RENDER.txt`).
2. Render → **New → Blueprint** → dépôt `gax` (le fichier `render.yaml` est lu automatiquement).
3. Renseigner `GAX_SUPABASE_URL`, `GAX_SUPABASE_SERVICE_ROLE_KEY` (secrets) puis, une fois l'URL connue,
   `GAX_PUBLIC_URL` et les mentions légales (`GAX_LEGAL_*`, `GAX_CONTACT_EMAIL`).
4. Vérifier `https://<service>.onrender.com/healthz` → `{"ok":true,"edition":"officielle"}`.

## Avant d'encaisser de l'argent réel

- **Stripe** : brancher Checkout + webhooks sur `POST /api/exclusive/elite/checkout` (aujourd'hui 501).
- **E-mails transactionnels** (SMTP/SES/Resend) pour la vérification et la réinitialisation de mot de passe.
- **QR code 2FA** : intégrer un encodeur QR standard (aujourd'hui lien `otpauth://` + secret).
- **Crypto réelle** : toute conservation ou échange réel de crypto-actifs pour le public en France/UE relève de
  MiCA (agrément CASP auprès de l'AMF) — c'est pourquoi GAX reste en valeurs virtuelles.
- **Base de données** : le snapshot JSON convient à une instance ; passer à PostgreSQL pour monter en charge.
- **Mentions légales** : compléter l'adresse, la forme juridique et le SIREN de l'éditeur dès l'immatriculation (variables `GAX_LEGAL_*`).
