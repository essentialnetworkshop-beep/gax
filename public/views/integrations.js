// ============================================================
// Plateformes de connexion — Steam / Epic / Rockstar / Wizard101
// Données RÉELLES (Steam API officielle, Epic OAuth2) ou liaison manuelle honnête.
// ============================================================
async function viewIntegrations() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:220px" }));

  let d;
  try { d = await api("/integrations"); }
  catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0].remove();
  wrap.classList.add("view-enter");

  const P = Object.fromEntries(d.platforms.map((p) => [p.id, p]));
  const F = d.features || {};
  const qs = new URLSearchParams((location.hash.split("?")[1]) || "");
  if (qs.get("epic") === "ok") toast("Epic Games connecté", "Votre compte Epic est relié à GAX.", "ok");
  if (qs.get("epic") === "error") toast("Connexion Epic", "La connexion a été annulée ou refusée par Epic Games.", "err");

  // ---------- En-tête honnête ----------
  wrap.append(h("div", { class: "card", style: "margin-bottom:16px" },
    h("div", { class: "section-head" },
      h("h3", {}, "Connexion à vos plateformes de jeux"),
      h("span", { class: "hint" }, "Chaque niveau est affiché tel quel : réel, OAuth2 ou manuel")),
    h("p", { class: "muted", style: "font-size:.9rem" },
      "GAX ne demande ", h("b", {}, "jamais de mot de passe de jeu"), ". Pour Steam et Epic Games, les données lues sont ",
      h("b", { class: "accent" }, "réellement issues des API officielles"), " (votre compte, avec vos identifiants). ",
      "Rockstar et Wizard101 n'exposant aucune API publique, leur liaison est ",
      h("b", {}, "manuelle et déclarative"), " : aucun scraping de Social Club, aucune donnée envoyée.")));

  const grid = h("div", { class: "grid cols-2" });
  wrap.append(grid);
  grid.append(steamCard(P.steam), epicCard(P.epic), rockstarCard(P.rockstar), wizardCard(P.wizard));
  GAX.applyTilt(wrap);

  function connectedBanner(p, extra) {
    if (!p.connected) return null;
    return h("div", { class: "connected-row" },
      h("span", { class: "badge " + (p.data.mode === "real" ? "on" : p.data.mode === "oauth" ? "ok" : "") }, p.data.mode === "real" ? "● CONNECTÉ (API RÉELLE)" : p.data.mode === "oauth" ? "● CONNECTÉ (OAUTH2 RÉEL)" : "● LIÉ (MANUEL)"),
      extra,
      h("div", { style: "margin-left:auto" },
        h("button", { class: "btn ghost sm", onclick: async () => {
          if (!confirm("Révoquer la connexion " + p.name + " ?")) return;
          try { await api("/integrations/" + p.id + "/disconnect", { method: "POST" }); toast(p.name + " révoqué", ""); viewIntegrations(); }
          catch (e) { toast("Révocation", e.message, "err"); }
        } }, "Révoquer")));
  }

  // ---------- STEAM (API officielle réelle) ----------
  function steamCard(p) {
    const keyIn = h("input", { class: "input mono", placeholder: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4" });
    const idIn = h("input", { class: "input mono", placeholder: "steamcommunity.com/id/monpseudo ou 76561198…" });
    const keyField = h("div", { class: "field" + (F.steamServerKey ? " hidden" : "") }, h("label", {}, "Clé Web API Steam" + (F.steamServerKey ? " (facultative)" : "")), keyIn,
        h("a", { href: "https://steamcommunity.com/dev/apikey", target: "_blank", rel: "noopener", class: "hint", style: "color:var(--accent)" }, "Où récupérer ma clé ? (gratuite)"));
    const form = h("div", {},
      h("div", { class: "field" }, h("label", {}, "Votre profil Steam"), idIn,
        h("p", { class: "hint" }, "Collez l'URL de votre profil, votre identifiant personnalisé ou votre SteamID64. Profil et bibliothèque doivent être publics.")),
      keyField,
      F.steamServerKey ? h("button", { type: "button", class: "btn ghost sm", onclick: (ev) => { keyField.classList.toggle("hidden"); ev.target.remove(); } }, "Utiliser ma propre clé Steam Web API") : null);
    const connectBtn = h("button", { class: "btn primary full", onclick: async () => {
      connectBtn.disabled = true; connectBtn.innerHTML = '<span class="spin"></span> Vérification API Steam…';
      try {
        const r = await api("/integrations/steam/connect", { method: "POST", body: { apiKey: keyIn.value.trim(), steamId64: idIn.value.trim() } });
        toast("Steam connecté", "API officielle vérifiée — " + r.conn.profile?.personaName, "ok");
        viewIntegrations();
      } catch (e) {
        toast("Connexion Steam", e.message, "err");
        connectBtn.disabled = false; connectBtn.textContent = "Vérifier & connecter";
      }
    } }, "Vérifier & connecter");

    const card = h("div", { class: "card card-3d", "data-tilt": "1" },
      h("div", { class: "section-head" },
        h("h3", {}, "◈ Steam"),
        h("span", { class: "badge " + (p.level === "real" ? "on" : "") }, p.badge)),
      p.connected ? steamConnected(p) : h("div", {}, form, h("p", { class: "hint", style: "margin:8px 0" }, "La clé et le SteamID sont vérifiés en direct auprès de l'API officielle ; si la combinaison est invalide, la connexion est refusée."), connectBtn));
    return card;
  }
  function steamConnected(p) {
    const prof = p.data.profile || {};
    const lib = p.data.library;
    const rows = h("div", { class: "steam-meta" },
      h("div", {}, h("b", {}, prof.personaName || "—"), " ", h("span", { class: "hint" }, prof.communityVisibility === 3 ? "(profil public)" : "(visibilité limitée)")),
      h("div", { class: "hint" }, "SteamID " + (p.data.steamId64 || "—")),
      prof.lastLogOff ? h("div", { class: "hint" }, "Dernière activité Steam : " + new Date(prof.lastLogOff * 1000).toLocaleDateString("fr-FR")) : null);
    const libBox = h("div", { class: "field" });
    if (lib && lib.count) {
      libBox.append(
        h("div", { class: "section-head" }, h("b", {}, "Bibliothèque réelle (" + lib.count + " jeux, " + Math.floor(lib.totalPlaytimeMin / 60) + " h de jeu)")),
        h("div", { class: "steam-grid" }, ...(lib.top || []).map((g) => h("div", { class: "steam-game" },
          g.appid ? h("img", { src: "/api/integrations/steam/img/" + g.appid, alt: g.name, loading: "lazy" }) : h("div", { class: "glogo" }, g.name[0]),
          h("div", {}, h("b", {}, g.name), h("span", { class: "hint" }, Math.floor(g.playtimeForever / 60) + " h"))))),
        h("p", { class: "hint" }, "Dernière synchronisation : " + new Date(lib.fetchedAt).toLocaleString("fr-FR")));
    } else libBox.append(h("p", { class: "muted" }, "Bibliothèque non encore chargée."));
    const refreshBtn = h("button", { class: "btn sm", onclick: async () => {
      refreshBtn.disabled = true; refreshBtn.innerHTML = '<span class="spin"></span>';
      try { const r = await api("/integrations/steam/refresh", { method: "POST" }); toast("Bibliothèque actualisée", r.count + " jeux (API Steam réelle)."); viewIntegrations(); }
      catch (e) { toast("Actualisation", e.message, "err"); }
      refreshBtn.disabled = false; refreshBtn.textContent = "↻ Relancer la lecture Steam";
    } }, "↻ Relancer la lecture Steam");
    return h("div", {},
      connectedBanner(p),
      rows, libBox,
      h("div", { style: "display:flex;gap:8px;margin-top:10px" }, refreshBtn));
  }

  // ---------- EPIC (OAuth2 réel) ----------
  function epicCard(p) {
    const card = h("div", { class: "card card-3d", "data-tilt": "1" },
      h("div", { class: "section-head" }, h("h3", {}, "◈ Epic Games"), h("span", { class: "badge ok" }, p.badge)));
    if (p.connected) {
      card.append(epicConnected(p));
    } else {
      const cid = h("input", { class: "input mono", placeholder: "f71d1d2e…" });
      const csec = h("input", { class: "input mono", placeholder: "secret client" });
      const codeIn = h("input", { class: "input mono", placeholder: "code d'autorisation" });
      if (F.epicOAuth) {
        const oneClick = h("button", { class: "btn primary full", onclick: async () => {
          oneClick.disabled = true; oneClick.innerHTML = '<span class="spin"></span> Redirection vers Epic Games…';
          try { const r = await api("/integrations/epic/authorize"); location.href = r.url; }
          catch (e) { toast("Connexion Epic", e.message, "err"); oneClick.disabled = false; oneClick.textContent = "Se connecter avec Epic Games"; }
        } }, "Se connecter avec Epic Games");
        card.append(h("p", { class: "muted" }, "Connexion officielle Epic Games (OAuth2) : vous vous identifiez chez Epic, GAX ne voit jamais votre mot de passe."), oneClick);
        return card;
      }
      const form = h("div", {},
        h("p", { class: "hint" }, "Connexion avec votre propre application Epic : créez-la sur ", h("a", { href: "https://dev.epicgames.com/", target: "_blank", rel: "noopener", class: "accent" }, "dev.epicgames.com"), ", puis déclenchez le flux OAuth2 (scope ", h("code", {}, "account:basic entitlements:basic"), ")."),
        h("div", { class: "row" },
          h("div", {}, h("div", { class: "field" }, h("label", {}, "Client ID"), cid)),
          h("div", {}, h("div", { class: "field" }, h("label", {}, "Client Secret"), csec))),
        h("div", { class: "field" }, h("label", {}, "Code d'autorisation reçu"), codeIn));
      const epicBtn = h("button", { class: "btn primary full", onclick: async () => {
        epicBtn.disabled = true; epicBtn.innerHTML = '<span class="spin"></span> Échange OAuth2…';
        try {
          const r = await api("/integrations/epic/connect", { method: "POST", body: { clientId: cid.value.trim(), clientSecret: csec.value.trim(), code: codeIn.value.trim() } });
          toast("Epic Games connecté", "Token OAuth2 obtenu (" + (r.entitlements?.length || 0) + " entitlements).", "ok");
          viewIntegrations();
        } catch (e) {
          toast("Connexion Epic", e.message, "err");
          epicBtn.disabled = false; epicBtn.textContent = "Échanger le code (OAuth2 réel)";
        }
      } }, "Échanger le code (OAuth2 réel)");
      card.append(form, epicBtn);
    }
    return card;
  }
  function epicConnected(p) {
    const ents = p.data.entitlements || [];
    const box = h("div", { class: "field" },
      h("b", {}, p.data.entitlementCount + " entitlements réels"),
      ents.length ? h("div", { class: "steam-grid" }, ...ents.map((e) => h("div", { class: "steam-game" }, h("b", {}, e.title || e.appId), h("span", { class: "hint" }, e.type || "")))) : h("p", { class: "muted" }, "Entitlements non listés (scope non requis)."));
    return h("div", {}, connectedBanner(p), box);
  }

  // ---------- ROCKSTAR (manuel) ----------
  function rockstarCard(p) {
    const un = h("input", { class: "input", placeholder: "Pseudonyme Social Club" });
    const nt = h("input", { class: "input", placeholder: "Note (optionnel) : ex. GTA Online depuis 2021" });
    const card = h("div", { class: "card card-3d", "data-tilt": "1" },
      h("div", { class: "section-head" }, h("h3", {}, "◈ Rockstar Games"), h("span", { class: "badge" }, p.badge)),
      p.connected
        ? h("div", {}, connectedBanner(p), h("p", { class: "muted" }, "Pseudonyme : ", h("b", {}, p.data.label)), h("p", { class: "hint" }, p.data.notice))
        : h("div", {},
          h("p", { class: "hint" }, p.notice || "Aucune API publique Rockstar : la liaison est déclarative."),
          h("div", { class: "field" }, h("label", {}, "Pseudonyme Social Club"), un),
          h("div", { class: "field" }, h("label", {}, "Note"), nt),
          h("button", { class: "btn full", onclick: async () => {
            try {
              await api("/integrations/rockstar/link", { method: "POST", body: { username: un.value.trim(), notes: nt.value.trim() } });
              toast("Rockstar lié (manuel)", "Pseudonyme enregistré — aucune donnée réelle lue."); viewIntegrations();
            } catch (e) { toast("Liaison", e.message, "err"); }
          } }, "Lier manuellement")));
    return card;
  }

  // ---------- WIZARD101 (manuel) ----------
  function wizardCard(p) {
    const un = h("input", { class: "input", placeholder: "Pseudo du royaume (ex. Aelric_of_Emerald)" });
    const card = h("div", { class: "card card-3d", "data-tilt": "1" },
      h("div", { class: "section-head" }, h("h3", {}, "◈ Wizard101"), h("span", { class: "badge" }, p.badge)),
      p.connected
        ? h("div", {}, connectedBanner(p), h("p", { class: "muted" }, "Pseudo : ", h("b", {}, p.data.label)), h("p", { class: "hint" }, p.data.notice))
        : h("div", {},
          h("p", { class: "hint" }, "Aucune API publique Wizard101 : liaison déclarative uniquement (aucune donnée lue ni envoyée)."),
          h("div", { class: "field" }, h("label", {}, "Pseudo du royaume"), un),
          h("button", { class: "btn full", onclick: async () => {
            try {
              await api("/integrations/wizard/link", { method: "POST", body: { username: un.value.trim() } });
              toast("Wizard101 lié (manuel)", "Pseudo enregistré — aucune donnée réelle lue."); viewIntegrations();
            } catch (e) { toast("Liaison", e.message, "err"); }
          } }, "Lier manuellement")));
    return card;
  }
}
