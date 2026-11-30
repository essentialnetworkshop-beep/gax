"use strict";
// GAX — Flux de données crypto en temps RÉEL (zéro dépendance npm).
//
//  Sources publiques (sans clé) :
//   • Binance Spot (api.binance.com) : tickers 24 h (3 700+ paires), klines OHLCV,
//     carnet de profondeur, dernier prix.
//   • CoinGecko (api.coingecko.com)  : top 100 mondial par capitalisation, stats globales
//     (mcap total, dominance BTC/ETH), icônes officielles, sparklines 7 jours.
//
//  Architecture :
//   - Rafraîchissement en arrière-plan (Binance 60 s, CoinGecko 15 min — respect des limites).
//   - Fusion : métadonnées CoinGecko (mcap, rang, icône, sparkline 7 j) + prix frais Binance.
//   - klines / carnet / dernier prix : à la demande, cache 15-20 s, repli propre.
//   - Cache disque (table "market_cache") : reprise au démarrage = mode "replay".
//
//  Repli gracieux, toujours honnête :
//   • mode "live"    : données fraîches des sources réelles.
//   • mode "replay"  : dernier cache connu (mémoire + disque).
//   • mode "offline" : prix de référence simulés (marche aléatoire), clairement marqués.
//  Chaque réponse expose { source, mode, asOf } pour que l'UI affiche d'où viennent les chiffres.

const BINANCE = "https://api.binance.com/api/v3";
const COINGECKO = "https://api.coingecko.com/api/v3";

const FRESH_MS = 2 * 60_000;       // « live » si prix < 2 min
const CG_REFRESH_MS = 15 * 60_000; // CoinGecko : 15 min (limite publique stricte)
const CG_FAIL_COOLDOWN_MS = 90_000; // après un échec CG : ne retenter que 90 s plus tard
const BN_REFRESH_MS = 60_000;      // Binance : 60 s
const KLINE_TTL_MS = 20_000;
const DEPTH_TTL_MS = 15_000;
const IMG_TTL_MS = 3_600_000;

async function getJSON(url, timeoutMs = 12_000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "gax-demo/3.0" } });
    if (!res.ok) throw new Error("http " + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Noms lisibles des symboles quand seule la source Binance est disponible.
const COIN_NAMES = {
  BTC: "Bitcoin", ETH: "Ethereum", USDT: "Tether", USDC: "USD Coin", BNB: "BNB",
  SOL: "Solana", XRP: "XRP", TON: "Toncoin", DOGE: "Dogecoin", ADA: "Cardano",
  TRX: "Tron", LTC: "Litecoin", BCH: "Bitcoin Cash", AVAX: "Avalanche", LINK: "Chainlink",
  DOT: "Polkadot", SHIB: "Shiba Inu", UNI: "Uniswap", ATOM: "Cosmos", XLM: "Stellar",
  NEAR: "NEAR", APT: "Aptos", ARB: "Arbitrum", OP: "Optimism", MKR: "Maker",
  AAVE: "Aave", INJ: "Injective", FIL: "Filecoin", HBAR: "Hedera", ICP: "Internet Computer",
  KAS: "Kaspa", PEPE: "Pepe", ETC: "Ethereum Classic", GRT: "The Graph", DAI: "Dai",
  ALGO: "Algorand", VET: "VeChain", XTZ: "Tezos", EOS: "EOS", THETA: "Theta Network",
  RNDR: "Render", ENS: "Ethereum Name Service", COMP: "Compound", SNX: "Synthetix",
  LRC: "Loopring", CRV: "Curve", GNO: "Gnosis", ZEC: "Zcash", BTT: "BitTorrent",
  CHZ: "Chiliz", ENJ: "Enjin Coin", FLOW: "Flow", ONDO: "Ondo", SUI: "Sui",
  PYTH: "Pyth", JUP: "Jupiter", TIA: "Celestia", SEI: "Sei", JTO: "Jito",
  STRK: "Starknet", DYM: "Dymension", M: "Meme", FET: "Artificial Superintelligence",
  WLD: "Worldcoin", TAO: "Bittensor", BCHD: "Bitcoin Diamond", IOTA: "IOTA",
  QNT: "Quant", KSM: "Kusama", SAND: "The Sandbox", MANA: "Decentraland",
  AXS: "Axie Infinity", GALA: "Gala", LINA: "Lido DAO", STX: "Stacks", XMR: "Monero",
  USDS: "USDS", AE: "Aethir", B: "Solayer", NOT: "Notcoin", KAITO: "Kaito",
  PNUT: "Peanut the Squirrel", TOSHI: "Toshi", W: "Wormhole", GAX: "GAX Token",
};
function coinName(sym) { return COIN_NAMES[String(sym).toUpperCase()] || String(sym).toUpperCase(); }

// Prix de dernier recours (réseau totalement indisponible) — clairement simulés.
// mult ≈ capitalisation / prix, en unités de 10^9 (ordre de grandance pour l'affichage).
const SIM_FALLBACK = [
  { symbol: "BTC", name: "Bitcoin", base: 60000, mult: 1.95 },
  { symbol: "ETH", name: "Ethereum", base: 1700, mult: 0.0206 },
  { symbol: "SOL", name: "Solana", base: 158, mult: 0.0047 },
  { symbol: "USDT", name: "Tether", base: 1.0, mult: 130 },
  { symbol: "XRP", name: "XRP", base: 2.4, mult: 0.047 },
  { symbol: "BNB", name: "BNB", base: 650, mult: 0.00145 },
  { symbol: "DOGE", name: "Dogecoin", base: 0.24, mult: 0.021 },
  { symbol: "ADA", name: "Cardano", base: 0.45, mult: 0.0032 },
  { symbol: "LTC", name: "Litecoin", base: 95, mult: 0.00075 },
  { symbol: "AVAX", name: "Avalanche", base: 35, mult: 0.00027 },
  { symbol: "MATIC", name: "Polygon", base: 0.62, mult: 0.0099 },
  { symbol: "LINK", name: "Chainlink", base: 18, mult: 0.00055 },
  { symbol: "DOT", name: "Polkadot", base: 6.0, mult: 0.00145 },
  { symbol: "GAX", name: "GAX Token", base: 0.42, mult: 0.00002 },
];
const SIM_ONLY = new Set(["GAX"]); // token interne : jamais sur un marché réel

class RealMarketFeed {
  constructor(db = null) {
    this.db = db;
    this.binTop = null;  // { at, list: [{symbol, price, change24h, high24h, low24h, volume24h, rank}] }
    this.cgMeta = null;  // { at, list: [{symbol, name, cgId, image, marketCap, change7d, spark[48], priceFallback, ...}] }
    this.global = null;  // { totalMarketCap, volume24h, btcDominance, ethDominance, change24h, activeCryptos }
    this.globalAt = 0;
    this.lastOk = { binance: 0, coingecko: 0 };
    this.lastFail = { binance: 0, coingecko: 0 };
    this.klineCache = new Map();
    this.depthCache = new Map();
    this._imgCache = new Map();
    this._simState = {};
    this._simSpark = {};
    this.onRefresh = null; // hook serveur (réexécution des ordres limites)

    // Reprise du cache disque (mode "replay" au démarrage).
    if (db) {
      const t = db.read("market_cache") || {};
      this.binTop = t.binTop || null;
      this.cgMeta = t.cgMeta || null;
      this.global = t.global || null;
      this.globalAt = t.globalAt || 0;
    }

    this.timer = setInterval(() => { this.refresh().catch(() => {}); }, 30_000);
    if (this.timer.unref) this.timer.unref();
    // Premier rafraîchissement au démarrage (léger : l'async ne bloque pas le serveur).
    setTimeout(() => { this.refresh().catch(() => {}); }, 250);
  }

  close() { if (this.timer) clearInterval(this.timer); }

  // ---------- Rafraîchissement en arrière-plan ----------
  async refresh() {
    const now = Date.now();
    const cgDue = now - this.lastOk.coingecko > CG_REFRESH_MS;
    const cgCool = now - this.lastFail.coingecko > CG_FAIL_COOLDOWN_MS;
    if (cgDue && cgCool) {
      await this.refreshCoinGecko();
      if (now - this.lastOk.coingecko < 1000) await this.refreshGlobal(); // CG dispo → global dans la même fenêtre
    }
    if (!this.binTop || now - this.binTop.at > BN_REFRESH_MS) {
      await this.refreshBinanceTop();
    }
    this._persist();
    this._klinePrune();
    if (this.onRefresh) { try { this.onRefresh(); } catch { /* hook optionnel */ } }
  }

  async refreshBinanceTop() {
    try {
      const rows = await getJSON(BINANCE + "/ticker/24hr", 15_000);
      const usd = (Array.isArray(rows) ? rows : [])
        .filter((r) => r.symbol.endsWith("USDT") && Number(r.lastPrice) > 0 && Number(r.quoteVolume) > 0)
        .sort((a, b) => Number(b.quoteVolume) - Number(a.quoteVolume))
        .slice(0, 100);
      if (!usd.length) throw new Error("aucune paire USDT");
      this.binTop = {
        at: Date.now(),
        list: usd.map((r, i) => ({
          symbol: r.symbol.slice(0, -4),
          price: Number(r.lastPrice),
          change24h: Number(r.priceChangePercent),
          high24h: Number(r.highPrice),
          low24h: Number(r.lowPrice),
          volume24h: Number(r.quoteVolume),
          rank: i + 1,
        })),
      };
      this.lastOk.binance = this.binTop.at;
    } catch (e) {
      this.lastFail.binance = Date.now();
    }
  }

  async refreshCoinGecko() {
    try {
      const rows = await getJSON(
        COINGECKO + "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=24h,7d,30d",
        20_000
      );
      if (!Array.isArray(rows) || !rows.length) throw new Error("réponse vide");
      const list = rows
        .map((r, i) => {
          const spark = (r.sparkline_in_7d && r.sparkline_in_7d.price || []).filter((x) => x != null);
          return {
            symbol: String(r.symbol || "").toUpperCase(),
            name: r.name,
            cgId: r.id,
            image: r.image,
            marketCap: r.market_cap,
            volume24h: r.total_volume,
            change24h: r.price_change_percentage_24h_in_currency ?? null,
            change7d: r.price_change_percentage_7d_in_currency ?? null,
            change30d: r.price_change_percentage_30d_in_currency ?? null,
            high24h: r.high_24h ?? null,
            low24h: r.low_24h ?? null,
            priceFallback: r.current_price,
            rank: r.market_cap_rank || i + 1,
            ath: r.ath ?? null,
            athChange: r.ath_change_percentage ?? null,
            athDate: r.ath_date ?? null,
            circSupply: r.circulating_supply ?? null,
            totalSupply: r.total_supply ?? null,
            spark: Array.from({ length: 48 }, (_, k) => spark.length ? spark[Math.floor((k * spark.length) / 48)] : null).filter((x) => x != null),
          };
        })
        .filter((r) => r.symbol && r.priceFallback != null);
      if (!list.length) throw new Error("aucune ligne exploitable");
      this.cgMeta = { at: Date.now(), list };
      this.lastOk.coingecko = this.cgMeta.at;
    } catch (e) {
      this.lastFail.coingecko = Date.now();
    }
  }

  async refreshGlobal() {
    try {
      const d = await getJSON(COINGECKO + "/global", 20_000);
      const g = d.data;
      if (!g || !g.total_market_cap) throw new Error("global indisponible");
      this.global = {
        totalMarketCap: g.total_market_cap.usd,
        volume24h: g.total_volume.usd,
        btcDominance: g.market_cap_percentage ? g.market_cap_percentage.btc : null,
        ethDominance: g.market_cap_percentage ? g.market_cap_percentage.eth : null,
        change24h: g.market_cap_change_percentage_24h_usd ?? null,
        activeCryptos: g.active_cryptocurrencies ?? null,
      };
      this.globalAt = Date.now();
      this.lastOk.coingecko = Math.max(this.lastOk.coingecko, this.globalAt);
    } catch (e) {
      this.lastFail.coingecko = Date.now();
    }
  }

  _persist() {
    if (!this.db) return;
    try {
      this.db.tables.market_cache = {
        binTop: this.binTop, cgMeta: this.cgMeta, global: this.global, globalAt: this.globalAt,
      };
      this.db.commitOne("market_cache");
    } catch { /* le cache disque est du confort, jamais bloquant */ }
  }

  // ---------- Lecture ----------
  _mode() {
    const now = Date.now();
    if (now - (this.binTop?.at || 0) < FRESH_MS) return "live";
    if (now - (this.cgMeta?.at || 0) < FRESH_MS) return "live";
    if (this.binTop || this.cgMeta || this.global) return "replay";
    return "offline";
  }

  /** Top 250 mondial (mcap) : fusion métadonnées CG + prix frais Binance, repli simulé hors-ligne. */
  top(limit = 250) {
    let rows, source;
    if (this.cgMeta && this.binTop) {
      const pmap = new Map(this.binTop.list.map((r) => [r.symbol, r]));
      rows = this.cgMeta.list.map((m) => {
        const p = pmap.get(m.symbol);
        return p
          ? { ...m, price: p.price, change24h: p.change24h, high24h: p.high24h, low24h: p.low24h, volume24h: p.volume24h, priceSource: "binance" }
          : { ...m, price: m.priceFallback, priceSource: "coingecko" };
      });
      source = "coingecko+binance";
    } else if (this.binTop) {
      rows = this.binTop.list.map((r) => ({
        ...r, name: coinName(r.symbol), marketCap: null, change7d: null, change30d: null, ath: null, athChange: null, athDate: null, circSupply: null, totalSupply: null, spark: [], cgId: null, image: null, priceSource: "binance",
      }));
      source = "binance";
    } else if (this.cgMeta) {
      rows = this.cgMeta.list.map((r) => ({
        ...r, price: r.priceFallback, volume24h: r.volume24h, marketCap: r.marketCap, priceSource: "coingecko",
      }));
      source = "coingecko";
    } else {
      rows = this._simQuotes();
      source = "sim";
    }
    const num = (x) => (x == null ? null : Number(x));
    return rows.slice(0, limit).map((r) => ({
      ...r, source,
      change24h: num(r.change24h), change7d: num(r.change7d), change30d: num(r.change30d),
      marketCap: num(r.marketCap), volume24h: num(r.volume24h),
      high24h: num(r.high24h), low24h: num(r.low24h),
      ath: num(r.ath), athChange: num(r.athChange),
      price: num(r.price) ?? 0,
    }));
  }

  /** Prix courant d'un symbole (réel si connu, sinon null). */
  priceOf(sym) {
    const s = String(sym || "").toUpperCase();
    if (this.binTop) {
      const r = this.binTop.list.find((x) => x.symbol === s);
      if (r) return r.price;
    }
    if (this.cgMeta) {
      const r = this.cgMeta.list.find((x) => x.symbol === s);
      if (r) return r.priceFallback;
    }
    return null;
  }

  globalInfo() {
    if (!this.global) return null;
    return { ...this.global, asOf: new Date(this.globalAt).toISOString(), mode: Date.now() - this.globalAt < 16 * 60_000 ? "live" : "replay" };
  }

  status() {
    const binAt = this.binTop?.at || 0, cgAt = this.cgMeta?.at || 0;
    return {
      mode: this._mode(),
      source: this.cgMeta && this.binTop ? "coingecko+binance" : this.binTop ? "binance" : this.cgMeta ? "coingecko" : "sim",
      asOf: new Date(Math.max(binAt, cgAt, Date.now() - FRESH_MS)).toISOString(),
      binance: { lastOk: this.lastOk.binance || null, lastFail: this.lastFail.binance || null },
      coingecko: { lastOk: this.lastOk.coingecko || null, lastFail: this.lastFail.coingecko || null },
      counts: { top: this.top(250).length, klines: this.klineCache.size, depth: this.depthCache.size },
    };
  }

  /** Recherche locale sur le cache (le /search CG est trop limité pour le mode virtuel). */
  search(q) {
    const s = String(q || "").trim().toLowerCase();
    if (!s) return this.top(250);
    return this.top(250).filter((r) => r.symbol.toLowerCase().includes(s) || String(r.name || "").toLowerCase().includes(s));
  }

  /** Bougies OHLCV (Binance), repli simulé clairement marqué si le marché est indisponible. */
  async klines(symbol, interval = "1h", limit = 96) {
    const sym = String(symbol || "").toUpperCase();
    limit = Math.max(10, Math.min(500, Number(limit) || 96));
    const key = sym + "|" + interval + "|" + limit;
    const hit = this.klineCache.get(key);
    if (hit && Date.now() - hit.at < KLINE_TTL_MS) return hit.data;

    if (!SIM_ONLY.has(sym)) {
      for (const suffix of ["USDT", "USDC", "BTC", "ETH", "BNB"]) {
        try {
          const rows = await getJSON(`${BINANCE}/klines?symbol=${sym}${suffix}&interval=${interval}&limit=${limit}`, 10_000);
          if (Array.isArray(rows) && rows.length) {
            const data = {
              candles: rows.map((r) => ({ t: r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] })),
              pair: sym + suffix, source: "binance", mode: "live", asOf: new Date().toISOString(),
            };
            this.klineCache.set(key, { at: Date.now(), data });
            return data;
          }
        } catch { /* paire introuvable : on essaie le suffixe suivant */ }
      }
    }
    // Repli : bougies simulées (GAX ou réseau indisponible) — clairement marquées.
    const data = {
      candles: this._simCandles(sym, interval, limit),
      source: "sim", mode: "offline", asOf: new Date().toISOString(),
      note: sym === "GAX" ? "Le GAX est un token interne — bougies simulées (virtuel)." : "Marché réel indisponible — bougies simulées (virtuel).",
    };
    this.klineCache.set(key, { at: Date.now() - KLINE_TTL_MS - 1, data }); // pas de cache du repli
    return data;
  }

  /** Carnet de profondeur (20 niveaux par côté, Binance) + dernier prix. */
  async depth(symbol, count = 12) {
    const sym = String(symbol || "").toUpperCase();
    const key = sym;
    const hit = this.depthCache.get(key);
    if (hit && Date.now() - hit.at < DEPTH_TTL_MS) return hit.data;

    for (const suffix of ["USDT", "USDC", "BTC"]) {
      try {
        const d = await getJSON(`${BINANCE}/depth?symbol=${sym}${suffix}&limit=20`, 10_000);
        if (d && Array.isArray(d.asks) && Array.isArray(d.bids)) {
          let last = null;
          try {
            const lp = await getJSON(`${BINANCE}/ticker/price?symbol=${sym}${suffix}`, 8_000);
            last = Number(lp.price) || null;
          } catch { /* le dernier prix est optionnel */ }
          const data = {
            symbol: sym, pair: sym + suffix, last,
            bids: d.bids.slice(0, count).map(([p, q]) => [Number(p), Number(q)]).reverse(),
            asks: d.asks.slice(0, count).map(([p, q]) => [Number(p), Number(q)]),
            source: "binance", mode: "live", asOf: new Date().toISOString(),
          };
          this.depthCache.set(key, { at: Date.now(), data });
          return data;
        }
      } catch { /* suffixe suivant */ }
    }
    const data = {
      symbol: sym, pair: null, last: null, bids: [], asks: [],
      source: "sim", mode: "offline",
      note: sym === "GAX" ? "Pas de carnet pour le GAX (token interne, virtuel)." : "Carnet réel indisponible (virtuel).",
    };
    return data;
  }

  /** Dernières exécutions réelles (Binance /trades), repli vide si indisponible. */
  async recentTrades(symbol, limit = 20) {
    const sym = String(symbol || "").toUpperCase();
    const key = "trades|" + sym;
    const hit = this.depthCache.get(key);
    if (hit && Date.now() - hit.at < DEPTH_TTL_MS) return hit.data;
    for (const suffix of ["USDT", "USDC", "BTC"]) {
      try {
        const rows = await getJSON(`${BINANCE}/trades?symbol=${sym}${suffix}&limit=${Math.min(100, Number(limit) || 20)}`, 10_000);
        if (Array.isArray(rows) && rows.length) {
          const data = {
            symbol: sym, pair: sym + suffix,
            trades: rows.map((r) => ({ id: r.id, p: Number(r.price), q: Number(r.qty), t: r.time, m: r.maker })),
            source: "binance", mode: "live", asOf: new Date().toISOString(),
          };
          this.depthCache.set(key, { at: Date.now(), data });
          return data;
        }
      } catch { /* suffixe suivant */ }
    }
    return { symbol: sym, pair: null, trades: [], source: "sim", mode: "offline", note: "Flux d'exécutions réel indisponible (virtuel)." };
  }

  /** Icône officielle (assets CoinGecko) mise en cache, servie par le serveur (CSP 'self'). */
  async image(id) {
    const hit = this._imgCache.get(id);
    if (hit && Date.now() - hit.at < IMG_TTL_MS) return hit;
    let url = null;
    for (const m of this.cgMeta?.list || []) if (m.cgId === id) { url = m.image; break; }
    if (!url) return hit || null;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      if (!res.ok) throw new Error("http " + res.status);
      const out = { buf: Buffer.from(await res.arrayBuffer()), type: res.headers.get("content-type") || "image/png", at: Date.now() };
      if (this._imgCache.size > 300) this._imgCache.delete(this._imgCache.keys().next().value);
      this._imgCache.set(id, out);
      return out;
    } catch {
      return hit || null;
    }
  }

  _klinePrune() {
    if (this.klineCache.size > 150) this.klineCache.clear();
    if (this.depthCache.size > 150) this.depthCache.clear();
  }

  // ---------- Repli simulé (honnête : source « sim », demo:true) ----------
  _simQuotes() {
    const rows = SIM_FALLBACK.map((c, i) => {
      if (this._simState[c.symbol] == null) this._simState[c.symbol] = c.base * (0.98 + Math.random() * 0.04);
      const p0 = this._simState[c.symbol];
      const p1 = +((p0 * (1 + (Math.random() - 0.5) * 0.004)).toFixed(p0 < 1 ? 6 : 2));
      this._simState[c.symbol] = p1;
      const spark = this._simSpark[c.symbol] || (this._simSpark[c.symbol] = Array.from({ length: 48 }, () => p0 * (0.99 + Math.random() * 0.02)));
      spark.push(p1); if (spark.length > 48) spark.shift();
      return {
        symbol: c.symbol, name: c.name, price: p1,
        change24h: +(((p1 - p0) / p0) * 100).toFixed(2),
        change7d: +((((p1 - p0) / p0) * 100 * 2.4 + (i - 7) * 0.3).toFixed(2)),
        change30d: +((((p1 - p0) / p0) * 100 * 5.1 + (i - 12) * 0.2).toFixed(2)),
        high24h: Math.max(p1, p0) * 1.002, low24h: Math.min(p1, p0) * 0.998,
        volume24h: c.base * 4e8 * (0.4 + Math.random()), marketCap: c.mult * 1e9,
        ath: +(p1 * 1.05).toPrecision(6), athChange: -4.76, athDate: "2025-01-01T00:00:00Z",
        circSupply: p1 > 0 ? +(c.mult * 1e9 / p1).toFixed(0) : null, totalSupply: null,
        rank: i + 1, cgId: null, image: null, spark: [...spark],
        priceSource: "sim", demo: true,
      };
    });
    return rows;
  }

  _simCandles(symbol, interval, limit) {
    const base = SIM_FALLBACK.find((c) => c.symbol === symbol)?.base ?? 1;
    const secs = { "1m": 60, "3m": 180, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "1d": 86400 }[interval] || 3600;
    let p = base * 0.99;
    const t0 = Date.now() - secs * limit * 1000;
    const out = [];
    for (let i = 0; i < limit; i++) {
      const o = p;
      p = o * (1 + (Math.random() - 0.5) * 0.009);
      const c = p;
      out.push({
        t: t0 + i * secs * 1000,
        o: +o.toPrecision(10), h: +(Math.max(o, c) * (1 + Math.random() * 0.002)).toPrecision(10),
        l: +(Math.min(o, c) * (1 - Math.random() * 0.002)).toPrecision(10),
        c: +c.toPrecision(10), v: +(base * 100 * (0.3 + Math.random())).toFixed(4),
      });
    }
    return out;
  }
}

module.exports = { RealMarketFeed, coinName };
