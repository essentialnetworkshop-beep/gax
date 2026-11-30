// ============================================================
// Preuves & Conversion — capture d'écran de trésorerie en jeu
// (plateformes sans API) + conversion en GAX (virtuel, plafonnée,
// traçable, intégrité SHA-256 re-vérifiée à chaque lecture).
// ============================================================
const PROOF_PLATFORMS = [
  ["rockstar", "Rockstar Games (GTA Online, RDR2…)"],
  ["wizard", "Wizard101"],
  ["other", "Autre jeu (capture de trésorerie)"],
];

async function viewProofs() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:220px" }));

  let sum;
  try { sum = await api("/proofs/summary"); }
  catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0].remove();
  wrap.classList.add("view-enter");

  // Prix du GAX (pour l'estimation de conversion)
  let gaxPrice = null;
  try {
    const p = await api("/trade/prices");
    const g = (p.quotes || []).find((q) => q.symbol === "GAX");
    gaxPrice = g ? g.price : null;
  } catch { /* estimation optionnelle */ }

  // ---------- KPI ----------
  wrap.append(h("div", { class: "grid cols-4" },
    kpi("Preuves envoyées", String(sum.total), sum.pending + " en attente", "info"),
    kpi("GAX crédités", (sum.convertedGax || 0).toLocaleString("fr-FR") + " GAX", "≈ " + GAX.fmtPrice(sum.convertedUsd) + " de valeur prouvée", "ok"),
    kpi("Maximum par preuve", GAX.fmtPrice(sum.maxUsdPerProof) + " $", "sécurité (montant limité)", "warn"),
    kpi("Preuves par jour", String(sum.dailyMax), "contre l'abus (plafond)", "warn")));

  // ---------- Comment ça marche aujourd'hui (virtuel) ----------
  wrap.append(h("div", { class: "card proof-howto" },
    h("div", { class: "section-head" }, h("h3", {}, "Comment ça marche aujourd'hui (mode virtuel)"), h("span", { class: "badge demo" }, "GAX VIRTUEL")),
    h("div", { class: "proof-steps" },
      h("div", { class: "pstep" }, h("span", { class: "pstep-no" }, "1"), h("b", {}, "Capture"), h("p", {}, "Fais une capture d'écran de ton argent dans le jeu (Rockstar, Wizard101, autre) — l'écran où l'on voit le solde, jamais un mot de passe.")),
      h("div", { class: "pstep" }, h("span", { class: "pstep-no" }, "2"), h("b", {}, "Envoi"), h("p", {}, "Envoie la capture (image PNG, JPEG, GIF ou WebP, 4 Mo maximum), indique la quantité de monnaie de jeu et sa valeur estimée en dollars (plafond " + GAX.fmtPrice(sum.maxUsdPerProof) + " $ par preuve, " + sum.dailyMax + " par jour).")),
      h("div", { class: "pstep" }, h("span", { class: "pstep-no" }, "3"), h("b", {}, "Empreinte numérique"), h("p", {}, "Le fichier se voit attribuer une empreinte unique (SHA-256, comme une photo d'ADN) au moment de l'envoi, et on la re-vérifie à chaque consultation : si le fichier a été modifié après, c'est détecté (badge « FICHIER MODIFIÉ »).")),
      h("div", { class: "pstep" }, h("span", { class: "pstep-no" }, "4"), h("b", {}, "Crédit GAX"), h("p", {}, "Ton GAX en mode virtuel est crédité dans ton portefeuille (chaque opération est enregistrée) : la valeur en dollars ÷ cours actuel = tes GAX."))),
    h("p", { class: "hint" }, "En mode virtuel, le GAX est un token interne sans valeur réelle : c'est l'outil de preuve qui est testé, pas de l'argent. Ne donne jamais ton mot de passe, ta clé ou ta session de jeu.")));

  // ---------- Et au lancement du GXC (flux réel) ----------
  wrap.append(h("div", { class: "card proof-launch" },
    h("div", { class: "section-head" }, h("h3", {}, "Et quand la crypto GXC sera disponible ?"), h("span", { class: "badge" }, "FLUX RÉEL AU LANCEMENT")),
    h("div", { class: "launch-flow" },
      h("div", { class: "lflow" }, h("span", { class: "lflow-no" }, "1"), h("b", {}, "Contrôle par une personne"), h("p", {}, "Un modérateur vérifie chaque capture convertie : l'image, le montant et la valeur réelle. Seules les preuves honnêtes et vérifiables sont conservées.")),
      h("div", { class: "lflow" }, h("span", { class: "lflow-no" }, "2"), h("b", {}, "Répartition avec délai de sécurité"), h("p", {}, "Ton argent de jeu prouvé devient une part de tokens GXC, remise au lancement par contrat intelligent, avec un délai de déverrouillage (vesting) — pas un retrait immédiat.")),
      h("div", { class: "lflow" }, h("span", { class: "lflow-no" }, "3"), h("b", {}, "Retrait après la création du token"), h("p", {}, "Une fois le token créé et le délai écoulé, ton GAX s'échange contre du GXC réel, retirable vers ton portefeuille Web3. D'ici là, aucun retrait n'est possible : c'est pour cela qu'il n'y a pas de bouton « Envoyer » dans le wallet."))),
    h("p", { class: "hint" }, "En résumé : tu prouves aujourd'hui ton argent de jeu, GAX l'enregistre de façon contrôlable, et au lancement du GXC cette preuve devient ta part de tokens — après vérification humaine, délai de sécurité et déverrouillage programmé.")));

  // ---------- Formulaire de capture ----------
  const platSel = h("select", { class: "input" }, ...PROOF_PLATFORMS.map(([v, l]) => h("option", { value: v }, l)));
  const amtIn = h("input", { class: "input", type: "number", min: "0.0001", step: "any", placeholder: "Ex. 125000 (quantité de monnaie en jeu)" });
  const usdIn = h("input", { class: "input", type: "number", min: "1", step: "any", placeholder: "Ex. 420 (valeur estimée en USD)" });
  const curIn = h("input", { class: "input", value: "GTA$ " });
  const notesIn = h("input", { class: "input", placeholder: "Note (optionnel) : screenshot de l'écran de trésorerie…" });
  const fileIn = h("input", { type: "file", accept: "image/png,image/jpeg,image/gif,image/webp", class: "file-input" });
  const fileBox = h("div", { class: "proof-filebox" }, "Aucun fichier choisi");
  const estLine = h("div", { class: "hint" }, "");
  const submitBtn = h("button", { class: "btn primary", onclick: submitProof }, "Envoyer la preuve");

  function refreshEst() {
    const v = Number(usdIn.value) || 0;
    if (v > 0 && gaxPrice) estLine.textContent = "Estimation de conversion : " + v + " USD ÷ " + GAX.fmtPrice(gaxPrice) + " $/GAX ≈ " + (v / gaxPrice).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " GAX (virtuel)";
    else estLine.textContent = gaxPrice ? "Entrez la valeur USD pour estimer le montant de GAX." : "";
  }
  usdIn.addEventListener("input", refreshEst); refreshEst();

  fileIn.addEventListener("change", () => {
    const f = fileIn.files[0];
    if (!f) { fileBox.textContent = "Aucun fichier choisi"; return; }
    if (!/^image\/(png|jpeg|gif|webp)$/i.test(f.type)) { fileBox.innerHTML = "❌ Format refusé (PNG, JPEG, GIF ou WebP attendus)"; toast("Image", "Format non autorisé.", "err"); fileIn.value = ""; return; }
    if (f.size > 4 * 1048576) { fileBox.innerHTML = "❌ Fichier trop volumineux (max 4 Mo)"; toast("Image", "Max 4 Mo.", "err"); return; }
    fileBox.innerHTML = "";
    const img = h("img", { class: "proof-preview", src: URL.createObjectURL(f), alt: "aperçu" });
    fileBox.append(img, h("span", { class: "hint" }, " " + f.name + " · " + (f.size / 1024).toFixed(0) + " Ko"));
  });

  async function submitProof() {
    const f = fileIn.files[0];
    if (!f) { toast("Capture requise", "Sélectionnez une capture d'écran (preuve de la trésorerie).", "warn"); return; }
    if (!curIn.value.trim()) curIn.value = "USD";
    const reader = new FileReader();
    reader.onload = async () => {
      submitBtn.disabled = true; submitBtn.innerHTML = '<span class="spin"></span> Envoi de la capture…';
      try {
        const r = await api("/proofs", { method: "POST", body: {
          platform: platSel.value, currency: curIn.value.trim(),
          amount: Number(amtIn.value), usdValue: Number(usdIn.value),
          notes: notesIn.value.trim(),
          image: reader.result, // data URI base64
        } });
        toast("Preuve envoyée", "Empreinte SHA-256 enregistrée — convertis-la en GAX ci-dessous.", "ok");
        viewProofs();
      } catch (e) {
        toast("Dépôt de preuve", e.message, "err");
        submitBtn.disabled = false; submitBtn.textContent = "Déposer la preuve";
      }
    };
    reader.onerror = () => { toast("Lecture du fichier impossible", "", "err"); submitBtn.disabled = false; submitBtn.textContent = "Déposer la preuve"; };
    reader.readAsDataURL(f);
  }

  const formCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "📸 Envoyer une preuve (capture d'écran)"), h("span", { class: "badge demo" }, "CONVERSION VIRTUEL")),
    h("p", { class: "muted", style: "font-size:.88rem" },
      "Pour les jeux sans connexion automatique (Rockstar, Wizard101, autres), la capture d'écran de ton argent de jeu est ta ",
      h("b", {}, "preuve concrète de l'argent que tu possèdes"), ". Une empreinte SHA-256 est enregistrée et re-vérifiée à chaque consultation ; le montant converti en GAX est limité (" ,
      GAX.fmtPrice(sum.maxUsdPerProof) + " $ par preuve, " + sum.dailyMax + " par jour) et chaque opération est enregistrée. ",
      h("b", {}, "Ne donne jamais un mot de passe de jeu, une clé ou ta session.")),
    h("div", { class: "row" },
      h("div", { style: "flex:2" }, h("div", { class: "field" }, h("label", {}, "Plateforme / jeu"), platSel)),
      h("div", { style: "flex:1" }, h("div", { class: "field" }, h("label", {}, "Monnaie du jeu"), curIn))),
    h("div", { class: "row" },
      h("div", { style: "flex:2" }, h("div", { class: "field" }, h("label", {}, "Quantité en jeu"), amtIn)),
      h("div", { style: "flex:2" }, h("div", { class: "field" }, h("label", {}, "Valeur estimée (USD)"), usdIn))),
    h("div", { class: "row" },
      h("div", { style: "flex:2" }, h("div", { class: "field" }, h("label", {}, "Note"), notesIn)),
      h("div", { style: "flex:3" }, h("div", { class: "field" }, h("label", {}, "Capture d'écran (PNG/JPEG/GIF/WebP ≤ 4 Mo)"), fileIn, fileBox))),
    estLine,
    submitBtn);
  wrap.append(formCard);

  // ---------- Liste des preuves ----------
  const listCard = h("div", { class: "card", style: "margin-top:16px" },
    h("div", { class: "section-head" }, h("h3", {}, "Mes preuves (" + sum.proofs.length + ")"), h("span", { class: "hint" }, "vérifiée à chaque ouverture (rien n'a été modifié)")));
  const listEl = h("div", { class: "proof-list" });
  listCard.append(listEl);
  if (!sum.proofs.length) listEl.append(h("p", { class: "muted" }, "Aucune preuve pour l'instant. Déposez votre première capture ci-dessus."));
  wrap.append(listCard);

  for (const p of sum.proofs) listEl.append(proofRow(p, gaxPrice));
  GAX.applyTilt(wrap);

  function proofRow(p, gp) {
    const st = p.integrityStatus || p.integrity || "ok";
    const integBadge = st === "ok" ? h("span", { class: "badge on" }, "✓ INTÉGRITÉ VERIFIÉE") : st === "tampered" ? h("span", { class: "badge demo" }, "⚠ FICHIER MODIFIÉ") : h("span", { class: "badge warn" }, "FICHIER MANQUANT");
    const statusLine = p.status === "converted"
      ? h("span", { class: "badge ok" }, "CONVERTI · +" + (p.conversion?.gaxAmount ?? "—") + " GAX @ " + GAX.fmtPrice(p.conversion?.gaxPrice ?? 0))
      : p.status === "canceled" ? h("span", { class: "badge" }, "ANNULÉE") : h("span", { class: "badge warn" }, "EN ATTENTE");
    const row = h("div", { class: "proof-row" },
      h("a", { href: "/api/proofs/" + p.id + "/img", target: "_blank", rel: "noopener" }, h("img", { class: "proof-thumb", src: "/api/proofs/" + p.id + "/img", alt: "Preuve " + p.id, loading: "lazy", onerror: (e) => { e.target.outerHTML = '<div class="glogo proof-thumb">IMG</div>'; } })),
      h("div", { class: "proof-meta" },
        h("div", {}, h("b", {}, p.platform.toUpperCase()), " ", h("span", { class: "hint" }, p.currency + " · " + p.id)),
        h("div", { class: "hint" }, "Quantité : " + p.amount + " " + p.currency + " · Valeur : " + GAX.fmtPrice(p.usdValue) + " · " + new Date(p.createdAt).toLocaleString("fr-FR")),
        h("div", { class: "hint mono", style: "font-size:.68rem" }, "SHA-256 " + p.sha256.slice(0, 24) + "…"),
        h("div", { style: "display:flex;gap:6px;flex-wrap:wrap" }, integBadge, statusLine)),
      h("div", { class: "proof-actions" },
        p.status === "pending" ? h("button", { class: "btn primary sm", onclick: async () => {
          const est = gp ? "≈ " + (p.usdValue / gp).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " GAX " : "";
          if (!confirm("Convertir cette preuve (" + p.usdValue + " USD) en GAX ?\n" + est + "(crédit en mode virtuel, tracé dans votre wallet)")) return;
          try { const r = await api("/proofs/" + p.id + "/convert", { method: "POST" }); toast("Conversion GAX", "+" + r.tx.amount + " GAX crédités (virtuel) — preuve " + p.id + ".", "ok"); viewProofs(); }
          catch (e) { toast("Conversion", e.message, "err"); }
        } }, "Convertir en GAX") : null,
        p.status === "pending" ? h("button", { class: "btn ghost sm", onclick: async () => {
          if (!confirm("Annuler cette preuve ?")) return;
          try { await api("/proofs/" + p.id + "/cancel", { method: "POST" }); toast("Preuve annulée", ""); viewProofs(); }
          catch (e) { toast("Annulation", e.message, "err"); }
        } }, "Annuler") : null));
    return row;
  }

  function kpi(l, v, s, cls) {
    const clsMap = { ok: "accent", info: "cyan", warn: "gold" };
    const el = h("div", { class: "panel kpi", style: "padding:18px" }, h("div", { class: "lbl" }, l), h("div", { class: "val " + (clsMap[cls] || "") }, v), h("div", { class: "sub" }, s));
    wrap.append; return el;
  }
}
