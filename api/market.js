"use strict";
// GAX — API Marketplace (virtuel).
// Aucun actif réel n'est transféré : les achats sont simulés et marqués demo:true.
const { ok, requireAuth, readBody, HttpError, cleanString } = require("./router");

function register(reg, services) {
  const { db, wallet } = services;

  reg.get("/market", (ctx) => {
    const t = db.read("market_items");
    let items = Object.values(t);
    const q = (ctx.query.q || "").toLowerCase().trim();
    const category = cleanString(ctx.query.category, 20);
    const rarity = cleanString(ctx.query.rarity, 20);
    const game = cleanString(ctx.query.game, 30);
    if (q) items = items.filter((i) => i.name.toLowerCase().includes(q) || i.description.toLowerCase().includes(q));
    if (category) items = items.filter((i) => i.category === category);
    if (rarity) items = items.filter((i) => i.rarity === rarity);
    if (game) items = items.filter((i) => i.game === game);
    items.sort((a, b) => (b.priceUsd > a.priceUsd ? 1 : -1));
    ok(ctx.res, { items: items, demo: true, filters: { q, category, rarity, game }, note: "Marché en mode virtuel — aucun actif réel en vente." });
  });

  reg.get("/market/:itemId", (ctx) => {
    const item = db.get("market_items", ctx.params.itemId);
    if (!item) throw new HttpError(404, "not_found", "Article introuvable.");
    ok(ctx.res, { item, demo: true });
  });

  reg.post("/market/:itemId/buy", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const item = db.get("market_items", ctx.params.itemId);
    if (!item) throw new HttpError(404, "not_found", "Article introuvable.");
    if (item.owner !== "GAX Official") throw new HttpError(409, "already_sold", "Cet article est déjà réservé.");
    const payment = cleanString(b.payment, 20) || "GAX";
    const wallets = wallet.walletsOf(user.id);
    if (!wallets.length) throw new HttpError(400, "no_wallet", "Créez d'abord un wallet pour payer (virtuel).");
    const w = wallets[0];
    const bal = w.balances[payment]?.usd || 0;
    if (bal < item.priceUsd) throw new HttpError(400, "insufficient_funds", `Solde insuffisant : ${bal} USD disponibles, ${item.priceUsd} requis (virtuel).`);
    const tx = wallet.recordTransaction(user.id, w.id, {
      type: "market_buy", symbol: payment, amount: +(item.priceUsd / 0.42).toFixed(4), usd: item.priceUsd, direction: "out", status: "confirmed", note: `Achat « ${item.name} » (virtuel).`,
    });
    db.update("market_items", (t) => { t[item.id].owner = user.username; t[item.id].soldAt = new Date().toISOString(); t[item.id].soldTo = user.id; });
    db.insert("events", { userId: user.id, type: "market.purchased", detail: `Achat virtuel : ${item.name}.` });
    db.insert("notifications", { userId: user.id, type: "market", title: "Achat confirmé (virtuel)", body: `« ${item.name} » — ${item.priceUsd} USD.`, demo: true, read: false });
    ok(ctx.res, { purchase: { item, payment, tx: tx.record }, demo: true });
  });

  reg.post("/market/offer", async (ctx) => {
    const user = requireAuth(ctx);
    const b = await readBody(ctx.req);
    const name = cleanString(b.name, 80);
    const priceUsd = Number(b.priceUsd);
    if (!name || !(priceUsd > 0)) throw new HttpError(400, "invalid_offer", "Nom et prix requis.");
    const offer = db.insert("market_items", {
      name, category: cleanString(b.category, 20) || "item", rarity: cleanString(b.rarity, 15) || "common",
      priceUsd, owner: user.username, demo: true, description: "Offre en mode virtuel mise en vente par un utilisateur GAX.",
      game: cleanString(b.game, 30),
    });
    db.insert("notifications", { userId: user.id, type: "market", title: "Offre publiée (virtuel)", body: `« ${name} » à ${priceUsd} USD.`, demo: true, read: false });
    ok(ctx.res, { offer }, 201);
  });
}

module.exports = { register };
