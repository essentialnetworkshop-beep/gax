// ============================================================
// Services DeFi (staking, lending, borrowing — virtuel)
// ============================================================
const DEFI_ICON = { staking: "🏦", lending: "📈", borrowing: "💳" };
const DEFI_TYPE_LABEL = { staking: "Placement (staking)", lending: "Prêt (lending)", borrowing: "Emprunt" };

async function viewDefi() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:220px" }));

  const [svc, positionsRes, wData] = await Promise.all([
    api("/defi/services"), api("/defi/positions"), api("/wallet"),
  ]).catch((e) => { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; });
  wrap.children[0]?.remove();

  const coins = wData.coins.map((c) => c.symbol);

  // Bannière « rendement global »
  const totalAccrued = positionsRes.positions.reduce((s, p) => s + (p.type === "borrowing" ? 0 : (p.interest || 0)), 0);
  wrap.append(
    h("div", { class: "rewards-hero" },
      h("div", { style: "display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px" },
        h("div", {},
          h("div", { class: "live-label" }, h("span", { class: "live-dot" }), "RENDEMENTS EN COURS"),
          h("h2", { style: "margin-top:6px" }, "Vos positions DeFi (virtuel)"),
          h("p", { class: "muted", style: "margin:4px 0 0;max-width:520px" }, "Vos intérêts s'additionnent au fil du temps, selon le taux de chaque service (APY = rendement annuel en pourcentage). Tout est simulé : aucun contrat réel, aucune vraie crypto.")),
        h("div", { style: "text-align:right" },
          h("div", { class: "kpi lbl" }, "Intérêts accumulés (open)"),
          h("div", { class: "kpi val" }, fmtUsd(totalAccrued * 0.42)),
          h("div", { class: "tagline" }, positionsRes.positions.length + " position(s) active(s)")))));

  // Services disponibles
  wrap.append(h("div", { class: "section-head" }, h("h3", {}, "Services disponibles")));
  const grid = h("div", { class: "grid cols-2" });
  for (const s of svc.services) {
    const amtInput = h("input", { class: "input", type: "number", min: "0", step: "any", placeholder: "Montant (" + s.symbol + ")" });
    const card = h("div", { class: "card defi-svc" },
      h("div", { style: "display:flex;justify-content:space-between;align-items:flex-start" },
        h("div", {},
          h("h4", {}, DEFI_ICON[s.type] + " " + s.name),
          h("div", { class: "tagline" }, s.symbol + " · " + s.type)),
        s.type === "borrowing"
          ? h("div", { style: "text-align:right" }, h("div", { class: "apy" }, "max " + Math.round(s.ltv * 100) + "% empruntable"), h("div", { class: "tagline" }, "9 % par an (virtuel)"))
          : h("div", { style: "text-align:right" }, h("div", { class: "apy" }, s.apy + " % par an"), h("div", { class: "tagline" }, "taux de rendement (virtuel)"))),
      h("p", { class: "muted", style: "font-size:.86rem;margin:8px 0 12px" }, s.desc),
      h("div", { class: "row" },
        h("div", {}, amtInput),
        h("div", { style: "flex:0 0 auto" },
          h("button", { class: "btn full", onclick: async () => {
            try {
              const r = await api(`/defi/${s.id}/open`, { method: "POST", body: { amount: Number(amtInput.value) } });
              toast(s.name + " ouvert (virtuel)", s.type === "borrowing" ? "Votre caution est bloquée, vous recevez " + r.position.amount + " GAX." : "Votre placement est en cours, il rapporte " + s.apy + " % par an.");
              viewDefi();
            } catch (e) { toast("Ouverture", e.message, "err"); }
          } }, s.type === "borrowing" ? "Emprunter" : "Ouvrir la position"))));
    grid.append(card);
  }
  wrap.append(grid);

  // Positions actives (accrual live)
  wrap.append(h("div", { class: "section-head" }, h("h3", {}, "Positions actives"), h("span", { class: "live-label" }, h("span", { class: "live-dot" }), "ACCUMULATION EN DIRECT")));
  const posBox = h("div", {});
  wrap.append(posBox);

  function renderPositions() {
    const list = positionsRes.positions;
    if (!list.length) { posBox.replaceChildren(h("p", { class: "muted" }, "Aucune position active. Ouvrez un service ci-dessus : les intérêts commenceront à s'accumuler en direct (virtuel).")); return; }
    posBox.replaceChildren(...list.map((p) => positionCard(p)));
  }

  function positionCard(p) {
    const isBorrow = p.type === "borrowing";
    const secs = (p.accrued && p.accrued.secs) || 0;
    const etaH = Math.max(0, (365 * 24 * 3600 - secs) / 3600);

    const left = h("div", {},
      h("b", {}, DEFI_TYPE_LABEL[p.type] + " — " + p.symbol),
      h("div", { class: "tagline" }, isBorrow ? "Caution " + p.collateral + " " + p.symbol + " (bloquée)" : "Montant " + p.amount + " " + p.symbol + " · rendement " + p.apy + "%/an"));
    const right = h("div", { style: "text-align:right" },
      isBorrow
        ? h("div", {}, h("span", { class: "kpi val" }, p.accrued.debtNow + " GAX"), h("div", { class: "hint" }, "dette courante"))
        : h("div", {}, h("span", { class: "kpi val accent" }, "+" + p.interest + " " + p.symbol), h("div", { class: "hint" }, "≈ " + fmtUsd(p.accrued ? p.accrued.usd : 0))),
      p.liquidationRisk ? h("div", { class: "risk" }, "⚠ attention : caution trop faible, l'emprunt peut être fermé d'office (simulé)") : null);
    const head = h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:10px" }, left, right);

    const accrual = h("div", { class: "accrual" },
      h("div", { class: "lbl" }, isBorrow ? "Temps écoulé" : "Accrual en cours"),
      h("div", { class: "val" }, formatDuration(secs)),
      h("div", { class: "hint" }, isBorrow ? "Le montant à rembourser grandit avec les intérêts (virtuel)." : "~" + Math.floor(etaH / 24) + " jours avant la remise en service automatique (virtuel)."));

    const closeBtn = h("button", { class: "btn sm", onclick: async () => {
      try {
        await api(`/defi/${p.serviceId}/close`, { method: "POST", body: { positionId: p.id, withdraw: !isBorrow } });
        toast("Position clôturée (virtuel)", isBorrow ? "Emprunt remboursé, collatéral libéré." : "Capital + intérêts " + p.interest + " " + p.symbol + " retirés.");
        viewDefi();
      } catch (e) { toast("Clôture", e.message, "err"); }
    } }, isBorrow ? "Rembourser & libérer" : "Réclamer & retirer");

    return h("div", { class: "card" }, head, accrual, h("div", { style: "margin-top:10px" }, closeBtn));
  }
  renderPositions();
  // Re-poll toutes les 5 s pour un accrual « live » visible sans recharger la vue
  addLive(5000, async () => {
    try { const d = await api("/defi/positions"); positionsRes.positions = d.positions; renderPositions(); } catch {}
  });
}

function formatDuration(secs) {
  const d = Math.floor(secs / 86400), hh = Math.floor((secs % 86400) / 3600), mm = Math.floor((secs % 3600) / 60);
  if (d > 0) return d + "j " + hh + "h " + mm + "m";
  if (hh > 0) return hh + "h " + mm + "m";
  return mm + "m " + Math.floor(secs % 60) + "s";
}
