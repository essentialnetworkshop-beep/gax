"use strict";
// GAX — Moteur de prix « live » (simulation en mode virtuel).
//  - Flux de prix par marche aléatoire, rafraîchi toutes les 5 s côté serveur.
//  - Les clients (ticker, graphiques) pollent /api/trade/prices pour un « temps réel ».
//  - Les ordres limites sont remplis automatiquement quand le prix traverse la limite.
//  - Aucun marché réel n'est contacté : tout est simulation, marqué demo:true.

class PriceEngine {
  constructor(db, wallet, coins) {
    this.db = db;
    this.wallet = wallet;
    this._realPricing = null; // fn(symbol) => price USD (flux réel), préréférencée pour l'exécution
    this.feed = {};
    for (const c of coins) {
      const base = c.price;
      this.feed[c.symbol] = {
        symbol: c.symbol,
        name: c.name,
        network: c.network,
        icon: c.icon,
        price: base,
        base,
        history: Array.from({ length: 60 }, (_, i) => ({
          t: Date.now() - (60 - i) * 3600000,
          p: +(base * (0.97 + Math.random() * 0.06)).toFixed(4),
        })),
      };
    }
    this.tickMs = 5000;
    this.timer = setInterval(() => this.tick(), this.tickMs);
    if (this.timer.unref) this.timer.unref();
  }

  close() { if (this.timer) clearInterval(this.timer); }

  /** Brancher un flux de prix RÉEL : l'exécution des ordres l'utilise en priorité. */
  setRealPricing(fn) { this._realPricing = fn; }

  tick() {
    for (const f of Object.values(this.feed)) {
      // Un actif connu par le flux réel suit le cours réel (plus de marche aléatoire).
      const real = this._realPricing ? this._realPricing(f.symbol) : null;
      if (real != null) f.price = real;
      else {
        const drift = 1 + (Math.random() - 0.5) * 0.014; // ±0,7 % par tick
        f.price = +Math.max(f.base * 0.35, f.price * drift).toFixed(4);
      }
      f.history.push({ t: Date.now(), p: f.price });
      if (f.history.length > 180) f.history.shift();
    }
    this.db.update("price_feed", (t) => {
      t.snapshot = {
        updatedAt: new Date().toISOString(),
        coins: Object.fromEntries(Object.values(this.feed).map((f) => [f.symbol, f.price])),
      };
    });
    // Ne commiter que la table price_feed à chaque tick (léger).
    this.db.commitOne("price_feed");
    this.fillOrders();
  }

  quotes() {
    return Object.values(this.feed).map((f) => {
      const first = f.history[0]?.p || f.base;
      const win = f.history.slice(-40).map((x) => x.p);
      const min = Math.min(...win), max = Math.max(...win);
      const real = this._realPricing ? this._realPricing(f.symbol) : null;
      return {
        symbol: f.symbol, name: f.name, network: f.network, icon: f.icon,
        price: f.price,
        changePct: +(((f.price - first) / first) * 100).toFixed(2),
        high: max, low: min,
        source: real != null ? "real" : "sim",
        demo: real == null,
        history: f.history.slice(-180),
      };
    });
  }

  priceOf(sym) {
    const f = this.feed[sym];
    return f ? f.price : null;
  }

  convert(from, to, amount) {
    const pFrom = this.priceOf(from);
    const pTo = this.priceOf(to);
    if (!pFrom || !pTo || !amount || amount <= 0) return null;
    const usdIn = amount * pFrom;
    const feePct = 0.005; // 0,5 % de spread (virtuel)
    return {
      usdIn: +usdIn.toFixed(2),
      out: +((usdIn * (1 - feePct)) / pTo).toFixed(6),
      rate: +(pFrom / pTo).toFixed(6),
      feePct,
    };
  }

  // ---------- Ordres limites ----------
  fillOrders() {
    const t = this.db.read("orders");
    for (const o of Object.values(t)) {
      if (o.status !== "open") continue;
      const p = this.execPrice(o.symbol);
      if (!p) continue;
      if ((o.side === "buy" && p <= o.limitPrice) || (o.side === "sell" && p >= o.limitPrice)) {
        this._fill(o, p);
      }
    }
  }

  /** Cours utilisé pour l'exécution : réel (flux Binance/CG) si connu, sinon simulé. */
  execPrice(sym) {
    const real = this._realPricing ? this._realPricing(sym) : null;
    return real != null ? real : this.priceOf(sym);
  }

  _fill(o, execPrice) {
    const wallets = this.wallet.walletsOf(o.userId);
    if (!wallets.length) return;
    const w = wallets[0];
    const bal = w.balances;
    const pStable = this.execPrice("USDT") || this.priceOf("USDT") || 1;
    let canExecute = true;
    if (o.side === "buy") {
      // Acheter o.symbol en payant en USDT (stable, simplifié).
      const costUsd = o.amount * execPrice;
      const cost = +(costUsd * 1.002).toFixed(2); // frais de réseau mode virtuel
      const usdBal = bal.USDT?.usd || 0;
      if (usdBal < cost) canExecute = false;
      else {
        this.wallet.adjust(o.userId, w.id, "USDT", -(cost / pStable), -cost);
        this.wallet.adjust(o.userId, w.id, o.symbol, o.amount, cost);
      }
    } else {
      // Vendre o.symbol et recevoir en USDT.
      if ((bal[o.symbol]?.amount || 0) < o.amount) canExecute = false;
      else {
        const proceeds = +((o.amount * execPrice * 0.998) / pStable).toFixed(6);
        this.wallet.adjust(o.userId, w.id, o.symbol, -o.amount, -(o.amount * execPrice));
        this.wallet.adjust(o.userId, w.id, "USDT", proceeds, o.amount * execPrice);
      }
    }
    if (!canExecute) return; // on attend le prochain tick

    this.db.patch("orders", o.id, { status: "filled", filledAt: new Date().toISOString(), filledPrice: execPrice });
    this.db.insert("trades", {
      userId: o.userId, kind: "limit_order", symbol: o.symbol, side: o.side,
      amount: o.amount, limitPrice: o.limitPrice, filledPrice: execPrice,
      status: "filled", demo: true,
    });
    const u = this.db.get("users", o.userId);
    if (u) this.db.patch("users", o.userId, { xp: (u.xp || 0) + 5 });
    this.db.insert("events", { userId: o.userId, type: "trade.order_filled", detail: `Ordre ${o.side} ${o.symbol} ${o.amount} rempli (virtuel).` });
    this.db.insert("notifications", {
      userId: o.userId, type: "trade", title: "Ordre rempli (virtuel)",
      body: `${o.side === "buy" ? "Achat" : "Vente"} de ${o.amount} ${o.symbol} exécuté à ${execPrice} $US.`,
      demo: true, read: false,
    });
    this.db.commit();
  }
}

module.exports = { PriceEngine };
