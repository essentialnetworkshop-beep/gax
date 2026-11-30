"use strict";
// GAX — Moteur d'analyse du marché crypto (Phase 9, Mode Arena).
//
// Objectif : donner au marché mondial un système d'analyse ULTRA OBJECTIF :
//   • un score 0–100 par actif, calculé de façon 100 % transparente à partir
//     de données chiffrées (prix, momentum, liquidité, stabilité, opportunité),
//     avec pondérations fixes exposées (méthode visible dans l'UI) ;
//   • 4 « suggestions » (opportunités / momentum / à surveiller / à éviter)
//     générées automatiquement — jamais un conseil subjectif, toujours des
//     raisons chiffrées et traçables ;
//   • une surcouche GÉOPOLITIQUE curatée (événements macro avec sentiment
//     par secteur) qui module l'analyse, clairement séparée des données
//     chiffrées (qualitatif ≠ quantitatif) ;
//   • un régime de risque OBJECTIF (risk-on/off) calculé depuis les données
//     réelles (dominance BTC, variations 24 h/7 j, sentiment global).
//
// Avertissement permanent (méthode + UI) : ce n'est PAS un conseil
// financier — c'est un outil d'observation objectif.

const { clamp } = require("./util");

// ---------- Classification sectorielle (curatée, honnête) ----------
const SECTOR_RULES = [
  { id: "Majeurs", sym: ["BTC", "ETH", "BNB", "XRP", "SOL", "LTC", "BCH", "DOGE", "ADA", "TRX", "TON", "SHIB", "ETC"] },
  { id: "Stables", sym: ["USDT", "USDC", "DAI", "USDS", "PYUSD", "USDE", "TUSD", "FDUSD", "USDP", "USD1", "USDF", "GUSD", "BUSD", "FRAX", "USDP"] },
  { id: "L1 / Smart-contract", sym: ["AVAX", "APT", "NEAR", "TON", "ATOM", "HBAR", "INJ", "TIA", "SEI", "ICP", "ALGO", "VET", "XTZ", "EOS", "THETA", "KAS", "SUI", "IOTA", "KSM", "XMR", "FIRO"] },
  { id: "L2 / Scaling", sym: ["ARB", "OP", "MATIC", "POL", "MANTA", "DYM", "STRK", "ZK", "IMX", "BLAST", "LINEA", "MNT"] },
  { id: "DeFi", sym: ["UNI", "AAVE", "MKR", "CRV", "COMP", "LRC", "SNX", "DYDX", "PENDLE", "GMX", "BOME", "JTO", "ENA", "JUP", "RAY", "SUSHI"] },
  { id: "Oracles & Infra", sym: ["LINK", "PYTH", "FET", "GRT", "BNT", "ENS", "FIL", "TAO", "WLD", "AGL", "RGT"] },
  { id: "Gaming / Meme / RWA", sym: ["GALA", "AXS", "MANA", "SAND", "CHZ", "ENJ", "ONDO", "PNUT", "NOT", "WIF", "BONK", "PEPE", "FLOKI", "MEW", "TRUMP", "FARTCOIN", "BRETT", "TOSHI", "GTC"] },
];
const SECTOR_DEFAULT = "Autres";

function classifySector(symbol, name) {
  const s = String(symbol || "").toUpperCase();
  for (const r of SECTOR_RULES) if (r.sym.includes(s)) return r.id;
  return SECTOR_DEFAULT;
}

// ---------- Climat géopolitique sélectionné par l'équipe (avis qualitatif, daté) ----------
// sentiment : -5..+15 (impact estimé sur le secteur)
const GEOPOLITICAL_EVENTS = [
  { id: "fed", label: "Taux d'intérêt des banques centrales (Fed, BCE)", horizon: "court", sentiment: -5, affected: ["Majeurs", "L1 / Smart-contract", "L2 / Scaling", "DeFi"], note: "Quand les taux sont élevés, les actifs risqués souffrent. Quand on attend une baisse des taux, la crypto tire son épingle du jeu. À suivre de près." },
  { id: "etf", label: "Entrée de l'argent des grands investisseurs (ETF spot)", horizon: "court", sentiment: 15, affected: ["Majeurs"], note: "L'argent qui entre dans les ETF Bitcoin/Ethereum fait monter les gros coins. Le moindre retrait pèse immédiatement sur le prix." },
  { id: "mining", label: "Coût de l'énergie et règles du minage", horizon: "moyen", sentiment: -10, affected: ["Majeurs"], note: "Des énergies chères ou des interdictions de minage pèsent sur la production de Bitcoin." },
  { id: "china", label: "Tensions entre la Chine et les États-Unis", horizon: "moyen", sentiment: -5, affected: ["Majeurs", "Autres"], note: "Quand les tensions montent, les investisseurs se font prudents et vendent leurs actifs risqués. Les cryptos stables s'en sortent mieux." },
  { id: "sanctions", label: "Sanctions et conflits (Ukraine, Moyen-Orient)", horizon: "moyen", sentiment: -10, affected: ["Majeurs", "Stables"], note: "En temps de choc, les gens fuient vers l'or et les cryptos stables, puis la crypto se reprend après la panique." },
  { id: "regulation", label: "Lois et encadrement (MiCA en Europe, décisions aux US)", horizon: "long", sentiment: 5, affected: ["L1 / Smart-contract", "L2 / Scaling", "DeFi"], note: "Des règles claires rassurent les investisseurs. Les coins non conformes sont mis à l'écart." },
  { id: "ai", label: "Vague de l'IA et investissements informatiques", horizon: "long", sentiment: 10, affected: ["Oracles & Infra", "Gaming / Meme / RWA"], note: "L'IA booste les coins du secteur (FET, TAO, RNDR, WLD) : les investissements mondiaux dans l'informatique dopent ce narratif." },
  { id: "elections", label: "Élections de 2026", horizon: "long", sentiment: 0, affected: ["Majeurs", "Stables"], note: "Les candidats pro ou anti-crypto créent de la volatilité pendant la campagne, avec des retournements possibles au vote." },
];

/** Overlay par secteur : somme des sentiments des événements qui l'affectent (plafonné ±30). */
function sectorOverlays() {
  const out = {};
  for (const r of SECTOR_RULES) out[r.id] = 0;
  out[SECTOR_DEFAULT] = 0;
  for (const ev of GEOPOLITICAL_EVENTS) {
    for (const sec of ev.affected) {
      if (sec in out) out[sec] = clamp(out[sec] + ev.sentiment, -30, 30);
    }
  }
  return out;
}

function sectorEvents() {
  const out = {};
  for (const r of SECTOR_RULES) out[r.id] = [];
  out[SECTOR_DEFAULT] = [];
  for (const ev of GEOPOLITICAL_EVENTS) for (const sec of ev.affected) if (sec in out) out[sec].push(ev.id);
  return out;
}

// ---------- Moteur d'analyse ----------
class CryptoAnalysisService {
  constructor(market) {
    this.feed = market;
    this.overlays = sectorOverlays();
    this.sectorEvents = sectorEvents();
    this.WEIGHTS = { momentum: 30, quality: 25, liquidity: 15, stability: 15, opportunity: 15 };
  }

  method() {
    return {
      pillars: [
        { key: "momentum", weight: this.WEIGHTS.momentum, how: "L'élan du prix : on regarde la hausse ou la baisse sur 24 h, 7 jours et 30 jours. Les variations récentes comptent le plus." },
        { key: "quality", weight: this.WEIGHTS.quality, how: "La solidité : place du coin dans le classement par taille, quantité de pièces en circulation, secteur connu." },
        { key: "liquidity", weight: this.WEIGHTS.liquidity, how: "La facilité à acheter ou vendre : le volume échangé en 24 h par rapport à la taille du coin (la zone saine est 5–30 %)." },
        { key: "stability", weight: this.WEIGHTS.stability, how: "La calme du prix : l'écart entre le plus haut et le plus bas des dernières 24 h. Plus l'écart est petit, plus c'est stable." },
        { key: "opportunity", weight: this.WEIGHTS.opportunity, how: "Le potentiel de rebond : distance au plus haut historique (un coin « cassé » peut remonter plus) + l'actualité géopolitique de son secteur." },
      ],
      verdicts: [
        { min: 75, label: "BON PROFIL", tone: "ok" },
        { min: 60, label: "À SUIVRE", tone: "warn" },
        { min: 45, label: "MI-FIGURE", tone: "" },
        { min: 30, label: "PROFIL FAIBLE", tone: "danger" },
        { min: 0, label: "MIEUX L'ÉVITER", tone: "danger" },
      ],
      formula: "Chaque critère est noté de 0 à 1, puis multiplié par son poids. Score final (sur 100) = 30 (élan) + 25 (solidité) + 15 (liquidité) + 15 (calme) + 15 (potentiel).",
      dataSources: "Prix, volumes et tailles de marché : CoinGecko + Binance (données réelles). Climat géopolitique : informations sélectionnées par l'équipe (avis qualitatif, clairement séparé des chiffres).",
      disclaimer: "En clair : c'est un tableau de bord pour vous informer, pas un conseil d'investissement. La crypto est très volatile : ce qui a marché par le passé ne garantit pas l'avenir.",
    };
  }

  /** Régime de risque OBJECTIF : calculé sur les données réelles (dominance + variations). */
  regime() {
    const g = this.feed.globalInfo() || {};
    const coins = this.feed.top(250);
    const st = this.feed.status();
    if (st.mode === "offline") {
      return { regime: "indéterminé", score: 0, virtual: true, drivers: ["Données réelles indisponibles — régime non calculé."], asOf: null };
    }
    const majorMoves = coins.filter((c) => ["BTC", "ETH", "SOL", "XRP"].includes(c.symbol) && c.change24h != null).map((c) => c.change24h);
    const btc7 = coins.find((c) => c.symbol === "BTC")?.change7d ?? 0;
    const eth7 = coins.find((c) => c.symbol === "ETH")?.change7d ?? 0;
    const avg24 = majorMoves.length ? majorMoves.reduce((a, b) => a + b, 0) / majorMoves.length : (g.change24h ?? 0);
    const avg7 = (btc7 + eth7) / 2;
    const drivers = [];
    let score = 0;
    if (g.change24h != null) { score += g.change24h * 4; drivers.push((g.change24h >= 0 ? "Valeur totale du marché 24 h : +" : "Valeur totale du marché 24 h : ") + g.change24h.toFixed(1) + " %"); }
    if (avg24 !== 0) { score += avg24 * 3; drivers.push((avg24 >= 0 ? "Moyenne des gros coins 24 h : +" : "Moyenne des gros coins 24 h : ") + avg24.toFixed(1) + " %"); }
    if (avg7 !== 0) { score += avg7 * 1.5; drivers.push("BTC et ETH sur 7 jours : " + (avg7 >= 0 ? "+" : "") + avg7.toFixed(1) + " %"); }
    if (g.btcDominance != null) {
      if (g.btcDominance >= 56) { score -= 8; drivers.push("Le Bitcoin pèse lourd sur le marché (" + g.btcDominance.toFixed(1) + " %) : l'argent se retire sur les coins les plus sûrs"); }
      else if (g.btcDominance <= 50) { score += 8; drivers.push("Le Bitcoin pèse moins sur le marché (" + g.btcDominance.toFixed(1) + " %) : l'argent part vers les autres coins"); }
    }
    score = clamp(Math.round(score), -100, 100);
    const regime = score >= 15 ? "risk-on" : score <= -15 ? "risk-off" : "neutre";
    return { regime, score, drivers, virtual: st.mode === "replay", asOf: g.asOf || null };
  }

  /** Score détaillé d'un actif (règles fixes, données chiffrées + surcouche géo). */
  scoreRow(row, overlays = this.overlays) {
    const isStable = classifySector(row.symbol, row.name) === "Stables";
    const c24 = Number(row.change24h) || 0;
    const c7 = Number(row.change7d);
    const c7v = Number.isFinite(c7) ? c7 : null;
    const c30 = Number(row.change30d);
    const c30v = Number.isFinite(c30) ? c30 : null;
    const rank = row.rank || 999;
    const volMcap = row.marketCap ? (Number(row.volume24h) / Number(row.marketCap)) * 100 : null;

    // 1) momentum (0..1) : pondéré 40 % 24 h / 30 % 7 j / 30 % 30 j, sigmoides adoucis (±30 %)
    const sig = (x, s) => x == null ? 0.5 : 1 / (1 + Math.exp(-x / s));
    let mom = 0.4 * sig(c24, 8);
    if (c7v != null) mom += 0.3 * sig(c7v, 20); else mom += 0.15;
    if (c30v != null) mom += 0.3 * sig(c30v, 35); else mom += 0.15;
    mom = clamp(mom, 0, 1);

    // 2) qualité (0..1) : taille + notoriété + identification
    const quality = clamp((Math.max(0, 250 - rank) / 250) * 0.7 + (row.circSupply ? 0.15 : 0.05) + 0.15, 0, 1);

    // 3) liquidité (0..1) : bande saine vol/mcap 5–30 % + volume absolu
    let liq;
    if (isStable) liq = 0.9;
    else if (volMcap == null) liq = 0.3;
    else {
      const band = volMcap >= 5 && volMcap <= 30 ? 1 : volMcap < 5 ? clamp(volMcap / 5, 0, 1) * 0.7 : clamp(1 - (volMcap - 30) / 70, 0, 1) * 0.6;
      const abs = Math.min(1, Math.log10(Math.max(Number(row.volume24h) || 1, 10) / 10) / 9); // 10 $ → 0, 10^10 $ → 1
      liq = clamp(band * 0.6 + abs * 0.4, 0, 1);
    }

    // 4) stabilité (0..1) : étendue 24 h relative (stables exemptées)
    const hi = Number(row.high24h), lo = Number(row.low24h), px = Number(row.price);
    const range = hi > 0 && lo > 0 && px > 0 ? ((hi - lo) / px) : null;
    let stab;
    if (isStable) stab = 0.98;
    else if (range == null) stab = 0.4;
    else stab = clamp(1 - range / 0.2, 0, 1); // range 0 % → 1, range 20 % → 0

    // 5) opportunité (0..1) : distance à l'ATH + overlay géopolitique
    let opp;
    if (row.ath != null && row.ath > 0 && px > 0) {
      const fromAth = Math.log10(Math.max(px, 1e-9) / Math.max(row.ath, 1e-9)); // négatif = en-dessous de l'ATH
      opp = clamp(0.5 - fromAth * 0.6, 0, 1); // plus loin de l'ATH → plus d'opportunité relative
    } else opp = 0.45;
    const sector = classifySector(row.symbol, row.name);
    const geo = overlays[sector] || 0;
    const geoFactor = 0.5 + geo / 60; // overlay ±30 → 0.25 .. 1.25
    opp = clamp(opp * geoFactor + (geo > 0 ? 0.08 : 0), 0, 1);

    const W = this.WEIGHTS;
    const parts = {
      momentum: { raw: +mom.toFixed(3), pts: +(mom * W.momentum).toFixed(1) },
      quality: { raw: +quality.toFixed(3), pts: +(quality * W.quality).toFixed(1) },
      liquidity: { raw: +liq.toFixed(3), pts: +(liq * W.liquidity).toFixed(1) },
      stability: { raw: +stab.toFixed(3), pts: +(stab * W.stability).toFixed(1) },
      opportunity: { raw: +opp.toFixed(3), pts: +(opp * W.opportunity).toFixed(1) },
    };
    const score = Math.round(parts.momentum.pts + parts.quality.pts + parts.liquidity.pts + parts.stability.pts + parts.opportunity.pts);
    const verdict = this.verdictOf(score);
    const flags = this.flagsOf(row, sector, geo, volMcap, range);
    return { symbol: row.symbol, name: row.name, sector, geoOverlay: geo, parts, score: clamp(score, 0, 100), verdict, flags };
  }

  verdictOf(score) {
    const v = this.method().verdicts.find((x) => score >= x.min);
    return v ? v.label : "NEUTRE / PRUDENCE";
  }

  flagsOf(row, sector, geo, volMcap, range) {
    const f = [];
    if (Number(row.change24h) > 15) f.push("Chauffe forte : plus de +15 % sur 24 h");
    if (Number(row.change30d) < -20 && Number(row.change24h) > 0) f.push("Rebond possible : 30 jours en baisse mais 24 h en hausse");
    if (!classifySector(row.symbol, row.name).startsWith("Stable") && volMcap != null && volMcap < 1) f.push("Peu liquide : difficile à vendre vite (volume < 1 % de la taille)");
    if (row.ath != null && row.ath > 0 && Number(row.price) > 0 && Number(row.price) > row.ath * 0.9) f.push("Près de son plus haut historique");
    if (geo >= 10) f.push("Secteur favorisé par l'actualité (" + geo + ")");
    if (geo <= -10) f.push("Secteur pénalisé par l'actualité (" + geo + ")");
    if (range != null && range > 0.15) f.push("Prix nerveux : amplitude 24 h de " + (range * 100).toFixed(1) + " %");
    return f;
  }

  /** Vue d'ensemble : régime + suggestions (4 buckets) + méthode + géopolitique. */
  market() {
    const coins = this.feed.top(250);
    const source = coins[0]?.source || "sim";
    const regime = this.regime();
    const events = GEOPOLITICAL_EVENTS.map((ev) => ({ ...ev, sectors: ev.affected, overlays: this.overlays }));
    const scored = coins.map((c) => ({ ...c, score: this.scoreRow(c) }));
    const withScore = scored.filter((r) => r.score && r.score.verdict);

    const bucket = (rows, n) => rows.slice(0, n).map((r) => ({
      symbol: r.symbol, name: r.name, rank: r.rank, price: r.price,
      change24h: r.change24h, change7d: r.change7d, score: r.score.score,
      verdict: r.score.verdict, sector: r.score.sector,
      imgLocal: r.imgLocal || (r.cgId ? "/api/trade/coin-img/" + encodeURIComponent(r.cgId) : null),
      reasons: this.reasonsOf(r),
    }));

    const stable = (rows) => [...rows].sort((a, b) => b.score.score - a.score.score);
    const suggestions = {
      opportunities: bucket(withScore.filter((r) => r.score.flags.includes("Rebond possible : 30 jours en baisse mais 24 h en hausse") || (r.score.sector !== "Stables" && r.score.parts.opportunity.raw >= 0.65 && r.score.score >= 50)).sort((a, b) => b.score.parts.opportunity.raw - a.score.parts.opportunity.raw), 6),
      momentum: bucket(withScore.filter((r) => r.score.sector !== "Stables" && r.score.parts.momentum.raw >= 0.62).sort((a, b) => b.score.parts.momentum.raw - a.score.parts.momentum.raw), 6),
      watch: bucket(withScore.filter((r) => r.score.score >= 45 && r.score.score < 70 && r.score.sector !== "Stables").sort((a, b) => b.score.score - a.score.score), 6),
      avoid: bucket(withScore.filter((r) => r.score.score < 45 && r.score.sector !== "Stables").sort((a, b) => a.score.score - b.score.score), 6),
    };

    return {
      source, virtual: source === "sim",
      asOf: new Date().toISOString(),
      regime,
      sectors: Object.keys(this.overlays).map((s) => ({ id: s, overlay: this.overlays[s] || 0, events: this.sectorEvents[s] || [] })),
      events,
      method: this.method(),
      suggestions,
      top: withScore.sort((a, b) => (a.rank || 999) - (b.rank || 999)).map((r) => ({ ...r, imgLocal: r.cgId ? "/api/trade/coin-img/" + encodeURIComponent(r.cgId) : null })),
    };
  }

  /** Raisons chiffrées (chacune pointe une donnée mesurable). */
  reasonsOf(r) {
    const out = [];
    const p = r.score.parts;
    if (p.momentum.raw >= 0.6) out.push("Élan du prix : " + (Number(r.change24h) >= 0 ? "+" : "") + r.change24h.toFixed(1) + " % sur 24 h" + (r.change7d != null ? ", " + (Number(r.change7d) >= 0 ? "+" : "") + r.change7d.toFixed(1) + " % sur 7 jours" : ""));
    else if (p.momentum.raw <= 0.4) out.push("Élan du prix faible : " + (Number(r.change24h) >= 0 ? "+" : "") + r.change24h.toFixed(1) + " % sur 24 h");
    if (p.liquidity.raw >= 0.6) out.push("Facile à acheter ou vendre (liquidité au-dessus de la zone saine)");
    else if (p.liquidity.raw < 0.35) out.push("Liquidité faible : les ventes peuvent être difficiles");
    if (p.stability.raw >= 0.7) out.push("Prix calme sur 24 h");
    if (p.opportunity.raw >= 0.7 && r.athChange != null) out.push("À " + r.athChange.toFixed(0) + " % de son plus haut historique : marge de rebond possible");
    if (r.score.geoOverlay >= 10) out.push("Secteur " + r.score.sector + " favorisé par l'actualité (" + r.score.geoOverlay + ")");
    if (r.score.geoOverlay <= -10) out.push("Secteur " + r.score.sector + " pénalisé par l'actualité (" + r.score.geoOverlay + ")");
    const rank = r.rank || 999;
    if (rank <= 10) out.push("Coin de référence (top 10 par taille) — profil plus solide");
    if (!out.length) out.push("Profil neutre : aucun signal net");
    return out.slice(0, 4);
  }

  /** Fiche détaillée d'un actif (score + décomposition + bougies + géopolitique). */
  async asset(symbol) {
    const s = String(symbol || "").toUpperCase();
    const coins = this.feed.top(250);
    const raw = coins.find((c) => c.symbol === s);
    if (!raw) throw { status: 404, code: "unknown_asset", message: s + " ne figure pas dans le top 250 (données " + (coins[0]?.source || "sim") + ")." };
    const sc = this.scoreRow(raw);
    const sector = sc.sector;
    const geoEvents = this.sectorEvents[sector] || [];
    let klines = null;
    try {
      if (this.feed.status().mode !== "offline" && s !== "GAX") klines = await this.feed.klines(s, "4h", 90);
    } catch { /* les bougies sont optionnelles */ }
    return {
      asset: { ...raw, imgLocal: raw.cgId ? "/api/trade/coin-img/" + encodeURIComponent(raw.cgId) : null },
      score: sc,
      reasons: this.reasonsOf({ ...raw, score: sc }),
      regime: this.regime(),
      sectorEvents: geoEvents.map((id) => GEOPOLITICAL_EVENTS.find((e) => e.id === id)).filter(Boolean),
      klines: klines && klines.candles?.length ? klines : null,
      method: this.method(),
    };
  }
}

module.exports = { CryptoAnalysisService, GEOPOLITICAL_EVENTS, classifySector, SECTOR_DEFAULT };
