"use strict";
// GAX — Marketplace GAX Arena : objets de collection échangés entre joueurs, réglés en GAX
// (monnaie interne sans valeur monétaire). Le vendeur est crédité instantanément.
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");

const GAX_REF_USD = 0.42; // repère d'affichage historique (≈ valeur Arena en $, indicative)
const priceGaxOf = (i) => (i.priceGax != null ? i.priceGax : Math.round((i.priceUsd || 0) / GAX_REF_USD));
const view = (i) => ({ ...i, priceGax: priceGaxOf(i), status: i.status || (i.soldTo ? "sold" : "listed") });

function register(reg, services) {
  const { db, wallet } = services;

  reg.get("/market", (ctx) => {
    let items = Object.values(db.read("market_items")).map(view);
    const q = (ctx.query.q || "").toLowerCase().trim();
    const category = cleanString(ctx.query.category, 20);
    const rarity = cleanString(ctx.query.rarity, 20);
    const game = cleanString(ctx.query.game, 30);
    if (q) items = items.filter((i) => i.name.toLowerCase().includes(q) || (i.description || "").toLowerCase().includes(q));
    if (category) items = items.filter((i) => i.category === category);
    if (rarity) items = items.filter((i) => i.rarity === rarity);
    if (game) items = items.filter((i) => i.game === game);
    items.sort((a, b) => (a.status === b.status ? b.priceGax - a.priceGax : a.status === "listed" ? -1 : 1));
    ok(ctx.res, { items, currency: "GAX", virtual: true, filters: { q, category, rarity, game } });
  });

  reg.get("/market/:itemId", (ctx) => {
    const item = db.get("market_items", ctx.params.itemId);
    if (!item) throw new HttpError(404, "not_found", "Article introuvable.");
    ok(ctx.res, { item: view(item), virtual: true });
  });

  reg.post("/market/:itemId/buy", async (ctx) => {
    const user = requireAuth(ctx);
    await readBody(ctx.req);
    const raw = db.get("market_items", ctx.params.itemId);
    if (!raw) throw new HttpError(404, "not_found", "Article introuvable.");
    const item = view(raw);
    if (item.status !== "listed") throw new HttpError(409, "already_sold", "Cet article vient d'être vendu.");
    if (item.sellerId && item.sellerId === user.id) throw new HttpError(400, "own_item", "Vous ne pouvez pas acheter votre propre offre.");
    const wallets = wallet.walletsOf(user.id);
    if (!wallets.length) throw new HttpError(400, "no_wallet", "Créez d'abord votre wallet GAX pour acheter.");
    const w = wallets[0];
    const price = item.priceGax;
    const bal = w.balances.GAX?.amount || 0;
    if (bal < price) throw new HttpError(400, "insufficient_funds", `Solde GAX insuffisant : ${Math.floor(bal)} GAX disponibles, ${price} GAX requis.`);
    const usd = +(price * GAX_REF_USD).toFixed(2);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "market_buy", symbol: "GAX", amount: price, usd, direction: "out", status: "confirmed", note: `Achat « ${item.name} » sur la Marketplace.`,
    });
    // Crédit du vendeur (joueur) : transfert GAX instantané
    if (item.sellerId) {
      const sw = wallet.walletsOf(item.sellerId)[0];
      if (sw) wallet.recordTransaction(item.sellerId, sw.id, { type: "market_sale", symbol: "GAX", amount: price, usd, direction: "in", status: "confirmed", note: `Vente « ${item.name} » à ${user.username}.` });
      db.insert("notifications", { userId: item.sellerId, type: "market", title: "Objet vendu 🎉", body: `« ${item.name} » vendu à ${user.username} pour ${price} GAX.`, virtual: true, read: false });
    }
    db.update("market_items", (t) => { Object.assign(t[item.id], { owner: user.username, soldAt: new Date().toISOString(), soldTo: user.id, status: "sold", priceGax: price }); });
    db.insert("events", { userId: user.id, type: "market.purchased", detail: `Achat : ${item.name}.`, meta: { item: item.name, gax: price } });
    db.insert("notifications", { userId: user.id, type: "market", title: "Achat confirmé", body: `« ${item.name} » — ${price} GAX.`, virtual: true, read: false });
    ok(ctx.res, { purchase: { item: view(db.get("market_items", item.id)), payment: "GAX", priceGax: price, tx: tx.record }, virtual: true });
  });

  reg.post("/market/offer", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const name = cleanString(b.name, 80);
    let priceGax = Math.round(Number(b.priceGax));
    if (!(priceGax > 0) && Number(b.priceUsd) > 0) priceGax = Math.round(Number(b.priceUsd) / GAX_REF_USD);
    if (!name || !(priceGax > 0)) throw new HttpError(400, "invalid_offer", "Nom et prix (en GAX) requis.");
    if (priceGax > 1_000_000) throw new HttpError(400, "invalid_offer", "Prix maximum : 1 000 000 GAX.");
    const mine = Object.values(db.read("market_items")).filter((i) => i.sellerId === user.id && (i.status || "listed") === "listed");
    if (mine.length >= 20) throw new HttpError(429, "too_many_offers", "20 offres actives maximum par joueur.");
    const offer = db.insert("market_items", {
      name, category: cleanString(b.category, 20) || "item", rarity: cleanString(b.rarity, 15) || "common",
      priceGax, priceUsd: +(priceGax * GAX_REF_USD).toFixed(2), owner: user.username, sellerId: user.id, status: "listed", virtual: true,
      description: cleanString(b.description, 200) || `Objet de collection mis en vente par ${user.username}.`,
      game: cleanString(b.game, 30),
    });
    db.insert("events", { userId: user.id, type: "market.listed", detail: `Mise en vente : ${name} (${priceGax} GAX).`, meta: { item: name, gax: priceGax } });
    db.insert("notifications", { userId: user.id, type: "market", title: "Offre publiée", body: `« ${name} » à ${priceGax} GAX.`, virtual: true, read: false });
    ok(ctx.res, { offer: view(offer) }, 201);
  });

  reg.post("/market/:itemId/cancel", async (ctx) => {
    const user = requireAuth(ctx);
    const item = db.get("market_items", ctx.params.itemId);
    if (!item || item.sellerId !== user.id) throw new HttpError(404, "not_found", "Offre introuvable.");
    if ((item.status || "listed") !== "listed") throw new HttpError(409, "already_sold", "Offre déjà vendue.");
    db.patch("market_items", item.id, { status: "cancelled" });
    ok(ctx.res, { cancelled: true });
  });
}

module.exports = { register };
