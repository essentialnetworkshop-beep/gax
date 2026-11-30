"use strict";
// GAX — Monnaies des mondes GAX Arena et moteur de conversion unique.
//
// Chaque monde GAX Arena possède sa monnaie de jeu (gagnée en expédition). Elle se convertit
// en GAX (ou en un autre actif du wallet) à un taux fixe exprimé en GAX, avec 0,5 % de frais.
// Tout reste un solde interne GAX Arena, SANS valeur monétaire : aucune sortie en euros.

const FEE_PCT = 0.005; // identique à /trade/convert et /trade/swap

const CURRENCIES = {
  g_axion: { code: "AXR", name: "Éclats d'Axion", icon: "✦", gaxRate: 0.05 },
  g_nexara: { code: "NXC", name: "Crédits Nexara", icon: "⬢", gaxRate: 0.08 },
  g_driftline: { code: "NTR", name: "Jetons Nitro", icon: "⚡", gaxRate: 0.04 },
  g_mythforge: { code: "MYF", name: "Braises mythiques", icon: "🜂", gaxRate: 0.06 },
  g_sentinels: { code: "SNL", name: "Insignes Sentinel", icon: "⛨", gaxRate: 0.07 },
  g_orbital: { code: "ORB", name: "Cristaux d'énergie", icon: "◆", gaxRate: 0.1 },
};
const BY_CODE = Object.fromEntries(Object.entries(CURRENCIES).map(([gameId, c]) => [c.code, { ...c, gameId }]));

const isGameCurrency = (sym) => Object.prototype.hasOwnProperty.call(BY_CODE, String(sym || "").toUpperCase());
const currencyOf = (gameId) => CURRENCIES[gameId] || null;
const byCode = (sym) => BY_CODE[String(sym || "").toUpperCase()] || null;

/**
 * Crée le « pricer » commun : cours USD indicatif d'un symbole.
 *  - monnaie de monde : taux fixe × cours du GAX ;
 *  - sinon cours réel (Binance/CoinGecko) puis cours interne du moteur GAX ;
 *  - symbole inconnu : null (jamais une valeur inventée).
 */
function createPricer({ market, price }) {
  const base = (sym) => {
    const s = String(sym || "").toUpperCase();
    if (s === "GAX") return (price && price.priceOf("GAX")) ?? 0.42; // token interne : jamais coté sur un marché réel
    return (market && market.priceOf(s)) ?? (price && price.priceOf(s)) ?? null;
  };
  const priceOf = (sym) => {
    const c = byCode(sym);
    if (c) return +(c.gaxRate * base("GAX")).toFixed(8);
    return base(sym);
  };
  const sourceOf = (sym) => {
    if (isGameCurrency(sym) || String(sym).toUpperCase() === "GAX") return "gax";
    return market && market.priceOf(String(sym).toUpperCase()) != null ? "real" : "internal";
  };
  /** Devis de conversion : montant reçu après 0,5 % de frais. */
  const quote = (from, to, amount) => {
    const f = String(from || "").toUpperCase(), t = String(to || "").toUpperCase();
    const n = Number(amount);
    if (!f || !t || f === t) return { error: "same_asset", message: "Choisissez deux actifs distincts." };
    if (!(n > 0) || !Number.isFinite(n)) return { error: "invalid_amount", message: "Indiquez un montant positif." };
    const pFrom = priceOf(f), pTo = priceOf(t);
    if (!pFrom || !pTo) return { error: "unknown_pair", message: "Actif inconnu." };
    const valueIn = n * pFrom;
    const fee = valueIn * FEE_PCT;
    const out = +((valueIn - fee) / pTo).toFixed(6);
    const gaxPrice = priceOf("GAX");
    return {
      from: f, to: t, amount: n, out,
      rate: +(pFrom / pTo).toFixed(8),
      feePct: FEE_PCT,
      feeIn: +(n * FEE_PCT).toFixed(6), // frais exprimés dans l'actif de départ
      valueGax: +(valueIn / gaxPrice).toFixed(4), // contre-valeur indicative en GAX
      usdIn: +valueIn.toFixed(2),
      pFrom, pTo,
      priceSource: sourceOf(f) + "→" + sourceOf(t),
      virtual: true,
    };
  };
  return { priceOf, sourceOf, quote, FEE_PCT };
}

module.exports = { CURRENCIES, FEE_PCT, isGameCurrency, currencyOf, byCode, createPricer };
