"use strict";
// GAX — Tests d'intégration de l'API (démarre un serveur efféffacé sur port aléatoire).
const path = require("path");
const os = require("os");
const fs = require("fs");
const http = require("http");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gax-test-"));
process.env.GAX_DATA_DIR = tmpDir;
process.env.PORT = String(45123);
const ADMIN = "test-admin-token-0123456789abcdef-XYZ";
process.env.GAX_ADMIN_TOKEN = ADMIN;

let failures = 0;
let passes = 0;
function check(name, cond, extra) {
  if (cond) { passes++; console.log("  ✅ " + name); }
  else { failures++; console.log("  ❌ " + name + (extra ? " — " + JSON.stringify(extra) : "")); }
}

async function req(method, p, body, cookies) {
  const res = await fetch("http://127.0.0.1:45123/api" + p, {
    method,
    headers: { "Content-Type": "application/json", ...(cookies ? { Cookie: cookies } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  const setCookie = res.headers.get("set-cookie") || "";
  return { status: res.status, data, cookie: setCookie.split(";")[0] };
}

async function main() {
  console.log("\nGAX — tests d'API");
  require("../server.js");
  await new Promise((r) => setTimeout(r, 900)); // laisse le serveur démarrer

  // healthz
  const hz = await fetch("http://127.0.0.1:45123/healthz").then((r) => r.json());
  check("healthz ok", hz.ok === true && hz.service === "gax", hz);

  // signup
  const su = await req("POST", "/auth/signup", { email: "alice@ex.com", username: "alice", password: "superSecret1", country: "FR" });
  check("signup 201", su.status === 201 && su.data.user?.username === "alice", su);
  check("signup : aucun secret TOTP exposé", su.data.user.totpSecret === undefined);
  check("signup : vérification e-mail (sans service e-mail : code dev uniquement)", su.data.emailVerification?.delivery === "none" && /^\d{6}$/.test(su.data.emailVerification?.code || ""), su.data.emailVerification);
  check("signup : vidéo de bienvenue pas encore vue", !su.data.user.welcomeVideoSeenAt);
  check("pas de fuite passwordHash", su.data.user.passwordHash === undefined);
  const ck = su.cookie;
  check("cookie session set", /gax_session=/.test(ck));

  // email dupliqué
  const dup = await req("POST", "/auth/signup", { email: "alice@ex.com", username: "alice2", password: "superSecret1" });
  check("email déjà pris -> 409", dup.status === 409, dup);

  // login bon / mauvais
  const bad = await req("POST", "/auth/login", { identifier: "alice@ex.com", password: "wrong" });
  check("login mauvais mdp -> 401", bad.status === 401, bad);
  const log = await req("POST", "/auth/login", { identifier: "alice@ex.com", password: "superSecret1" });
  check("login ok", log.status === 200, log);
  const ck2 = log.cookie || ck;

  // dashboard protégé sans cookie
  const noAuth = await req("GET", "/dashboard/summary");
  check("dashboard protégé -> 401", noAuth.status === 401, noAuth);
  const dash = await req("GET", "/dashboard/summary", undefined, ck2);
  check("dashboard ok + Arena marqué virtual", dash.status === 200 && dash.data.portfolio.virtual === true && dash.data.portfolio.demo === undefined, dash);

  // wallet non-custodial
  const wnet = await req("GET", "/wallet/networks", undefined, ck2);
  check("réseaux (aucune intégration on-chain réelle)", wnet.data.networks.every((n) => n.realIntegration === false), wnet);
  const wcreate = await req("POST", "/wallet/create", { address: "0xabcdef1234567890abcdef1234567890abcdef12", label: "Main", network: "ethereum" }, ck2);
  check("wallet créé (adresse seule)", wcreate.status === 201 && wcreate.data.wallet.keyStored === false, wcreate);
  const wid = wcreate.data.wallet.id;
  const dep = await req("POST", "/wallet/deposit", { walletId: wid, symbol: "GAX", amount: 500 }, ck2);
  check("Recharge Arena -> solde 500", dep.data.balances?.GAX?.amount === 500 && dep.data.refill?.capUsd > 0, dep);
  const depBad = await req("POST", "/wallet/deposit", { walletId: wid, symbol: "GAX", amount: -5 }, ck2);
  check("Recharge Arena : montant négatif -> 400", depBad.status === 400, depBad.data);
  const depCap = await req("POST", "/wallet/deposit", { walletId: wid, symbol: "ETH", amount: 1000 }, ck2);
  check("Recharge Arena : plafond quotidien -> 429 refill_cap", depCap.status === 429 && depCap.data.error === "refill_cap", depCap.data);
  // transfert entre joueurs (destinataire réel : carol)
  const carol = await req("POST", "/auth/signup", { email: "carol@ex.com", username: "carol", password: "carolSecret1" });
  const ckC = carol.cookie;
  const cw = await req("POST", "/wallet/create", { address: "0x1111111111111111111111111111111111111111", label: "Wallet GAX", network: "ethereum" }, ckC);
  const sendUnknown = await req("POST", "/wallet/send", { walletId: wid, symbol: "GAX", to: "@personne", amount: 10 }, ck2);
  check("envoi : destinataire inconnu -> 404", sendUnknown.status === 404 && sendUnknown.data.error === "recipient_not_found", sendUnknown.data);
  const sendSelf = await req("POST", "/wallet/send", { walletId: wid, symbol: "GAX", to: "@alice", amount: 10 }, ck2);
  check("envoi : à soi-même -> 400", sendSelf.status === 400 && sendSelf.data.error === "same_wallet", sendSelf.data);
  const sendTooMuch = await req("POST", "/wallet/send", { walletId: wid, symbol: "GAX", to: "@carol", amount: 99999 }, ck2);
  check("envoi : solde insuffisant -> 400", sendTooMuch.status === 400, sendTooMuch.data);
  const send = await req("POST", "/wallet/send", { walletId: wid, symbol: "GAX", to: "@carol", amount: 100 }, ck2);
  check("envoi à @carol confirmé -> solde 400", send.status === 200 && send.data.tx?.status === "confirmed" && send.data.balances?.GAX?.amount === 400 && send.data.recipient === "carol", send);
  const cwal = await req("GET", "/wallet", undefined, ckC);
  check("carol a reçu 100 GAX", cwal.data.wallets?.[0]?.balances?.GAX?.amount === 100, cwal.data.wallets?.[0]?.balances);
  const sendAddr = await req("POST", "/wallet/send", { walletId: wid, symbol: "GAX", to: "0x1111111111111111111111111111111111111111", amount: 50 }, ck2);
  check("envoi par adresse GAX -> 350", sendAddr.data.balances?.GAX?.amount === 350, sendAddr.data);
  await req("POST", "/wallet/deposit", { walletId: wid, symbol: "GAX", amount: 50 }, ck2);

  // 2FA
  const en = await req("POST", "/auth/2fa/enable", {}, ck2);
  check("2FA provisioning (secret + otpauth)", en.data.provisioning?.otpauth?.startsWith("otpauth://"), en);
  const { totp } = require("../lib/security");
  const code = totp(en.data.provisioning.secret);
  const cf = await req("POST", "/auth/2fa/confirm", { code }, ck2);
  check("2FA confirmée", cf.status === 200, cf);
  const log2 = await req("POST", "/auth/login", { identifier: "alice@ex.com", password: "superSecret1" });
  check("login demande 2FA", log2.data.twoFactorRequired === true, log2);
  const bad2fa = await req("POST", "/auth/2fa/verify", { userId: log2.data.userId, code: "000000" });
  check("2FA code faux -> 401", bad2fa.status === 401, bad2fa);
  const good2fa = await req("POST", "/auth/2fa/verify", { userId: log2.data.userId, code: totp(en.data.provisioning.secret) });
  check("2FA code bon -> session", good2fa.status === 200 && /gax_session=/.test(good2fa.cookie), good2fa);

  // Game Hub
  const games = await req("GET", "/games", undefined, ck2);
  check("bibliothèque de jeux (6)", games.data.games?.length >= 6, games);
  const f = await req("GET", "/games?genre=MMORPG", undefined, ck2);
  check("filtre genre MMORPG", f.data.games.every((g) => g.genre === "MMORPG"), f);
  const conn = await req("POST", "/games/g_axion/connect", { method: "oauth" }, ck2);
  check("Monde Arena rejoint (virtual marqué)", conn.data.connection?.virtual === true && conn.data.connection?.status === "arena" && conn.data.connection?.demo === undefined, conn);
  const sync = await req("POST", "/games/g_axion/sync", {}, ck2);
  check("expédition Arena avec valuation", sync.data.valuation?.totalUsd > 0 && sync.data.virtual === true && sync.data.simulated === undefined, sync);
  check("expédition : aucun actif présenté comme on-chain", sync.data.assets.every((a) => a.network === "gax-arena"), sync.data.assets?.[0]);
  // récompenses créditées au wallet
  const d2 = await req("GET", "/dashboard/summary", undefined, ck2);
  check("récompenses de jeu créditées", d2.data.portfolio.games.byGame.some((g) => g.valueUsd > 0), d2.data.portfolio.games);
  check("butin crédité dans la monnaie du monde (AXR, valorisée)", d2.data.portfolio.wallet.bySymbol.AXR?.amount > 0 && d2.data.portfolio.wallet.bySymbol.AXR.kind === "game" && d2.data.portfolio.wallet.bySymbol.AXR.usd > 0, d2.data.portfolio.wallet.bySymbol);

  // Espace « Jeux » : catalogue + convertisseur
  const cat0 = await req("GET", "/games/catalog");
  check("catalogue Jeux protégé -> 401", cat0.status === 401, cat0.status);
  const cat = await req("GET", "/games/catalog", undefined, ck2);
  const axion = (cat.data.worlds || []).find((w) => w.id === "g_axion");
  check("catalogue : 6 mondes avec monnaie + plateformes liables", cat.status === 200 && cat.data.worlds.length === 6 && cat.data.worlds.every((w) => w.currency?.code && w.theme?.c1) && cat.data.platforms.some((p) => p.id === "steam"), cat.data.totals);
  check("catalogue : Axion rejoint, solde AXR > 0", axion?.joined === true && axion.balance > 0 && axion.valueGax > 0, axion);
  const axr = axion.balance;
  const qBad = await req("POST", "/games/g_axion/convert/quote", { from: "AXR", to: "NXC", amount: 10 }, ck2);
  check("conversion entre deux monnaies de monde -> 400 bad_pair", qBad.status === 400 && qBad.data.error === "bad_pair", qBad.data);
  const q1 = await req("POST", "/games/g_axion/convert/quote", { from: "AXR", to: "GAX", amount: 20 }, ck2);
  check("devis AXR→GAX : taux 0,05, frais 0,5 % (19,9 × 0,05 = 0,995 GAX)", q1.status === 200 && Math.abs(q1.data.quote.out - 0.995) < 0.002 && q1.data.quote.feePct === 0.005 && Math.abs(q1.data.quote.rate - 0.05) < 1e-6, q1.data.quote);
  const cv1 = await req("POST", "/games/g_axion/convert", { from: "AXR", to: "GAX", amount: 20 }, ck2);
  check("conversion AXR→GAX exécutée (201) + solde AXR débité", cv1.status === 201 && Math.abs(cv1.data.balances.AXR - (axr - 20)) < 1e-6 && cv1.data.tx?.type === "convert", cv1.data);
  const cvBack = await req("POST", "/games/g_axion/convert", { from: "GAX", to: "AXR", amount: 0.5 }, ck2);
  check("conversion inverse GAX→AXR (0,5 GAX → 9,95 AXR)", cvBack.status === 201 && Math.abs(cvBack.data.balances.AXR - (axr - 20 + 9.95)) < 0.01, cvBack.data);
  const cvTooMuch = await req("POST", "/games/g_axion/convert", { from: "AXR", to: "GAX", amount: axr * 10 }, ck2);
  check("conversion au-delà du solde -> 400 insufficient_balance", cvTooMuch.status === 400 && cvTooMuch.data.error === "insufficient_balance", cvTooMuch.data);
  const cvNotJoined = await req("POST", "/games/g_orbital/convert", { from: "GAX", to: "ORB", amount: 1 }, ck2);
  check("GAX→monnaie d'un monde non rejoint -> 403 not_joined", cvNotJoined.status === 403 && cvNotJoined.data.error === "not_joined", cvNotJoined.data);

  // marketplace
  const mk = await req("GET", "/market", undefined, ck2);
  check("marché seed (5)", mk.data.items?.length >= 5, mk);
  // Article abordable (35 $) -> achat réussi + solde déduit
  const buy = await req("POST", "/market/m4/buy", { payment: "GAX" }, ck2);
  check("achat marketplace (m4) en GAX + solde déduit", buy.status === 200 && buy.data.purchase?.priceGax > 0 && buy.data.purchase?.tx?.direction === "out" && buy.data.purchase?.tx?.type === "market_buy", buy);
  // Article trop cher (180 $) -> rejet propre solde insuffisant (comportement sécurisé)
  const tooExpensive = await req("POST", "/market/m2/buy", { payment: "GAX" }, ck2);
  check("achat insolvable rejeté -> 400 insufficient_funds", tooExpensive.status === 400 && tooExpensive.data.error === "insufficient_funds", tooExpensive);
  const buyAgain = await req("POST", "/market/m4/buy", { payment: "GAX" }, ck2);
  check("objet déjà vendu -> refus", buyAgain.status >= 400, buyAgain.data);
  const offer = await req("POST", "/market/offer", { name: "Ma Épique Lame", priceGax: 40, category: "item", rarity: "epic" }, ck2);
  check("offre publiée (prix en GAX)", offer.status === 201 && offer.data.offer?.owner === "alice" && offer.data.offer?.priceGax === 40, offer);
  const offerId = offer.data.offer?.id;
  const ownBuy = await req("POST", "/market/" + offerId + "/buy", { payment: "GAX" }, ck2);
  check("acheter sa propre offre -> refus", ownBuy.status >= 400, ownBuy.data);
  // vente entre joueurs : carol achète l'offre d'alice, alice est créditée
  const aliceBefore = (await req("GET", "/wallet", undefined, ck2)).data.wallets[0].balances.GAX.amount;
  const p2p = await req("POST", "/market/" + offerId + "/buy", { payment: "GAX" }, ckC);
  const aliceAfter = (await req("GET", "/wallet", undefined, ck2)).data.wallets[0].balances.GAX.amount;
  check("vente P2P : carol achète 40 GAX", p2p.status === 200 && p2p.data.purchase?.priceGax === 40, p2p.data);
  check("vente P2P : vendeuse créditée de 40 GAX", Math.abs(aliceAfter - aliceBefore - 40) < 1e-6, { aliceBefore, aliceAfter });
  const offer2 = await req("POST", "/market/offer", { name: "Bouclier Néon", priceGax: 15, category: "item", rarity: "rare" }, ck2);
  const cancelOther = await req("POST", "/market/" + offer2.data.offer?.id + "/cancel", {}, ckC);
  check("retirer l'offre d'un autre -> refus", cancelOther.status >= 400, cancelOther.data);
  const cancel = await req("POST", "/market/" + offer2.data.offer?.id + "/cancel", {}, ck2);
  check("retirer son offre -> ok", cancel.status === 200, cancel.data);

  // ---------- Trading (données réelles + repli simulé, swap, ordres limites) ----------
  const prices = await req("GET", "/trade/prices");
  check("citations : GAX présent + tous prix valides", prices.data.quotes?.length >= 5 && prices.data.quotes.some((q) => q.symbol === "GAX") && prices.data.quotes.every((q) => q.price > 0), prices.data.quotes?.slice(0, 3));

  const tstat = await req("GET", "/trade/status");
  check("statut flux (mode live/replay/offline)", ["live", "replay", "offline"].includes(tstat.data.mode), tstat.data);

  const ttop = await req("GET", "/trade/top?limit=10");
  check("top mondial (réel ou repli simulé, prix valides)", ttop.data.coins?.length >= 1 && ttop.data.coins.every((c) => c.price > 0), ttop.data.coins?.slice(0, 2));

  const tkl = await req("GET", "/trade/klines?symbol=BTC&interval=1h&limit=24");
  check("klines BTC (réelles ou simulées)", Array.isArray(tkl.data.candles) && tkl.data.candles.length >= 10 && tkl.data.candles[0].o > 0, tkl.data.candles?.slice(0, 1));

  const tdp = await req("GET", "/trade/depth?symbol=ETH");
  check("carnet de profondeur ETH (réel ou repli)", tdp.status === 200 && typeof tdp.data.symbol === "string", tdp.data.note || "ok");

  const tgl = await req("GET", "/trade/global");
  check("stats globales (réelles ou en attente)", tgl.status === 200, tgl.data);

  await req("POST", "/wallet/deposit", { walletId: wid, symbol: "USDT", amount: 500 }, ck2);
  await req("POST", "/wallet/deposit", { walletId: wid, symbol: "GAX", amount: 100 }, ck2);
  const swap = await req("POST", "/trade/swap", { from: "USDT", to: "ETH", amount: 50 }, ck2);
  check("swap USDT→ETH (Arena)", swap.status === 200 && swap.data.conversion?.out > 0 && swap.data.virtual === true, swap);

  const liveGax = prices.data.quotes.find((x) => x.symbol === "GAX").price;
  const order = await req("POST", "/trade/orders", { side: "buy", symbol: "GAX", amount: 10, limitPrice: liveGax * 1.5 }, ck2);
  check("ordre limite placé (open)", order.status === 201 && order.data.order?.status === "open", order);
  await new Promise((r) => setTimeout(r, 6500)); // attend le tick de prix (5 s)
  const orders = await req("GET", "/trade/orders", undefined, ck2);
  const ord = orders.data.orders.find((o) => o.id === order.data.order.id);
  check("ordre rempli au tick de prix", ord?.status === "filled", ord);
  const wAfter = await req("GET", "/wallet", undefined, ck2);
  const gaxBal = wAfter.data.wallets.find((w) => w.id === wid).balances.GAX?.amount || 0;
  check("GAX crédité après ordre (100 + ~10)", gaxBal > 105, gaxBal);

  // ---------- Récompenses : quotidien, roue, battle pass, minage ----------
  const daily1 = await req("POST", "/rewards/daily", {}, ck2);
  check("récompense quotidienne réclamée", daily1.status === 200 && (daily1.data.daily?.streak >= 1), daily1);
  const daily2 = await req("POST", "/rewards/daily", {}, ck2);
  check("quotidien déjà réclamé -> 409", daily2.status === 409, daily2);

  const spin1 = await req("POST", "/rewards/wheel/spin", {}, ck2);
  check("roue de chance : prix + angle", spin1.status === 200 && typeof spin1.data.prize?.label === "string" && spin1.data.angle != null, spin1);
  const spin2 = await req("POST", "/rewards/wheel/spin", {}, ck2);
  check("roue en cooldown -> 409", spin2.status === 409, spin2);

  const bp0 = await req("POST", "/rewards/battlepass/claim", { tier: 0, track: "free" }, ck2);
  check("battle pass palier 1 (free)", bp0.status === 200, bp0);
  const bp1 = await req("POST", "/rewards/battlepass/claim", { tier: 0, track: "free" }, ck2);
  check("palier déjà réclamé -> 409", bp1.status === 409, bp1);
  const bp2 = await req("POST", "/rewards/battlepass/claim", { tier: 9, track: "free" }, ck2);
  check("palier verrouillé -> 403", bp2.status === 403, bp2);
  const bp3 = await req("POST", "/rewards/battlepass/claim", { tier: 1, track: "premium" }, ck2);
  check("piste premium verrouillée -> 403", bp3.status === 403, bp3);

  const m1 = await req("POST", "/rewards/mining/start", { rigId: "eco" }, ck2);
  check("minage rig Éco démarré (1/3)", m1.status === 201 && m1.data.active === 1 && m1.data.slotsLeft === 2, m1);
  const m2 = await req("POST", "/rewards/mining/claim", {}, ck2);
  check("minage pas encore prêt -> 400", m2.status === 400, m2);

  // ---------- DeFi : staking / lending / borrowing ----------
  const dfs = await req("GET", "/defi/services", undefined, ck2);
  check("4 services DeFi (Arena)", dfs.data.services?.length === 4 && dfs.data.virtual === true, dfs);
  const stake = await req("POST", "/defi/stake/open", { amount: 50 }, ck2);
  check("staking GAX (50) ouvert", stake.status === 201 && stake.data.position?.type === "staking", stake);
  const close = await req("POST", "/defi/stake/close", { positionId: stake.data.position.id }, ck2);
  check("clôture staking (retrait + intérêts)", close.status === 200 && close.data.closed === true, close);

  const rsum = await req("GET", "/rewards/summary", undefined, ck2);
  check("résumé récompenses agrégé (XP gagné)", rsum.data.xp > 0 && rsum.data.daily && rsum.data.wheel && rsum.data.mining && rsum.data.battlepass && rsum.data.starterGift, rsum);

  // Coffret de démarrage (commencer sans rien)
  const gift0 = await req("GET", "/rewards/gift", undefined, ck2);
  check("coffret dispo avant réclamation", gift0.data.claimed === false && gift0.data.rewards?.gax > 0, gift0);
  const gift = await req("POST", "/rewards/gift/claim", {}, ck2);
  check("coffret réclamé (GAX + gemmes + XP)", gift.status === 200, gift);
  const giftAgain = await req("POST", "/rewards/gift/claim", {}, ck2);
  check("coffret déjà réclamé -> 409", giftAgain.status === 409, giftAgain);

  // ---------- Plateformes de connexion (Phase 4) ----------
  const ip0 = await req("GET", "/integrations", undefined, ck2);
  check("4 plateformes (steam/epic/rockstar/wizard)", ip0.data.platforms?.length === 4 && ip0.data.platforms.every((p) => !p.connected), ip0.data.platforms?.map((p) => p.id));

  const iRock = await req("POST", "/integrations/rockstar/link", { username: "GhostRider", notes: "GTA Online depuis 2021" }, ck2);
  check("liaison manuelle Rockstar (201)", iRock.status === 201 && iRock.data.conn?.platform === "rockstar", iRock);
  const iRockBad = await req("POST", "/integrations/rockstar/link", { username: "" }, ck2);
  check("Rockstar sans pseudo -> 400", iRockBad.status === 400, iRockBad);
  const iRockDup = await req("POST", "/integrations/rockstar/link", { username: "AutrePseudo" }, ck2);
  check("re-liaison Rockstar remplace (pas dupliqué)", iRockDup.status === 201, iRockDup);

  const iWiz = await req("POST", "/integrations/wizard/link", { username: "Aelric_of_Emerald" }, ck2);
  check("liaison manuelle Wizard101 (201)", iWiz.status === 201 && iWiz.data.conn?.platform === "wizard", iWiz);

  const iStBad = await req("POST", "/integrations/steam/connect", { apiKey: "fauxkey123", steamId64: "76561198000000000" }, ck2);
  const iStRejected = [400, 502].includes(iStBad.status) && ["invalid_key", "bad_params", "steam_unavailable", "steam_error", "steam_notfound"].includes(iStBad.data.error);
  check("Steam clé invalide rejeté proprement (API réelle)", iStRejected, iStBad.data.error || iStBad.status);
  const iStBadId = await req("POST", "/integrations/steam/connect", { apiKey: "clé", steamId64: "123" }, ck2);
  check("SteamID64 invalide -> 400", iStBadId.status === 400 && iStBadId.data.error === "bad_steamid", iStBadId.data.error || iStBadId.status);
  const iStNoKey = await req("POST", "/integrations/steam/connect", { steamId64: "76561198000000000" }, ck2);
  check("Steam sans clé -> 400", iStNoKey.status === 400, iStNoKey.status);

  const iEp = await req("POST", "/integrations/epic/connect", { clientId: "x", clientSecret: "y", code: "z" }, ck2);
  check("Epic OAuth2 échec propre (400 réel ou 502 injoignable)", (iEp.status === 400 && iEp.data.error === "epic_auth_failed") || (iEp.status === 502 && iEp.data.error === "epic_unavailable"), iEp.data.error || iEp.status);

  const i1 = await req("GET", "/integrations", undefined, ck2);
  const rockP = i1.data.platforms.find((p) => p.id === "rockstar");
  const wizP = i1.data.platforms.find((p) => p.id === "wizard");
  check("Rockstar + Wizard101 connectés (mode manual)", rockP.connected === true && rockP.data.mode === "manual" && wizP.connected === true, i1.data.platforms.map((p) => p.id + ":" + p.connected));

  const i2 = await req("POST", "/integrations/rockstar/disconnect", {}, ck2);
  check("révocation Rockstar", i2.data.disconnected === true, i2);
  const i3 = await req("GET", "/integrations", undefined, ck2);
  check("Rockstar déconnecté après révocation", i3.data.platforms.find((p) => p.id === "rockstar").connected === false, i3.data.platforms.map((p) => p.id + ":" + p.connected));
  const i4 = await req("GET", "/integrations/wizard", undefined, ck2);
  check("fiche Wizard101", i4.data.platform?.id === "wizard" && i4.data.platform.connected === true, i4.data.platform?.id);
  const i5 = await req("GET", "/integrations/steam/library", undefined, ck2);
  check("bibliothèque Steam sans connexion -> 409", i5.status === 409, i5.status);
  const i6 = await req("GET", "/integrations", undefined);
  check("/integrations protégé -> 401", i6.status === 401, i6);

  // reset password
  // ---------- Airdrop (Phase 6) ----------
  const a0 = await req("GET", "/airdrops", undefined, ck2);
  check("liste airdrops (campagne de bienvenue seedée)", a0.status === 200 && a0.data.campaigns?.length >= 1, a0.data.campaigns?.length);
  const a1 = await req("GET", "/airdrops/summary", undefined, ck2);
  check("résumé airdrop (campagnes + myClaims vides)", a1.status === 200 && a1.data.totalClaimedGax === 0, a1.data.campaigns?.length);
  const a2 = await req("POST", "/airdrops", { name: "Test Campagne", gaxPerClaim: 20, gemsPerClaim: 5, claimsTarget: 3, hoursOpen: 1 }, ck2);
  check("création campagne (201 + pool=60)", a2.status === 201 && a2.data.campaign?.pool === 60, a2.data.campaign?.pool);
  const a3 = await req("POST", "/airdrops", { name: "x", gaxPerClaim: 999999 }, ck2);
  check("création au-dessus du plafond part -> 400", a3.status === 400, a3.status);
  const aid = a2.data.campaign.id;
  const a4 = await req("POST", "/airdrops/" + aid + "/claim", {}, ck2);
  check("réclamation (201 + gax=20 + gemmes=5)", a4.status === 201 && a4.data.gax === 20 && a4.data.gems === 5, a4.data);
  const a5 = await req("POST", "/airdrops/" + aid + "/claim", {}, ck2);
  check("double réclamation -> 409 already_claimed", a5.status === 409 && a5.data.error === "already_claimed", a5.data.error || a5.status);
  const a6 = await req("POST", "/airdrops/aaaa/claim", {}, ck2);
  check("campagne inconnue -> 404", a6.status === 404, a6.status);
  const a7 = await req("GET", "/airdrops", undefined, ck2);
  const camp = a7.data.campaigns.find((c) => c.id === aid);
  check("pool décrémenté après réclamation (40 restants)", camp?.remaining === 40 && camp?.claimedCount === 1, camp?.remaining);
  const a8 = await req("GET", "/airdrops/summary", undefined, ck2);
  check("historique + totaux après réclamation", a8.data.myClaims.length === 1 && a8.data.totalClaimedGax === 20, a8.data.myClaims?.length);
  const a9 = await req("GET", "/airdrops/" + aid, undefined, ck2);
  check("fiche airdrop (alreadyClaimed true)", a9.data.alreadyClaimed === true, a9.data.alreadyClaimed);
  const a10 = await req("GET", "/airdrops", undefined);
  check("airdrops protégé -> 401", a10.status === 401, a10.status);

  // ---------- Engagement social & Mega Airdrop GXC (Phase 7) ----------
  const e0 = await req("GET", "/engagement", undefined, ck2);
  check("engagement résumé (8 réseaux + fairplay + paliers)", e0.status === 200 && e0.data.networks?.length === 8 && e0.data.my?.tiers?.length === 6 && e0.data.fairplay?.maxDaily === 5, e0.data.networks?.length);
  check("engagement : 0 point au départ", e0.data.my.totalPoints === 0 && e0.data.my.streak === 0, e0.data.my);
  const eNoAuth = await req("GET", "/engagement");
  check("engagement protégé -> 401", eNoAuth.status === 401, eNoAuth.status);

  const emega = await req("GET", "/airdrops/ad_mega", undefined, ck2);
  check("campagne Mega GXC seedée (pool 100k, minPoints 20)", emega.status === 200 && emega.data.campaign?.pool === 100000 && emega.data.campaign?.criteria?.minPoints === 20, emega.data.campaign?.criteria);
  check("Mega non éligible sans points d'engagement", emega.data.eligibility?.ok === false && emega.data.eligibility?.problems?.length >= 1, emega.data.eligibility);
  const eClaimEarly = await req("POST", "/airdrops/ad_mega/claim", {}, ck2);
  check("claim Mega avant 20 pts -> 403 not_eligible", eClaimEarly.status === 403 && eClaimEarly.data.error === "not_eligible", eClaimEarly.data.error || eClaimEarly.status);

  // Les réseaux sociaux sont simulés localement (aucun accès Internet pendant les tests).
  const fetchBefore = global.fetch;
  const social = { igPublic: false };
  const tweetId = String((BigInt(Date.now() - 3600_000) - 1288834974657n) << 22n);
  const jr = (status, body, url) => { const r = new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": typeof body === "string" ? "text/html" : "application/json" } }); if (url) Object.defineProperty(r, "url", { value: url }); return r; };
  global.fetch = async (u, o) => {
    const s = String(u);
    if (s.startsWith("https://publish.twitter.com/oembed")) return jr(200, { author_name: "Alice", author_url: "https://twitter.com/alice_gax", html: "<blockquote><p>Je viens de rejoindre GAX ! #GAX #GAXArena</p></blockquote>" });
    if (s.startsWith("https://www.reddit.com/oembed")) return jr(200, { author_name: "alice_gax", title: "GAX Mega Airdrop Genesis", html: "<blockquote>GAX</blockquote>" });
    if (s.startsWith("https://t.me/")) return jr(200, '<div class="tgme_widget_message_text">Bonne soirée à tous</div>');
    if (s.startsWith("https://www.instagram.com/")) return social.igPublic
      ? jr(200, '<meta property="og:description" content="3 likes - alice_gax le 30 novembre 2026 : &quot;Coffre légendaire sur GAX #GAX&quot;">', s)
      : jr(200, "<html>login</html>", "https://www.instagram.com/accounts/login/");
    return fetchBefore(u, o);
  };
  const ev0 = await req("POST", "/engagement/verify", { network: "x" }, ck2);
  check("publication sans lien -> 400 url_required (plus de validation déclarative)", ev0.status === 400 && ev0.data.error === "url_required", ev0.data);
  const evProfile = await req("POST", "/engagement/verify", { network: "x", postUrl: "https://x.com/alice_gax" }, ck2);
  check("lien de profil -> 400 not_a_post", evProfile.status === 400 && evProfile.data.error === "not_a_post", evProfile.data);
  const ev1 = await req("POST", "/engagement/verify", { network: "x", postUrl: "https://x.com/alice_gax/status/" + tweetId }, ck2);
  check("publication X vérifiée en ligne (201, +10 pts + bonus série 2 = 12)", ev1.status === 201 && ev1.data.status === "verified" && ev1.data.points === 12 && ev1.data.totalPoints === 12, ev1.data);
  const evHandle = await req("GET", "/engagement", undefined, ck2);
  check("auteur X rattaché au profil (@alice_gax)", evHandle.data.networks.find((n) => n.id === "x").handle === "alice_gax", evHandle.data.networks.find((n) => n.id === "x"));
  const ev2 = await req("POST", "/engagement/verify", { network: "x", postUrl: "https://x.com/alice_gax/status/" + tweetId }, ck2);
  check("double post même réseau/même jour -> 409 same_day (fairplay)", ev2.status === 409 && ev2.data.error === "same_day", ev2.data.error || ev2.status);
  const evReuse = await req("POST", "/engagement/verify", { network: "x", postUrl: "https://twitter.com/alice_gax/status/" + tweetId + "?s=20" }, ckC);
  check("même publication soumise par un autre compte -> 409 url_reused", evReuse.status === 409 && evReuse.data.error === "url_reused", evReuse.data);
  const ev3 = await req("POST", "/engagement/verify", { network: "facebook", postUrl: "https://x.com/alice_gax/status/" + tweetId }, ck2);
  check("lien X sur Facebook -> 400 url_mismatch (fairplay)", ev3.status === 400 && ev3.data.error === "url_mismatch", ev3.data.error || ev3.status);
  const evNoMention = await req("POST", "/engagement/verify", { network: "telegram", postUrl: "https://t.me/alicechan/12" }, ck2);
  check("publication sans mention GAX -> 400 no_mention", evNoMention.status === 400 && evNoMention.data.error === "no_mention", evNoMention.data);
  const ev4 = await req("POST", "/engagement/verify", { network: "reddit", postUrl: "https://www.reddit.com/r/gaming/comments/abc123/gax/" }, ck2);
  check("publication Reddit vérifiée (201, +10 pts, aucun bonus)", ev4.status === 201 && ev4.data.points === 10 && ev4.data.totalPoints === 22, ev4.data);
  const ev5 = await req("POST", "/engagement/verify", { network: "instagram", postUrl: "https://www.instagram.com/p/Cabc12345/" }, ck2);
  check("Instagram derrière connexion -> 202 en attente, aucun point", ev5.status === 202 && ev5.data.status === "pending" && ev5.data.points === 0 && ev5.data.totalPoints === 22 && ev5.data.dayCount === 3, ev5.data);
  const evBad = await req("POST", "/engagement/verify", { network: "myspace" }, ck2);
  check("réseau inconnu -> 400 bad_network", evBad.status === 400 && evBad.data.error === "bad_network", evBad.data.error || evBad.status);

  const eT1 = await req("POST", "/engagement/claim-tier/1", {}, ck2);
  check("palier 1 atteint (20 pts) -> 201 (+100 GAX)", eT1.status === 201 && eT1.data.tier?.reward?.gax === 100, eT1.data.tier?.name);
  const eT1b = await req("POST", "/engagement/claim-tier/1", {}, ck2);
  check("re-claim palier 1 -> 409 already", eT1b.status === 409 && eT1b.data.error === "already", eT1b.data.error || eT1b.status);
  const eT6 = await req("POST", "/engagement/claim-tier/6", {}, ck2);
  check("palier 6 hors portée -> 403 not_reached", eT6.status === 403 && eT6.data.error === "not_reached", eT6.data.error || eT6.status);

  const eLead = await req("GET", "/engagement", undefined, ck2);
  check("classement : alice n°1 (22 pts sur 7 jours)", eLead.data.leaderboard?.[0]?.username === "alice" && eLead.data.leaderboard[0].weekPoints === 22, eLead.data.leaderboard?.[0]);

  // Revérification : la publication Instagram devient lisible -> points crédités
  social.igPublic = true;
  const eRecheck = await req("POST", "/engagement/recheck", {}, ck2);
  check("revérification : Instagram confirmée en ligne -> +10 pts (32)", eRecheck.status === 200 && eRecheck.data.results?.[0]?.status === "verified" && eRecheck.data.summary.my.totalPoints === 32, eRecheck.data.results);
  global.fetch = fetchBefore;

  const eMegaClaim = await req("POST", "/airdrops/ad_mega/claim", {}, ck2);
  check("claim Mega GXC après 22 pts (201, +200 GAX +100 gemmes)", eMegaClaim.status === 201 && eMegaClaim.data.gax === 200 && eMegaClaim.data.gems === 100, eMegaClaim.data);
  const eMegaRe = await req("POST", "/airdrops/ad_mega/claim", {}, ck2);
  check("double claim Mega -> 409 already_claimed", eMegaRe.status === 409, eMegaRe.status);
  const eMegaList = await req("GET", "/airdrops", undefined, ck2);
  check("pool Mega décrémenté (99 800 restants)", eMegaList.data.campaigns.find((c) => c.id === "ad_mega")?.remaining === 99800, eMegaList.data.campaigns.find((c) => c.id === "ad_mega")?.remaining);

  // ---------- Activité & décote d'inactivité (Phase 8) ----------
  const actNoAuth = await req("GET", "/activity");
  check("activité protégé -> 401", actNoAuth.status === 401, actNoAuth.status);

  const act0 = await req("GET", "/activity", undefined, ck2);
  check("activité initiale (aucune décote, règle 2%/j max 30 %)", act0.status === 200 && act0.data.decayApplied === null && act0.data.rules?.perDayPct === 2 && act0.data.rules?.maxPct === 30 && act0.data.idleDaysSinceLastActivity === 0, act0.data.rules);
  check("scénarios hypothétiques (3/7/14/30 j)", act0.data.hypotheticals?.length === 4 && act0.data.hypotheticals[3].pct === 0.3, act0.data.hypotheticals);

  const wBefore = await req("GET", "/wallet", undefined, ck2);
  const gaxBefore = (wBefore.data.wallets || []).reduce((s, w) => s + ((w.balances?.GAX?.amount) || 0), 0);
  check("solde GAX avant décote > 0 (matérialise un gain à défendre)", gaxBefore > 0, gaxBefore);

  const sim1 = await req("POST", "/activity/simulate-inactivity", { days: 3 }, ck2);
  check("simulation inactivité 3 j (201)", sim1.status === 201 && sim1.data.simulatedDays === 3, sim1.data);
  const act1 = await req("GET", "/activity", undefined, ck2);
  const exp1 = gaxBefore * 0.06;
  check("décote 3 j -> 6 % appliquée (différée + ancre reset)", act1.data.decayApplied?.applied === true && act1.data.decayApplied.days === 3 && act1.data.decayApplied.pct === 0.06 && Math.abs(act1.data.decayApplied.gax - exp1) < exp1 * 0.01 + 0.001 && act1.data.idleDaysSinceLastActivity === 0, act1.data.decayApplied);
  const wAfter1 = await req("GET", "/wallet", undefined, ck2);
  const gaxAfter1 = (wAfter1.data.wallets || []).reduce((s, w) => s + ((w.balances?.GAX?.amount) || 0), 0);
  check("solde GAX réduit d'environ 6 %", gaxAfter1 < gaxBefore && Math.abs(gaxAfter1 - gaxBefore * 0.94) < gaxBefore * 0.01 + 0.001, gaxAfter1);
  const decayTxs = (wAfter1.data.wallets || []).flatMap((w) => (w.transactions || []).filter((t) => t.type === "inactivity_decay"));
  check("décote tracée en transaction wallet (inactivity_decay, sortante)", decayTxs.length >= 1 && decayTxs[0].direction === "out" && decayTxs[0].status === "confirmed", decayTxs.length);

  const sim2 = await req("POST", "/activity/simulate-inactivity", { days: 20 }, ck2);
  const act2 = await req("GET", "/activity", undefined, ck2);
  const exp2 = gaxAfter1 * 0.30;
  check("décote 20 j -> plafond 30 % appliqué", act2.data.decayApplied?.applied === true && act2.data.decayApplied.days === 20 && act2.data.decayApplied.pct === 0.3 && Math.abs(act2.data.decayApplied.gax - exp2) < exp2 * 0.01 + 0.001, act2.data.decayApplied);

  const dashAct = await req("GET", "/dashboard/summary", undefined, ck2);
  check("dashboard expose l'état d'activité + dernière décote", dashAct.data.activity?.rules?.maxPct === 30 && typeof dashAct.data.activity.totalGax === "number", dashAct.data.activity);

  // ---------- Moteur d'analyse marché mondial (Phase 9) ----------
  const an0 = await req("GET", "/analysis");
  check("analyse : méthode 5 piliers (30/25/15/15/15)", an0.status === 200 && an0.data.method?.pillars?.length === 5 && an0.data.method.formula?.includes("30"), an0.data.method?.pillars?.map((p) => p.weight));
  check("analyse : régime calculé (risk-on/off/neutre/indéterminé)", ["risk-on", "risk-off", "neutre", "indéterminé"].includes(an0.data.regime?.regime), an0.data.regime?.regime);
  check("analyse : 8 secteurs + 8 événements géopolitiques", an0.data.sectors?.length === 8 && an0.data.events?.length === 8 && an0.data.events.every((e) => Array.isArray(e.sectors)), [an0.data.sectors?.length, an0.data.events?.length]);
  check("analyse : 4 buckets de suggestions (raisons chiffrées)", ["opportunities", "momentum", "watch", "avoid"].every((k) => Array.isArray(an0.data.suggestions?.[k])), Object.keys(an0.data.suggestions || {}));
  check("analyse : top scoré (scores 0-100, verdict + secteur)", an0.data.top?.length >= 10 && an0.data.top.every((r) => Number.isFinite(r.score.score) && r.score.score >= 0 && r.score.score <= 100 && !!r.score.sector), an0.data.top?.length);
  const anTop = an0.data.top || [];
  const anBtc = anTop.find((r) => r.symbol === "BTC") || anTop[0];
  check("analyse : fiche suggestion cohérente (symbole + raison ≥ 1)", (() => {
    const all = [an0.data.suggestions.opportunities, an0.data.suggestions.momentum, an0.data.suggestions.watch, an0.data.suggestions.avoid].flat();
    return all.length ? all.every((s) => s.symbol && Array.isArray(s.reasons) && s.reasons.length >= 1 && Number.isFinite(s.score)) : true;
  })(), an0.data.suggestions.momentum?.[0]?.reasons);
  const anSym = anBtc?.symbol;
  const an1 = await req("GET", "/analysis/asset/" + anSym);
  check("fiche asset (" + anSym + ") : score 0-100 + piliers + décomposition", an1.status === 200 && Number.isFinite(an1.data.score.score) && an1.data.score.parts && Object.keys(an1.data.score.parts).length === 5, an1.data.score?.score);
  const an2 = await req("GET", "/analysis/asset/ZZZZ");
  check("asset inconnu -> 404 unknown_asset", an2.status === 404 && an2.data.error === "unknown_asset", an2.data.error || an2.status);
  const an3 = await req("GET", "/trade/top?limit=250");
  check("top étendu à 250 (limit accepté)", an3.status === 200 && an3.data.coins.length <= 250, an3.data.coins?.length);

  // ---------- Preuves & conversion GAX (Phase 5) ----------
  const imgPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="; // 1x1 PNG
  const p0 = await req("GET", "/proofs/summary", undefined, ck2);
  check("résumé preuves (plafonds exposés)", p0.status === 200 && p0.data.dailyMax >= 1 && p0.data.maxUsdPerProof >= 1, p0.data.dailyMax);
  const pNoImg = await req("POST", "/proofs", { platform: "rockstar", amount: 100, usdValue: 50 }, ck2);
  check("preuve sans image -> 400", pNoImg.status === 400 && pNoImg.data.error === "image_required", pNoImg.data.error || pNoImg.status);
  const pBadImg = await req("POST", "/proofs", { platform: "rockstar", amount: 100, usdValue: 50, image: Buffer.from("pas une image").toString("base64") }, ck2);
  check("preuve image invalide (signature) -> 400", pBadImg.status === 400 && pBadImg.data.error === "bad_image", pBadImg.data.error || pBadImg.status);
  const pCap = await req("POST", "/proofs", { platform: "rockstar", amount: 1e9, usdValue: 100000, image: "data:image/png;base64," + imgPng }, ck2);
  check("preuve au-dessus du plafond USD -> 400 usd_cap", pCap.status === 400 && pCap.data.error === "usd_cap", pCap.data.error || pCap.status);
  const p1 = await req("POST", "/proofs", { platform: "rockstar", currency: "GTA$", amount: 250000, usdValue: 120, notes: "écran trésorerie GTA", image: "data:image/png;base64," + imgPng }, ck2);
  check("preuve déposée (201 + sha256 + fichier)", p1.status === 201 && p1.data.proof?.sha256?.length === 64 && p1.data.proof?.status === "pending", p1.data.proof?.id);
  const pid = p1.data.proof.id;
  const pImgRes = await fetch("http://127.0.0.1:45123/api/proofs/" + pid + "/img", { headers: { Cookie: ck2 } });
  const pImgBuf = Buffer.from(await pImgRes.arrayBuffer());
  check("lecture preuve (image servie + signature PNG)", pImgRes.status === 200 && pImgRes.headers.get("content-type") === "image/png" && pImgBuf.length > 0, pImgRes.status);
  const pList = await req("GET", "/proofs", undefined, ck2);
  const pRow = pList.data.proofs.find((x) => x.id === pid);
  check("intégrité re-vérifiée (sha256 ok)", pRow?.integrityStatus === "ok", pRow?.integrityStatus);
  const pConv = await req("POST", "/proofs/" + pid + "/convert", {}, ck2);
  check("conversion en GAX (tx + montant)", pConv.status === 200 && pConv.data.tx?.amount > 0 && pConv.data.proof?.status === "converted", pConv.data.proof?.status);
  const pConv2 = await req("POST", "/proofs/" + pid + "/convert", {}, ck2);
  check("re-conversion -> 409", pConv2.status === 409, pConv2.status);
  const pW = await req("GET", "/wallet", undefined, ck2);
  const pWaxBal = pW.data.wallets[0]?.balances?.GAX?.amount || 0;
  check("GAX crédité au wallet après conversion", pWaxBal > 0, pWaxBal);
  const pOther = await req("GET", "/proofs/px_0000000000/img", undefined, ck2);
  check("preuve d'autre utilisateur -> 404 (possession)", pOther.status === 404, pOther.status);
  const pSum = await req("GET", "/proofs/summary", undefined, ck2);
  check("résumé post-conversion (1 converti)", pSum.data.total === 1 && pSum.data.convertedUsd === 120, pSum.data);
  // Durcissement : nouveaux headers de sécurité
  const hr2 = await fetch("http://127.0.0.1:45123/healthz");
  const csp = hr2.headers.get("content-security-policy") || "";
  check("CSP resserrée (frame-ancestors 'none')", csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'"), csp.slice(0, 80));
  check("COOP/CORP présents", !!hr2.headers.get("cross-origin-opener-policy") && !!hr2.headers.get("cross-origin-resource-policy"), {});
  check("HSTS absent en http (comportement conditionnel)", !hr2.headers.get("strict-transport-security"), {});

  // reset password
  const rs = await req("POST", "/auth/reset", { email: "alice@ex.com" });
  check("reset : code affiché en développement local uniquement", rs.data.code?.length === 6, rs);
  const ra = await req("POST", "/auth/reset/apply", { taskId: rs.data.taskId, code: rs.data.code, newPassword: "anotherSecret9" });
  check("reset appliqué", ra.status === 200, ra);
  const log3 = await req("POST", "/auth/login", { identifier: "alice@ex.com", password: "anotherSecret9" });
  check("login avec nouveau mdp (2FA encore active)", log3.status === 200 && log3.data.twoFactorRequired === true, log3);

  // ================= Édition officielle v1.0 : site, SEO, 404 =================
  const BASE = "http://127.0.0.1:45123";
  const hz1 = await fetch(BASE + "/healthz").then((r) => r.json());
  check("healthz édition officielle v1.2", hz1.ok === true && hz1.edition === "officielle" && hz1.version === "1.2.0" && hz1.virtualAssets === true && hz1.demo === undefined, hz1);
  const home = await fetch(BASE + "/");
  const homeHtml = await home.text();
  check("accueil 200 + Open Graph", home.status === 200 && homeHtml.includes('property="og:title"') && homeHtml.includes('property="og:image"'), home.status);
  check("accueil : origine injectée (pas de gabarit brut)", !homeHtml.includes("{{ORIGIN}}") && homeHtml.includes("http://127.0.0.1:45123/marketing/og-cover.png"));
  check("accueil : aucune mention « démo »", !/d[ée]mo(nstration)?\b/i.test(homeHtml));
  const p404 = await fetch(BASE + "/page-qui-n-existe-pas");
  check("chemin inconnu -> page 404 (HTML)", p404.status === 404 && (p404.headers.get("content-type") || "").includes("text/html"), p404.status);
  const a404 = await fetch(BASE + "/inexistant.js");
  check("fichier statique manquant -> 404", a404.status === 404, a404.status);
  const api404 = await fetch(BASE + "/api/route/inconnue").then((r) => r.status);
  check("endpoint API inconnu -> 404 JSON", api404 === 404, api404);
  const robots = await fetch(BASE + "/robots.txt").then((r) => r.text());
  check("robots.txt avec sitemap", robots.includes("Sitemap: http://127.0.0.1:45123/sitemap.xml") && robots.includes("Disallow: /api/"), robots);
  const sitemap = await fetch(BASE + "/sitemap.xml").then((r) => r.text());
  check("sitemap.xml valide", sitemap.includes("<urlset") && sitemap.includes("#/cgu"), sitemap.slice(0, 80));
  for (const asset of ["/favicon.svg", "/manifest.webmanifest", "/fonts/inter.woff2", "/joyfx.js", "/views/exclusive.js", "/views/site.js", "/theme.css", "/marketing/og-cover.png", "/icon-192.png"]) {
    const ar = await fetch(BASE + asset);
    check("ressource " + asset + " servie", ar.status === 200, ar.status);
  }
  const meta = await req("GET", "/site/meta");
  check("méta du site (édition officielle, aucun paiement)", meta.data.edition === "officielle" && meta.data.payments.stripe === false && meta.data.payments.status === "none" && meta.data.virtual.length > 0, meta.data);
  check("méta : fonctionnalités (e-mail désactivé par défaut, vidéo de bienvenue)", meta.data.features?.email === false && meta.data.features?.welcomeVideo?.src === "/media/gax-bienvenue-1080p.mp4", meta.data.features);
  const vHead = await fetch(BASE + "/media/gax-bienvenue-1080p.mp4", { headers: { Range: "bytes=0-1023" } });
  check("vidéo de bienvenue servie en streaming (206 + video/mp4)", vHead.status === 206 && vHead.headers.get("content-type") === "video/mp4" && /^bytes 0-1023\//.test(vHead.headers.get("content-range") || ""), vHead.status);
  await vHead.arrayBuffer().catch(() => {});
  const poster = await fetch(BASE + "/media/gax-bienvenue-poster.jpg");
  check("affiche de la vidéo servie", poster.status === 200 && poster.headers.get("content-type") === "image/jpeg", poster.status);
  await poster.arrayBuffer().catch(() => {});
  check("CSP : media-src 'self'", /media-src 'self'/.test(poster.headers.get("content-security-policy") || ""));
  const LG = meta.data.legal || {};
  check("mentions légales : éditeur, directeur et contact par défaut", LG.publisher === "Essential Network" && LG.director === "Florian Blanchard" && LG.email === "essential.network.shop@gmail.com", LG);
  check("mentions légales : hébergeur Render vérifié (adresse + téléphone)", LG.host && LG.host.name === "Render Services, Inc." && /525 Brannan Street/.test(LG.host.address) && !!LG.host.phone, LG.host);
  check("mentions légales : aucun SIREN inventé (non vérifié -> null)", LG.registration === null && LG.address === null, LG);
  {
    const { legal } = require("../api/site.js");
    const saved = { n: process.env.GAX_LEGAL_NAME, s: process.env.GAX_LEGAL_SIREN, e: process.env.GAX_CONTACT_EMAIL };
    process.env.GAX_LEGAL_NAME = "Exemple SAS"; process.env.GAX_LEGAL_SIREN = "123 456 789"; process.env.GAX_CONTACT_EMAIL = "  ";
    const o = legal();
    check("mentions légales : surcharge par variables GAX_LEGAL_* (valeur vide ignorée)", o.publisher === "Exemple SAS" && o.registration === "123 456 789" && o.email === "essential.network.shop@gmail.com", o);
    for (const [k, v] of [["GAX_LEGAL_NAME", saved.n], ["GAX_LEGAL_SIREN", saved.s], ["GAX_CONTACT_EMAIL", saved.e]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
  const cBad = await req("POST", "/site/contact", { name: "A", email: "pas-un-email", message: "court" });
  check("contact : e-mail invalide -> 400", cBad.status === 400, cBad);
  const cOk = await req("POST", "/site/contact", { name: "Florian", email: "florian@example.com", subject: "Question", message: "Bonjour, j'adore GAX, une question sur Elite." });
  check("contact : message enregistré -> 201", cOk.status === 201 && cOk.data.received === true, cOk);

  const sess0 = await req("GET", "/auth/session");
  check("session publique sans cookie -> 200 non authentifié", sess0.status === 200 && sess0.data.authenticated === false, sess0);
  // ================= Services exclusifs =================
  const exNo = await req("GET", "/exclusive/elite");
  check("services exclusifs protégés -> 401", exNo.status === 401, exNo.status);
  const bob = await req("POST", "/auth/signup", { email: "bob@ex.com", username: "bob", password: "bobSecret123" });
  const cb = bob.cookie;
  const bw = await req("POST", "/wallet/create", { address: "0x1111111111111111111111111111111111111111", label: "Bob", network: "ethereum" }, cb);
  const bwid = bw.data.wallet.id;
  const sess1 = await req("GET", "/auth/session", undefined, cb);
  check("session authentifiée (sans fuite de hash)", sess1.data.authenticated === true && sess1.data.user.username === "bob" && !JSON.stringify(sess1.data).includes("passwordHash"), sess1.data);

  const el0 = await req("GET", "/exclusive/elite", undefined, cb);
  check("Elite : inactif par défaut, 5 avantages, aucune offre payante", el0.data.active === false && el0.data.perks.length === 5 && el0.data.offers.subscription === undefined && el0.data.offers.season?.gemsBonusPct === 25, el0.data);
  const elPay = await req("POST", "/exclusive/elite/checkout", {}, cb);
  check("Elite : aucun paiement possible -> 410", elPay.status === 410 && elPay.data.error === "no_payment", elPay);
  const elGems = await req("POST", "/exclusive/elite/gems", {}, cb);
  check("Elite : gemmes insuffisantes -> 402", elGems.status === 402, elGems);

  // Coffre : non-Elite -> coffre Élite verrouillé
  const v0 = await req("GET", "/exclusive/vault", undefined, cb);
  check("Coffre : 3 coffres, probabilités publiées = 100 %", v0.data.chests.length === 3 && v0.data.chests.every((c) => Math.abs(Object.values(c.odds).reduce((s, x) => s + x, 0) - 100) < 1e-9), v0.data.chests);
  check("Coffre Élite verrouillé sans Elite", v0.data.chests.find((c) => c.id === "elite").locked === true);
  const vLocked = await req("POST", "/exclusive/vault/open", { chestId: "elite" }, cb);
  check("Coffre Élite sans Elite -> 403", vLocked.status === 403, vLocked);
  const vd = await req("POST", "/exclusive/vault/open", { chestId: "daily" }, cb);
  check("Coffre quotidien ouvert -> objet + rareté", vd.status === 200 && !!vd.data.item?.name && !!vd.data.item?.rarityLabel && vd.data.vault.stats.opens === 1, vd.data);
  const vd2 = await req("POST", "/exclusive/vault/open", { chestId: "daily" }, cb);
  check("Coffre quotidien : recharge -> 429", vd2.status === 429 && !!vd2.data.readyAt, vd2);
  const vUnknown = await req("POST", "/exclusive/vault/open", { chestId: "nope" }, cb);
  check("Coffre inconnu -> 400", vUnknown.status === 400, vUnknown);
  await req("POST", "/rewards/gift/claim", {}, cb); // +200 gemmes
  const vn = await req("POST", "/exclusive/vault/open", { chestId: "neon" }, cb);
  check("Coffre Néon : 120 gemmes débitées", vn.status === 200 && vn.data.vault.gems === 80, vn.data.vault?.gems);

  // Elite : essai gratuit unique
  const tr = await req("POST", "/exclusive/elite/trial", {}, cb);
  check("Elite : essai 7 jours activé", tr.status === 200 && tr.data.active === true && tr.data.plan === "trial" && tr.data.daysLeft === 7, tr.data);
  const tr2 = await req("POST", "/exclusive/elite/trial", {}, cb);
  check("Elite : essai déjà utilisé -> 409", tr2.status === 409, tr2);
  const v1 = await req("GET", "/exclusive/vault", undefined, cb);
  check("Elite : coffre Élite déverrouillé, coffre quotidien en 12 h", v1.data.elite === true && v1.data.chests.find((c) => c.id === "elite").locked === false, v1.data.chests);

  // Saison : quêtes basées sur de vraies actions
  const s0 = await req("GET", "/exclusive/season", undefined, cb);
  check("Saison : 8 quêtes + saison courante", s0.data.quests.length === 8 && /^Saison /.test(s0.data.season.name) && s0.data.points === 0, s0.data.season);
  check("Saison : progression coffres = 2/3", s0.data.quests.find((q) => q.id === "q_vault3").progress === 2);
  check("Saison : bonus Elite +25 % gemmes", s0.data.quests.find((q) => q.id === "q_swap1").reward.gems === 50, s0.data.quests.find((q) => q.id === "q_swap1"));
  const qNot = await req("POST", "/exclusive/season/claim", { questId: "q_swap1" }, cb);
  check("Quête non terminée -> 400", qNot.status === 400 && qNot.data.error === "not_completed", qNot);
  await req("POST", "/wallet/deposit", { walletId: bwid, symbol: "USDT", amount: 300 }, cb);
  await req("POST", "/trade/swap", { from: "USDT", to: "ETH", amount: 40 }, cb);
  const qOk = await req("POST", "/exclusive/season/claim", { questId: "q_swap1" }, cb);
  check("Quête terminée réclamée (+90 points, +50 gemmes)", qOk.status === 200 && qOk.data.reward.sp === 90 && qOk.data.reward.gems === 50 && qOk.data.status.points === 90, qOk.data);
  const qDup = await req("POST", "/exclusive/season/claim", { questId: "q_swap1" }, cb);
  check("Quête déjà réclamée -> 409", qDup.status === 409, qDup);
  const lb = await req("GET", "/exclusive/leaderboard", undefined, cb);
  check("Classement réel : bob 1er avec 90 points", lb.data.top[0]?.username === "bob" && lb.data.top[0].points === 90 && lb.data.top[0].me === true && lb.data.me.rank === 1, lb.data);
  check("Classement : aucun joueur fictif", lb.data.top.every((r) => ["bob", "alice"].includes(r.username)), lb.data.top);

  // Profil joueur & estimation d'inventaire
  const pr = await req("GET", "/exclusive/profile", undefined, cb);
  const earned = (id) => pr.data.badges.find((b) => b.id === id)?.earned;
  check("Profil : niveau, titre, badges (Elite + Stratège obtenus)", pr.data.level >= 1 && !!pr.data.title && earned("elite") && earned("trader") && !earned("fortress"), pr.data);
  check("Profil : stats coffre/saison", pr.data.stats.vaultOpens === 2 && pr.data.stats.seasonPoints === 90 && pr.data.stats.seasonRank === 1, pr.data.stats);
  const val = await req("GET", "/exclusive/valuation", undefined, cb);
  check("Estimation : total > 0, crypto + collection + historique", val.status === 200 && val.data.totalUsd > 0 && val.data.crypto.length >= 1 && val.data.collection.items >= 1 && val.data.history.length === 1, val.data);
  check("Estimation : sources réel/virtuel explicites", val.data.crypto.every((c) => ["real", "virtual"].includes(c.source)) && typeof val.data.note === "string");
  check("Estimation : token GAX toujours virtuel", val.data.crypto.filter((c) => c.symbol === "GAX").every((c) => c.source === "virtual"));

  // Production : le code de réinitialisation n'est jamais renvoyé (pas d'e-mail => pas de prise de compte possible)
  process.env.NODE_ENV = "production";
  const rsProd = await req("POST", "/auth/reset", { email: "bob@ex.com" });
  const rsProdNone = await req("POST", "/auth/reset", { email: "personne@ex.com" });
  delete process.env.NODE_ENV;
  check("production : aucun code de reset exposé", rsProd.status === 200 && rsProd.data.code === undefined && rsProd.data.taskId === undefined, rsProd.data);
  check("production : réponse identique compte existant/inexistant", JSON.stringify(rsProd.data) === JSON.stringify(rsProdNone.data));
  // Production : le code de vérification d'e-mail n'est jamais exposé
  process.env.NODE_ENV = "production";
  const dave = await req("POST", "/auth/signup", { email: "dave@ex.com", username: "dave", password: "daveSecret12" });
  const daveCode = await req("GET", "/auth/email-code", undefined, dave.cookie);
  const resendOff = await req("POST", "/auth/email-code/send", {}, dave.cookie);
  const simProd = await req("POST", "/activity/simulate-inactivity", { days: 3 }, dave.cookie);
  delete process.env.NODE_ENV;
  check("production : signup sans code de vérification exposé", dave.status === 201 && dave.data.emailVerification?.code === undefined && dave.data.emailVerification?.taskId, dave.data.emailVerification);
  check("production : /auth/email-code ne renvoie pas le code", daveCode.status === 200 && daveCode.data.code === null, daveCode.data);
  check("sans service e-mail : renvoi de code -> 503 mail_disabled", resendOff.status === 503 && resendOff.data.error === "mail_disabled", resendOff.data);
  check("production : outil de simulation d'inactivité indisponible", simProd.status === 404, simProd.status);
  // Vérification d'e-mail : le code d'un autre compte est refusé
  const aliceTask = su.data.emailVerification;
  const crossVerify = await req("POST", "/profile/verify-email", { taskId: aliceTask.taskId, code: aliceTask.code }, dave.cookie);
  check("vérification e-mail : tâche d'un autre compte refusée", crossVerify.status === 400, crossVerify.data);
  // Vidéo de bienvenue : drapeau posé une seule fois, exposé dans la session
  const ws0 = await req("GET", "/auth/session", undefined, dave.cookie);
  const ws1 = await req("POST", "/auth/welcome-seen", {}, dave.cookie);
  const ws2 = await req("POST", "/auth/welcome-seen", {}, dave.cookie);
  const ws3 = await req("GET", "/auth/session", undefined, dave.cookie);
  check("vidéo de bienvenue : non vue -> vue (drapeau stable)", ws0.data.user.welcomeVideoSeenAt === null && !!ws1.data.welcomeVideoSeenAt && ws1.data.welcomeVideoSeenAt === ws2.data.welcomeVideoSeenAt && ws3.data.user.welcomeVideoSeenAt === ws1.data.welcomeVideoSeenAt, [ws0.data.user, ws1.data, ws3.data.user]);
  // E-mails transactionnels (Resend simulé localement) : code envoyé par e-mail, jamais renvoyé par l'API
  const realFetch = global.fetch; const mails = [];
  global.fetch = async (u, o) => {
    if (String(u).startsWith("https://api.resend.com/")) { mails.push(JSON.parse(o.body)); return new Response(JSON.stringify({ id: "em_" + mails.length }), { status: 200, headers: { "Content-Type": "application/json" } }); }
    return realFetch(u, o);
  };
  process.env.GAX_RESEND_API_KEY = "re_test"; process.env.GAX_MAIL_FROM = "GAX <bienvenue@exemple.fr>";
  const erin = await req("POST", "/auth/signup", { email: "erin@ex.com", username: "erin", password: "erinSecret12" });
  await new Promise((r) => setTimeout(r, 50));
  const vMail = mails.find((m) => m.to.includes("erin@ex.com"));
  const vCode = vMail && (vMail.text.match(/\b(\d{6})\b/) || [])[1];
  check("e-mail : signup -> e-mail de vérification envoyé, code absent de la réponse", erin.data.emailVerification?.delivery === "email" && erin.data.emailVerification?.code === undefined && !!vCode, { ev: erin.data.emailVerification, mails: mails.length });
  const erinVerify = await req("POST", "/profile/verify-email", { code: vCode }, erin.cookie);
  check("e-mail : code reçu -> adresse vérifiée", erinVerify.status === 200 && erinVerify.data.verified === true, erinVerify.data);
  const rsMail = await req("POST", "/auth/reset", { email: "erin@ex.com" });
  const rsMailNone = await req("POST", "/auth/reset", { email: "inconnu@ex.com" });
  await new Promise((r) => setTimeout(r, 50));
  const rMail = mails.filter((m) => m.to.includes("erin@ex.com")).pop();
  const rCode = rMail && (rMail.text.match(/\b(\d{6})\b/) || [])[1];
  check("e-mail : reset -> code par e-mail, jamais dans la réponse", rsMail.data.emailDelivery === true && rsMail.data.code === undefined && !!rsMail.data.taskId && rCode && rCode !== vCode, rsMail.data);
  check("e-mail : reset compte inconnu -> même forme de réponse, aucun e-mail", rsMailNone.data.emailDelivery === true && !!rsMailNone.data.taskId && !mails.some((m) => m.to.includes("inconnu@ex.com")));
  const rsApply = await req("POST", "/auth/reset/apply", { taskId: rsMail.data.taskId, code: rCode, newPassword: "erinNouveau34" });
  const erinLogin = await req("POST", "/auth/login", { identifier: "erin", password: "erinNouveau34" });
  check("e-mail : nouveau mot de passe appliqué avec le code reçu", rsApply.status === 200 && erinLogin.status === 200, [rsApply.data, erinLogin.status]);
  delete process.env.GAX_RESEND_API_KEY; delete process.env.GAX_MAIL_FROM; global.fetch = realFetch;

  const wsAnon = await req("POST", "/auth/welcome-seen", {});
  check("vidéo de bienvenue : drapeau protégé (401 sans session)", wsAnon.status === 401, wsAnon.status);

  // sécurité : en-têtes
  const hr = await fetch("http://127.0.0.1:45123/healthz");
  check("header CSP présent", !!hr.headers.get("content-security-policy"), hr.headers.get("content-security-policy"));
  check("header X-Content-Type-Options", hr.headers.get("x-content-type-options") === "nosniff");

  // seed jamais présent dans les réponses API
  check("aucun mot de passe/hash exposé", !JSON.stringify(games.data).includes("passwordHash"));

  // ---------- Activité en direct (tableau de bord privé) ----------
  const B = "http://127.0.0.1:45123/api";
  const adm = (p, opts = {}) => fetch(B + p, { ...opts, headers: { ...(opts.headers || {}), Authorization: "Bearer " + ADMIN } });
  const l0 = await fetch(B + "/admin/live/snapshot");
  check("admin direct sans token -> 404 (existence non révélée)", l0.status === 404);
  const l1 = await fetch(B + "/admin/live/snapshot", { headers: { Authorization: "Bearer " + ADMIN.slice(0, -1) + "Q" } });
  check("admin direct mauvais token -> 404", l1.status === 404);
  const l1o = await fetch(B + "/admin/live/snapshot", { method: "OPTIONS", headers: { Origin: "https://live.exemple.fr", "Access-Control-Request-Method": "GET" } });
  check("admin direct : aucun CORS (préflight sans en-tête Access-Control)", !l1o.headers.get("access-control-allow-origin"), l1o.status);
  // Présence : visiteur anonyme + joueur connecté
  const sidAnon = "anonVisitor0000000001", sidBob = "bobTab00000000000001";
  const bt = await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (iPhone)" }, body: JSON.stringify({ sid: sidAnon, view: "landing" }) });
  check("pulsation de présence anonyme -> 204", bt.status === 204);
  await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cb }, body: JSON.stringify({ sid: sidBob, view: "jeux", device: "desktop" }) });
  for (let i = 0; i < 70; i++) await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid: sidAnon, view: "landing" }) });
  const lastBeat = await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sid: sidAnon, view: "landing" }) });
  check("pulsations exemptées du limiteur global (70+ sans 429)", lastBeat.status === 204, lastBeat.status);
  // Action sans événement métier dédié : déconnexion (journalisée génériquement)
  const tmpLog = await req("POST", "/auth/login", { identifier: "erin", password: "erinNouveau34" });
  await req("POST", "/auth/logout", {}, tmpLog.cookie);
  const ls = await adm("/admin/live/snapshot?limit=2000").then((r) => r.json());
  check("instantané admin (200) : en ligne = 1 connecté + 1 visiteur", ls.ok === true && ls.online.users === 1 && ls.online.visitors === 1 && ls.online.byDevice.mobile === 1, ls.online);
  check("répartition par vue (landing, jeux)", ls.online.byView.some((v) => v.view === "jeux") && ls.online.byView.some((v) => v.view === "landing"), ls.online.byView);
  const types = new Set(ls.events.map((x) => x.type));
  const want = ["account.created", "auth.login", "auth.logout", "auth.failed", "vault.opened", "game.convert", "trade.swap", "wallet.send", "market.purchased", "engagement.submitted", "engagement.post", "engagement.pending", "engagement.rejected", "elite.activated", "game.connected", "page.view"];
  const missing = want.filter((t) => !types.has(t));
  check("événements émis par les actions clés (inscription, connexion/déconnexion, coffre, conversion, swap, transfert, achat, airdrop soumis/validé/en attente/refusé, Elite, monde, vue)", missing.length === 0, missing);
  const blob = JSON.stringify(ls);
  check("aucun e-mail complet, hash, token de session ni IP dans l'instantané", !/alice@ex\.com|bob@ex\.com|passwordHash|gax_session|127\.0\.0\.1|::1/.test(blob) && !blob.includes(ADMIN), blob.match(/[\w.]+@[\w.]+/g));
  check("compteurs du jour (inscriptions, conversions, coffres, airdrops)", ls.today.signups >= 2 && ls.today.conversions >= 1 && ls.today.vaults >= 1 && ls.today.airdropsValidated >= 1, ls.today);
  // Flux SSE : ticket à usage unique, puis diffusion en direct d'une action
  const tkr = await adm("/admin/live/ticket", { method: "POST" });
  const tkj = await tkr.json();
  check("ticket admin (201)", tkr.status === 201 && typeof tkj.ticket === "string");
  const ac = new AbortController();
  const sres = await fetch(B + "/admin/live/stream?ticket=" + encodeURIComponent(tkj.ticket), { signal: ac.signal });
  check("flux SSE ouvert (text/event-stream)", sres.status === 200 && /text\/event-stream/.test(sres.headers.get("content-type")), sres.status);
  const reader = sres.body.getReader();
  let sseText = "";
  const readUntil = async (re, ms) => { const t0 = Date.now(); while (!re.test(sseText) && Date.now() - t0 < ms) { const { value, done } = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r({ value: null }), 300))]); if (done) break; if (value) sseText += Buffer.from(value).toString("utf8"); } return re.test(sseText); };
  check("SSE : instantané initial (event: hello)", await readUntil(/event: hello/, 3000));
  await req("POST", "/wallet/deposit", { walletId: (await req("GET", "/wallet", undefined, cb)).data.wallets[0].id, symbol: "USDT", amount: 5 }, cb);
  check("SSE : action diffusée en direct (recharge -> wallet.deposit)", await readUntil(/wallet\.deposit/, 3000), sseText.slice(-300));
  ac.abort();
  const reuse = await fetch(B + "/admin/live/stream?ticket=" + encodeURIComponent(tkj.ticket));
  check("ticket réutilisé -> 404", reuse.status === 404);

  // ---------- Analytique détaillée (GAX Live v2) ----------
  const ws = await fetch(B + "/auth/welcome-seen", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cb }, body: JSON.stringify({ pct: 97, completed: true }) });
  check("vidéo de bienvenue : pourcentage vu enregistré (200)", ws.status === 200, ws.status);
  await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36", "Accept-Language": "fr-BE,fr;q=0.9" }, body: JSON.stringify({ sid: "utmVisitor0000000001", view: "landing", device: "desktop", ref: "www.google.com", utm: { s: "Discord", m: "social", c: "lancement" } }) });
  await fetch(B + "/presence/beat", { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0 HeadlessChrome/131.0" }, body: JSON.stringify({ sid: "botVisitor0000000001", view: "landing" }) });
  for (const p of ["/admin/live/analytics", "/admin/live/user?key=u_0000000000", "/admin/live/export?kind=events"]) {
    const r0 = await fetch(B + p);
    const r1 = await fetch(B + p, { headers: { Authorization: "Bearer " + ADMIN.slice(0, -1) + "Q" } });
    check("analytique " + p.split("?")[0] + " sans token / mauvais token -> 404", r0.status === 404 && r1.status === 404, [r0.status, r1.status]);
  }
  const an = await adm("/admin/live/analytics?range=24h");
  const aj = await an.json();
  check("analytique (200) : KPI, chronologie 24 tranches, entonnoir, rétention", an.status === 200 && aj.ok && aj.timeline.length === 24 && aj.funnel.steps.length === 5 && Array.isArray(aj.retention) && aj.kpis.signups.v >= 2, an.status);
  check("analytique : volumes GAX issus des métadonnées (conversion, swap, transfert, vente)", aj.kpis.convGax.v > 0 && aj.kpis.swapGax.v > 0 && aj.kpis.transferGax.v > 0 && aj.kpis.sales.v >= 1, [aj.kpis.convGax, aj.kpis.swapGax, aj.kpis.transferGax, aj.kpis.sales]);
  check("analytique : monde converti et paire de swap", aj.economy.byGame.length >= 1 && aj.economy.swapPairs.length >= 1, aj.economy);
  check("analytique : source UTM + pays estimé par la langue (BE), robot exclu", aj.acquisition.channels.some((c) => c.k === "Campagne (UTM)") && aj.geo.countries.some((c) => c.k === "BE") && !aj.tech.browsers.some((x) => /headless/i.test(x.k)), [aj.acquisition.channels, aj.geo.countries]);
  check("analytique : vidéo de bienvenue (onboarding.welcome) comptée", aj.types.some((t) => t.type === "onboarding.welcome"), aj.types.map((t) => t.type));
  check("analytique : santé (requêtes API, p50, persistance)", aj.health.rq > 0 && aj.health.p50 != null && aj.health.persistence === "local" && aj.health.endpoints.length > 0, { rq: aj.health.rq, p50: aj.health.p50 });
  const ablob = JSON.stringify(aj);
  check("analytique : aucun e-mail, hash, cookie, IP ni identifiant de session brut", !/@ex\.com|passwordHash|gax_session|127\.0\.0\.1|::1|anonVisitor0000000001|bobTab0000/.test(ablob) && !ablob.includes(ADMIN), ablob.match(/[\w.]+@[\w.]+/g));
  const bobActor = aj.actors.find((x) => x.name === "bob");
  check("analytique : acteurs pseudonymisés (clé u_…)", bobActor && /^u_[0-9a-f]{10}$/.test(bobActor.key), aj.actors.slice(0, 3));
  const af = await adm("/admin/live/analytics?range=24h&type=trade.swap&device=desktop").then((r) => r.json());
  check("analytique : filtres appliqués (type)", af.types.every((t) => t.type === "trade.swap") && af.filters.type === "trade.swap");
  if (bobActor) {
    const fu = await adm("/admin/live/user?key=" + bobActor.key);
    const fj = await fu.json();
    check("fiche joueur (200) pseudonymisée, sans e-mail", fu.status === 200 && fj.key === bobActor.key && fj.welcome && fj.welcome.pct >= 97 && !/@ex\.com/.test(JSON.stringify(fj)), fj.welcome);
  }
  check("fiche : clé inconnue -> 404, clé invalide -> 404", (await adm("/admin/live/user?key=u_0000000000")).status === 404 && (await adm("/admin/live/user?key=../../etc")).status === 404);
  const ex = await adm("/admin/live/export?kind=sessions&range=24h");
  const exBuf = Buffer.from(await ex.arrayBuffer());
  const exTxt = exBuf.toString("utf8"); // Buffer conserve le BOM (fetch().text() le retire)
  check("export CSV sessions (text/csv, attachment, BOM, en-tête)", ex.status === 200 && /text\/csv/.test(ex.headers.get("content-type")) && /attachment; filename="gax-sessions-24h-\d{4}-\d{2}-\d{2}\.csv"/.test(ex.headers.get("content-disposition")) && exTxt.startsWith("\uFEFFdebut_paris;"), [ex.status, ex.headers.get("content-disposition")]);
  const ex2 = await adm("/admin/live/export?kind=events&range=24h").then((r) => r.text());
  check("export CSV événements sans e-mail ni IP", ex2.includes("trade.swap") && !/@ex\.com|127\.0\.0\.1/.test(ex2));

  // persistance distante Supabase : écriture et restauration du snapshot, preuves comprises
  const { DB } = require("../lib/db");
  const remoteDir = fs.mkdtempSync(path.join(os.tmpdir(), "gax-remote-"));
  const restoredDir = fs.mkdtempSync(path.join(os.tmpdir(), "gax-restored-"));
  let remoteRow = null;
  let failRemoteWrites = false;
  const remoteServer = http.createServer((request, response) => {
    if (request.headers.apikey !== "test-service-key") {
      response.writeHead(401).end();
      return;
    }
    if (request.method === "GET") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(remoteRow ? [remoteRow] : []));
      return;
    }
    if (request.method === "POST") {
      if (failRemoteWrites) {
        response.writeHead(503).end();
        return;
      }
      const chunks = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        remoteRow = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        response.writeHead(201).end();
      });
      return;
    }
    response.writeHead(405).end();
  });
  await new Promise((resolve) => remoteServer.listen(0, "127.0.0.1", resolve));
  process.env.GAX_SUPABASE_URL = "http://127.0.0.1:" + remoteServer.address().port;
  process.env.GAX_SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  let remoteDb;
  let restoredDb;
  try {
    remoteDb = new DB(remoteDir);
    await remoteDb.initialize();
    const proofDir = path.join(remoteDir, "proofs");
    fs.mkdirSync(proofDir, { recursive: true });
    const proofName = "test_pf_abc.png";
    fs.writeFileSync(path.join(proofDir, proofName), Buffer.from("proof-image"));
    remoteDb.insert("users", { id: "persistent-user", username: "persisted" });
    remoteDb.insert("proofs", { id: "proof-test", file: proofName });
    await remoteDb.flush();
    check("snapshot distant envoyé", remoteRow?.snapshot?.tables?.users?.["persistent-user"]?.username === "persisted");

    restoredDb = new DB(restoredDir);
    await restoredDb.initialize();
    check("snapshot distant restauré au démarrage", restoredDb.get("users", "persistent-user")?.username === "persisted");
    check("fichier de preuve restauré", fs.readFileSync(path.join(restoredDir, "proofs", proofName), "utf8") === "proof-image");

    failRemoteWrites = true;
    remoteDb.insert("events", { id: "remote-error-test" });
    let persistenceError = false;
    try { await remoteDb.flush(); } catch { persistenceError = true; }
    check("échec de sauvegarde distante signalé", persistenceError);
  } finally {
    if (remoteDb) remoteDb.close();
    if (restoredDb) restoredDb.close();
    delete process.env.GAX_SUPABASE_URL;
    delete process.env.GAX_SUPABASE_SERVICE_ROLE_KEY;
    await new Promise((resolve) => remoteServer.close(resolve));
    fs.rmSync(remoteDir, { recursive: true, force: true });
    fs.rmSync(restoredDir, { recursive: true, force: true });
  }

  console.log(`\nRésultat : ${passes} OK, ${failures} échecs.`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
