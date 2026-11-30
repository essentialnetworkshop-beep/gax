"use strict";
// GAX — Service d'activité & rétention des gains (décote d'inactivité).
//
// Règle (mode virtuel, entièrement traçable) :
//   • chaque requête authentifiée rafraîchit l'horodatage d'activité (lastActivityAt) ;
//   • au-delà de 24 h d'absence, le solde de GAX commence à se déprécier de
//     2 % par jour d'inactivité (plafond 30 %) ;
//   • la décote est appliquée de façon différée : au premier retour
//     (GET /activity ou dashboard), le pourcentage dû est prélevé sur les
//     soldes GAX des wallets, tracé comme transaction wallet « inactivity_decay »
//     (sortante, confirmée), notifié, et le compteur d'inactivité est remis à zéro ;
//   • toute activité réelle remet le compteur à zéro : les gains restent
//     réservés aux membres actifs, bienveillants et réguliers.
//
// simulateInactivity (virtuel) permet de remonter lastActivityAt pour tester le
// mécanisme sans réellement attendre.

const { now } = require("./util");

const DAY_MS = 86_400_000;
const DECAY_PER_DAY = 0.02;   // 2 % du GAX par jour d'inactivité
const DECAY_MAX = 0.30;       // plafonné à 30 % (au-delà de 15 jours d'absence)
const TOUCH_THROTTLE_MS = 30 * 60_000; // touch() n'écrit que si l'ancre a plus de 30 min

class ActivityService {
  constructor(db, wallet) {
    this.db = db;
    this.wallet = wallet;
  }

  /** Horodatage d'activité effectif (ancre initiale = création du compte). */
  _lastActive(userId) {
    const u = this.db.get("users", userId);
    if (!u) return Date.now();
    const la = u.lastActivityAt ? new Date(u.lastActivityAt).getTime() : null;
    return la != null && Number.isFinite(la) ? la : new Date(u.createdAt).getTime();
  }

  totalGax(userId) {
    const wallets = this.wallet.walletsOf(userId);
    return +wallets.reduce((s, w) => s + ((w.balances && w.balances.GAX && w.balances.GAX.amount) || 0), 0).toFixed(6);
  }

  /**
   * Décote différée : si l'utilisateur est resté ≥ 1 jour sans activité,
   * prélève min(30 %, 2 % × jours) de GAX sur ses wallets, trace, notifie,
   * puis remet le compteur à zéro. Retourne le rapport d'application.
   */
  ensureDecay(userId) {
    const tNow = Date.now();
    const last = this._lastActive(userId);
    const days = Math.max(0, Math.floor((tNow - last) / DAY_MS));
    const pct = Math.min(DECAY_MAX, DECAY_PER_DAY * days);
    if (pct <= 0) return { applied: false, days: 0, pct: 0, gax: 0 };

    const total = this.totalGax(userId);
    const target = total > 0 ? +(total * pct).toFixed(6) : 0;
    let remaining = target;
    let totalTaken = 0;
    const affected = [];
    if (target > 0) {
      const usdRate = this.wallet.priceUsdOf("GAX") || 0.42;
      for (const w of this.wallet.walletsOf(userId)) {
        if (remaining <= 0) break;
        const bal = (w.balances && w.balances.GAX && w.balances.GAX.amount) || 0;
        const take = +Math.min(bal, remaining).toFixed(6);
        if (take <= 0) continue;
        remaining = +(remaining - take).toFixed(6);
        totalTaken += take;
        // Une transaction confirmée « out » fait déjà la soustraction du solde
        // (recordTransaction ajuste le solde) : on ne re-soustrait donc pas via adjust().
        this.wallet.recordTransaction(userId, w.id, {
          type: "inactivity_decay", symbol: "GAX", amount: take,
          usd: +(take * usdRate).toFixed(2), direction: "out", status: "confirmed",
          note: "Décote d'inactivité : -" + Math.round(pct * 1000) / 10 + " % du GAX (" + days + " j sans activité).",
        });
        affected.push({ walletId: w.id, taken: take });
      }
    }
    this.db.patch("users", userId, {
      lastActivityAt: now(),
      lastDecay: { at: now(), days, pct: +pct.toFixed(4), gax: +totalTaken.toFixed(6) },
    });
    this.db.insert("events", { userId, type: "activity.decay", detail: "Décote d'inactivité : -" + Math.round(pct * 1000) / 10 + " % de GAX après " + days + " j d'absence (virtuel)." });
    this.db.insert("notifications", {
      userId, type: "activity", title: "Décote d'inactivité appliquée",
      body: "-" + Math.round(pct * 1000) / 10 + " % de GAX prélevé après " + days + " j sans activité. Reviens régulièrement pour conserver tes gains.",
      demo: true, read: false,
    });
    return { applied: true, days, pct: +pct.toFixed(4), gax: +totalTaken.toFixed(6), affected };
  }

  /** Rafraîchit l'horodatage d'activité (throttlé à 30 min). */
  touch(userId) {
    const tNow = Date.now();
    if (tNow - this._lastActive(userId) >= TOUCH_THROTTLE_MS) {
      this.db.patch("users", userId, { lastActivityAt: now() });
    }
  }

  /** Mode virtuel : fait semblant que l'utilisateur est parti depuis N jours. */
  simulateInactivity(userId, days) {
    const d = Math.max(1, Math.min(365, Number(days) || 1));
    this.db.patch("users", userId, { lastActivityAt: new Date(Date.now() - d * DAY_MS).toISOString() });
    return { simulatedDays: d, note: "Ancre d'activité remontée de " + d + " j (virtuel). La décote sera appliquée au prochain GET /activity." };
  }

  /** Vue pour l'UI : compteurs, règles, dernière décote, scénarios hypothétiques. */
  status(userId) {
    const u = this.db.get("users", userId) || {};
    const total = this.totalGax(userId);
    const lastDecay = u.lastDecay || null;
    const last = this._lastActive(userId);
    const idleDays = Math.max(0, Math.floor((Date.now() - last) / DAY_MS));
    const hypotheticals = [3, 7, 14, 30].map((d) => {
      const pct = Math.min(DECAY_MAX, DECAY_PER_DAY * d);
      return { days: d, pct: +pct.toFixed(4), gaxAtRisk: +(total * pct).toFixed(4) };
    });
    return {
      demo: true,
      rules: {
        perDayPct: Math.round(DECAY_PER_DAY * 100),
        maxPct: Math.round(DECAY_MAX * 100),
        triggerDays: 1,
        note: "Règle simple : si tu ne viens pas, 2 % de ton GAX s'évapore par jour d'absence (30 % maximum). Dès que tu reviens faire quelque chose, le compteur repart à zéro : tes gains restent réservés à ceux qui participent régulièrement.",
      },
      totalGax: total,
      idleDaysSinceLastActivity: idleDays,
      lastDecay,
      hypotheticals,
    };
  }
}

module.exports = { ActivityService, DECAY_PER_DAY, DECAY_MAX, TOUCH_THROTTLE_MS };
