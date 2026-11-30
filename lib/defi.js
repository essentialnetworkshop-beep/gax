"use strict";
// GAX — Services DeFi (mode virtuel).
//  - Staking : verrouillez un actif pour un APY ; les intérêts s'accumulent au fil du temps.
//  - Lending : prêtez un actif à la communauté pour un APY.
//  - Borrowing : empruntez contre collatéral (LTV simulée) ; le remboursement clôt la position.
//  Chaque position est enregistrée côté serveur et ses rendements sont recalculés
//  à la demande (accrual par date), pas par tick — pour rester léger et prévisible.
const { now } = require("./util");

const DEFI_SERVICES = [
  { id: "stake", name: "GAX Staking", type: "staking", apy: 12.5, symbol: "GAX", desc: "Verrouillez vos GAX et gagnez un APY de 12,5 % (virtuel). Débloquage instantané." },
  { id: "lending", name: "Lending ETH", type: "lending", apy: 6.8, symbol: "ETH", desc: "Prêtez vos ETH à la communauté (APY 6,8 % — virtuel). Sortie instantanée." },
  { id: "lending-usdc", name: "Lending USDT", type: "lending", apy: 4.2, symbol: "USDT", desc: "Prêtez vos USDT (APY 4,2 % — virtuel)." },
  { id: "borrow", name: "Borrow GAX", type: "borrowing", ltv: 0.8, symbol: "GAX", desc: "Empruntez du GAX contre un collatéral stable (LTV 80 % — virtuel)." },
];

class DefiService {
  constructor(db, wallet, rewards) {
    this.db = db;
    this.wallet = wallet;
    this.rewards = rewards;
  }

  services() { return { services: DEFI_SERVICES, demo: true }; }

  positionsOf(userId) {
    const t = this.db.read("defi_positions");
    return Object.values(t)
      .filter((p) => p.userId === userId && p.status === "open")
      .map((p) => this.enrich(p));
  }

  enrich(p) {
    const open = new Date(p.openedAt).getTime();
    const secs = Math.max(0, (Date.now() - open) / 1000);
    let interest = 0;
    let accrued = null;
    let liquidationRisk = false;
    if (p.type === "staking" || p.type === "lending") {
      const rate = p.apy / 100 / (365 * 24 * 3600);
      interest = p.amount * rate * secs;
      accrued = {
        gax: +(interest).toFixed(4),
        usd: +(interest * this.wallet.priceUsdOf(p.symbol)).toFixed(2),
        secs,
        eta: 365 * 24 * 3600 - secs,
      };
    } else if (p.type === "borrowing") {
      const interest = p.amount * (p.apy || 9) / 100 / (365 * 24 * 3600) * secs;
      accrued = { debtNow: +(p.amount + interest).toFixed(4), secs };
      liquidationRisk = p.collateralUsd < (p.amount + interest) * 0.6;
    }
    return {
      ...p,
      interest: +(interest || 0).toFixed(4),
      accrued,
      liquidationRisk,
      demo: true,
    };
  }

  openPosition(userId, serviceId, amount, payWith) {
    const svc = DEFI_SERVICES.find((s) => s.id === serviceId);
    if (!svc) throw { code: "unknown_service", status: 404, message: "Service DeFi inconnu." };
    if (!(amount > 0)) throw { code: "bad_amount", status: 400, message: "Montant invalide." };
    const wallets = this.wallet.walletsOf(userId);
    if (!wallets.length) throw { code: "no_wallet", status: 400, message: "Créez d'abord un wallet (virtuel)." };
    const w = wallets[0];

    if (svc.type === "borrowing") {
      const need = amount * 1.25; // collatéral = emprunt / LTV
      const bal = w.balances[svc.symbol]?.amount || 0;
      if (bal < need) throw { code: "insufficient_collateral", status: 400, message: `Collatéral requis : ${need.toFixed(2)} ${svc.symbol} (vous avez ${bal}).` };
      const collateralUsd = need * this.wallet.priceUsdOf(svc.symbol);
      this.wallet.adjust(userId, w.id, svc.symbol, -need, -collateralUsd);
      this.wallet.adjust(userId, w.id, "GAX", amount, amount * this.wallet.priceUsdOf("GAX"));
      const pos = this.db.insert("defi_positions", {
        userId, serviceId, type: "borrowing", symbol: svc.symbol,
        amount, collateral: need, collateralUsd: +collateralUsd.toFixed(2),
        apy: 9, status: "open", openedAt: now(), demo: true,
      });
      this._grant(userId, "Ouverture emprunt DeFi (virtuel)");
      return this.enrich(pos);
    }

    const bal = w.balances[svc.symbol]?.amount || 0;
    if (bal < amount) throw { code: "insufficient_funds", status: 400, message: `Solde ${svc.symbol} insuffisant (${bal}) pour ${amount}.` };
    this.wallet.adjust(userId, w.id, svc.symbol, -amount, -amount * this.wallet.priceUsdOf(svc.symbol));
    const pos = this.db.insert("defi_positions", {
      userId, serviceId, type: svc.type, symbol: svc.symbol,
      amount, apy: svc.apy, status: "open", openedAt: now(), demo: true,
    });
    this._grant(userId, `Position DeFi ${svc.name} (virtuel)`);
    return this.enrich(pos);
  }

  closePosition(userId, positionId, withdraw = true) {
    const p = this.db.get("defi_positions", positionId);
    if (!p || p.userId !== userId || p.status !== "open") throw { code: "not_found", status: 404, message: "Position introuvable." };
    const wallets = this.wallet.walletsOf(userId);
    const w = wallets[0];
    const e = this.enrich(p);
    if (p.type === "borrowing") {
      const debt = e.accrued.debtNow;
      const repay = Math.min(debt, w.balances["GAX"]?.amount || 0);
      this.wallet.adjust(userId, w.id, "GAX", -repay, -repay * this.wallet.priceUsdOf("GAX"));
      const collateralBack = p.collateral;
      this.wallet.adjust(userId, w.id, p.symbol, collateralBack, collateralBack * this.wallet.priceUsdOf(p.symbol));
      this.db.patch("defi_positions", positionId, { status: "closed", closedAt: now(), repaid: repay });
      this._grant(userId, `Clôture emprunt DeFi (virtuel)`);
      return { closed: true, repaid: repay, remaining: +(debt - repay).toFixed(4), collateralReturned: collateralBack };
    }
    if (withdraw) {
      const back = e.interest;
      this.wallet.adjust(userId, w.id, p.symbol, p.amount + back, (p.amount + back) * this.wallet.priceUsdOf(p.symbol));
    }
    this.db.patch("defi_positions", positionId, { status: "closed", closedAt: now(), interestPaid: e.interest });
    this._grant(userId, `Clôture position DeFi ${p.serviceId} (virtuel)`);
    return { closed: true, interest: e.interest, withdrawn: withdraw };
  }

  _grant(userId, reason) {
    this.rewards.grant(userId, { xp: 10, gems: 5, reason });
  }
}

module.exports = { DefiService, DEFI_SERVICES };
