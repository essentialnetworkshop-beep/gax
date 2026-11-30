// ============================================================
// Trading — graphique pro (bougies OHLCV + volume + MA + crosshair),
// carnet de profondeur, flux de dernières exécutions, swap & ordres limites.
// ============================================================
async function viewTrade() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:240px" }));

  const [prices, wData, ordersRes, status] = await Promise.all([
    api("/trade/prices"), api("/wallet"), api("/trade/orders"), api("/trade/status"),
  ]).catch((e) => { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; });
  wrap.children[0]?.remove();
  wrap.classList.add("view-enter");

  const coins = prices.quotes;
  const sel = coins.find((c) => c.symbol === "BTC")?.symbol || coins[0]?.symbol || "BTC";
  const selEl = h("select", { class: "input", style: "width:200px", onchange: () => loadAll() },
    ...coins.map((c) => h("option", { value: c.symbol }, c.symbol + (c.source === "sim" ? " (GAX virtuel)" : ""))));
  selEl.value = sel;

  const src = status.source || "sim";
  const srcBadge = src === "sim"
    ? h("span", { class: "badge demo" }, "FLUX SIMULÉ (HORS LIGNE)")
    : h("span", { class: "badge src-live" }, h("span", { class: "live-dot" }), " MARCHÉ RÉEL — " + src.toUpperCase());

  // ----- Zones : graphique + swap/ordres | carnet + trades -----
  const chartCard = h("div", { class: "card" });
  const rightCol = h("div", {});
  const grid = h("div", { class: "trade-grid" }, chartCard, rightCol);
  wrap.append(grid);

  // ----- Graphique pro -----
  let currentInterval = "1h";
  const chartCfg = { type: "candles", interval: "1h", height: 380, showVolume: true, showMA: true };
  const chartHost = h("div", {});
  const chart = GAX.makeProChart(chartHost, chartCfg);

  const pxNow = h("div", { class: "price-now", html: "—" });
  const chgEl = h("span", { class: "badge" }, "");
  const rangePill = h("div", { class: "range-pill" }, ...["1m", "5m", "15m", "1h", "4h", "1d"].map((iv, i) => {
    const b = h("button", { class: i === 3 ? "on" : "" }, iv);
    b.dataset.iv = iv;
    b.onclick = () => {
      rangePill.querySelectorAll("button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
      currentInterval = iv;
      loadAll();
    };
    return b;
  }));
  const maToggle = h("div", { class: "chip-toggle on", onclick: (e) => { e.target.classList.toggle("on"); chartCfg.showMA = e.target.classList.contains("on"); redrawChart(); } }, "MA20");
  const volToggle = h("div", { class: "chip-toggle on", onclick: (e) => { e.target.classList.toggle("on"); chartCfg.showVolume = e.target.classList.contains("on"); redrawChart(); } }, "VOLUME");

  chartCard.append(
    h("div", { class: "row", style: "margin-bottom:10px" },
      h("div", {},
        h("div", { style: "display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px" },
          h("span", { class: "live-label" }, "GRAPHIQUE TEMPS RÉEL"), srcBadge, selEl, rangePill, maToggle, volToggle),
        h("div", { style: "display:flex;align-items:baseline;gap:12px;flex-wrap:wrap" }, pxNow, chgEl))),
    chartHost,
    h("p", { class: "hint" }, "Bougies OHLCV (Binance) + volume + moyenne mobile 20. Survolez le graphique : crosshair + détail O/H/B/C. ",
      h("span", { onclick: () => loadAll(), style: "cursor:pointer;color:var(--accent)" }, "Rafraîchir ↻")));

  const depthCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Carnet de profondeur"), h("span", { class: "hint" }, "12 niveaux")),
    h("div", { id: "depth-book", class: "depth-book" }, h("p", { class: "muted" }, "Chargement…")));
  const tradesCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Dernières exécutions"), h("span", { class: "hint" }, "20 trades")),
    h("div", { id: "recent-trades" }, h("p", { class: "muted" }, "Chargement…")));
  rightCol.append(h("div", { style: "display:grid;gap:16px" }, depthCard, tradesCard));

  // ----- Chargement des données pro -----
  let chartData = null;
  async function loadAll() {
    const sym = selEl.value;
    chartCfg.interval = currentInterval;
    try {
      const d = await api("/trade/klines?symbol=" + sym + "&interval=" + currentInterval + "&limit=96");
      chartData = d;
      redrawChart();
      const last = d.candles[d.candles.length - 1];
      const first = d.candles[0];
      const chg = ((last.c - first.o) / first.o) * 100;
      pxNow.innerHTML = GAX.fmtPrice(last.c) + " <span class=\"unit\">" + sym + "</span>";
      chgEl.className = "badge " + (chg >= 0 ? "ok" : "warn");
      chgEl.textContent = (chg >= 0 ? "▲ +" : "▼ ") + Math.abs(chg).toFixed(2) + "% (" + currentInterval + ")";
    } catch { pxNow.textContent = "—"; }
    loadDepth(sym);
    loadTrades(sym);
  }
  function redrawChart() {
    if (chartData) {
      chart.setData(chartData.candles);
      if (chartData.source === "sim" && chartData.note) {
        let n = $("#gc-note", chartCard);
        if (!n) { n = h("p", { id: "gc-note", class: "hint", style: "color:var(--warn)" }, ""); chartHost.after(n); }
        n.textContent = "⚠ " + chartData.note;
      } else {
        $("#gc-note", chartCard)?.remove();
      }
    }
  }
  async function loadDepth(sym) {
    try {
      const d = await api("/trade/depth?symbol=" + sym);
      const el = $("#depth-book");
      if (!el) return; // vue quittée entre-temps
      if (d.bids && d.bids.length) GAX.depthBook(d.bids, d.asks, d.last, el);
      else { el.innerHTML = "<p class='muted' style='padding:14px'>" + (d.note || "Carnet indisponible pour cet actif.") + "</p>"; }
    } catch { const el = $("#depth-book"); if (el) el.innerHTML = "<p class='muted' style='padding:14px'>Carnet momentanément indisponible.</p>"; }
  }
  async function loadTrades(sym) {
    try {
      const d = await api("/trade/trades?symbol=" + sym + "&limit=20");
      const el = $("#recent-trades");
      if (!el) return; // vue quittée entre-temps
      if (d.trades && d.trades.length) {
        el.innerHTML = "<table class='table' style='font-family:var(--mono);font-size:.78rem'><tbody>" +
          d.trades.map((t) => {
            const buy = !t.m;
            return `<tr><td class="${buy ? "up" : "down"}">${buy ? "BUY" : "SELL"}</td><td>${GAX.fmtPrice(t.p)}</td><td>${Number(t.q).toPrecision(6)}</td><td>${new Date(t.t).toLocaleTimeString("fr-FR")}</td></tr>`;
          }).join("") + "</tbody></table>";
      } else el.innerHTML = "<p class='muted' style='padding:10px'>" + (d.note || "Flux momentanément indisponible.") + "</p>";
    } catch { const el = $("#recent-trades"); if (el) el.innerHTML = "<p class='muted' style='padding:10px'>Flux indisponible.</p>"; }
  }
  loadAll();
  addLive(60000, loadAll);

  // ----- Swap (cours réels quand l'actif est connu) -----
  const fromSel = h("select", { class: "input" }, ...coins.map((c) => h("option", { value: c.symbol }, c.symbol + " — " + (c.name || ""))));
  fromSel.value = "USDT";
  const toSel = h("select", { class: "input" }, ...coins.map((c) => h("option", { value: c.symbol }, c.symbol + " — " + (c.name || ""))));
  toSel.value = "BTC";
  const amtInput = h("input", { class: "input", type: "number", min: "0", step: "any", placeholder: "10" });
  const balInfo = h("div", { class: "hint" }, "");
  const resultBox = h("div", { class: "hidden" });

  function walletBal(sym) { const w = wData.wallets[0]; return w ? (w.balances[sym]?.amount || 0) : 0; }
  function updateBalInfo() {
    balInfo.textContent = "Solde " + fromSel.value + " disponible : " + walletBal(fromSel.value).toPrecision(6);
    balInfo.innerHTML = "Solde " + fromSel.value + " disponible : " + walletBal(fromSel.value).toPrecision(6);
  }
  fromSel.addEventListener("change", updateBalInfo);
  updateBalInfo();

  const swapCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "↔️ Swap instantané"), h("span", { class: "badge demo" }, "SPREAD 0,5 % — VIRTUEL")),
    h("div", { class: "swap-grid" },
      h("div", { class: "field" }, h("label", {}, "De (vous payez)"), fromSel, h("div", { class: "field" }, h("label", {}, "Montant"), amtInput), updateBalInfo(), balInfo),
      h("div", { class: "swap-mid" }, h("div", { class: "arrow", title: "Inverser", onclick: () => { const t = fromSel.value; fromSel.value = toSel.value; toSel.value = t; } }, "⇅")),
      h("div", { class: "field" }, h("label", {}, "Vers (vous recevez)"), toSel)),
    h("button", { class: "btn primary full", onclick: async () => {
      try {
        const d = await api("/trade/swap", { method: "POST", body: { from: fromSel.value, to: toSel.value, amount: Number(amtInput.value) } });
        resultBox.classList.remove("hidden");
        resultBox.innerHTML = `<div class="swap-result pop"><b class="big accent">+${d.conversion.out.toFixed(4)} ${toSel.value}</b><br><span class="hint">1 ${fromSel.value} ≈ ${d.conversion.rate} ${toSel.value} · cours ${d.conversion.priceSource || "mélange"} · frais ${(d.conversion.feePct * 100)} % (virtuel)</span></div>`;
        toast("Swap exécuté (virtuel)", `+${d.conversion.out.toFixed(4)} ${toSel.value} crédité (aucune transaction réelle).`);
        updateBalInfo();
      } catch (e) { toast("Swap", e.message, "err"); }
    } }, "Exécuter le swap (virtuel)"),
    resultBox);
  wrap.append(swapCard);

  // ----- Ordres limites (exécutés au cours réel par le moteur) -----
  const sideSel = h("select", { class: "input" }, h("option", { value: "buy" }, "Acheter"), h("option", { value: "sell" }, "Vendre"));
  const ordSym = h("select", { class: "input" }, ...coins.map((c) => h("option", { value: c.symbol }, c.symbol)));
  const ordAmt = h("input", { class: "input", type: "number", min: "0", step: "any", placeholder: "Montant" });
  const ordPrice = h("input", { class: "input", type: "number", min: "0", step: "any", placeholder: "Prix limite ($US)" });
  const ordersList = h("div", {});
  const ordersCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "⏱ Ordres limites"), h("span", { class: "hint" }, "exécutés au cours réel si l'actif y figure")),
    h("div", { class: "row" },
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Côté"), sideSel)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Actif"), ordSym)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Montant"), ordAmt)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Prix limite ($US)"), ordPrice)),
      h("div", { style: "display:flex;align-items:flex-end" }, h("button", { class: "btn full", onclick: async () => {
        try {
          await api("/trade/orders", { method: "POST", body: { side: sideSel.value, symbol: ordSym.value, amount: Number(ordAmt.value), limitPrice: Number(ordPrice.value) } });
          toast("Ordre placé (virtuel)", "Exécuté quand le cours traverse " + ordPrice.value + " $US.");
          refreshOrders();
        } catch (e) { toast("Ordre", e.message, "err"); }
      } }, "Placer l'ordre"))),
    h("p", { class: "hint", style: "margin:8px 0" }, "Le moteur vérifie les cours (réels quand l'actif est sur Binance/CoinGecko, simulé pour le GAX) : un ordre OPEN s'exécute dès que le prix le traverse. Annulable tant qu'il est open."),
    ordersList);
  wrap.append(ordersCard);

  async function refreshOrders() {
    try {
      const d = await api("/trade/orders");
      const orders = d.orders || [];
      ordersList.replaceChildren(
        ...(orders.length ? orders.map(renderOrder) : [h("p", { class: "muted" }, "Aucun ordre. Placez-en un ci-dessus : il s'exécute seul si le prix traverse votre limite.")]));
    } catch {}
  }
  function renderOrder(o) {
    const stCls = o.status === "open" ? "open" : o.status === "filled" ? "filled" : "canceled";
    const crossed = (o.side === "buy" && o.livePrice <= o.limitPrice) || (o.side === "sell" && o.livePrice >= o.limitPrice);
    return h("div", { class: "order-row" + (o.status === "open" ? "" : " done") },
      h("div", {}, h("span", { class: "st " + stCls }, o.status === "open" ? "● OPEN" : o.status === "filled" ? "✓ REMPLI" : "× ANNULÉ"),
        h("div", { class: "hint" }, `${o.side === "buy" ? "ACHAT" : "VENTE"} ${o.amount} ${o.symbol} @ ${o.limitPrice} $`)),
      h("div", {}, h("b", { class: "mono" }, GAX.fmtPrice(o.livePrice)), h("div", { class: "hint" }, "cours actuel")),
      o.status === "open" ? h("div", { class: "hint" }, crossed ? "⚡ prêt à se remplir" : "en attente") : h("div", { class: "hint" }, "exécuté"),
      o.status === "open" ? h("button", { class: "btn sm", onclick: async () => {
        try { await api(`/trade/orders/${o.id}/cancel`, { method: "POST" }); toast("Ordre annulé", ""); refreshOrders(); }
        catch (e) { toast("Annulation", e.message, "err"); }
      } }, "Annuler") : null);
  }
  refreshOrders();
  addLive(30000, refreshOrders);

  GAX.applyTilt(wrap);
}
