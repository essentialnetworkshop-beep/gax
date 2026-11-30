/* GAX — Frontend SPA. Vanilla JS, aucune dépendance.
   Le seed du wallet est généré CÔTÉ CLIENT ; le serveur ne reçoit que les adresses publiques. */

// ============================================================
// Utilitaires
// ============================================================
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== null && v !== undefined) el.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtUsd = (n) => (n ?? 0).toLocaleString("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const fmtNum = (n) => (n ?? 0).toLocaleString("fr-FR");
const short = (s, n = 6) => (s && s.length > n * 2 + 3 ? s.slice(0, n) + "…" + s.slice(-n) : s);
const nowISO = () => new Date().toISOString();

// Toasts
function toast(title, body, kind = "ok") {
  const el = h("div", { class: "toast " + (kind === "err" ? "err" : kind === "warn" ? "warn" : "") },
    h("b", {}, title), h("span", {}, body || ""));
  $("#toasts").append(el);
  setTimeout(() => { el.style.opacity = "0"; setTimeout(() => el.remove(), 300); }, 4200);
}

// API client
async function api(path, opts = {}) {
  const res = await fetch("/api" + path, {
    method: opts.method || "GET",
    headers: opts.body ? { "Content-Type": "application/json" } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const err = new Error(data.message || data.error || "Erreur API");
    err.status = res.status;
    err.code = data.error;
    err.data = data;
    throw err;
  }
  return data;
}

// État global
const state = {
  user: null,
  session: null,
  twoFactor: null, // { userId }
  route: "landing",
  params: {},
  liveIntervals: [], // intervalles de temps réel (prix, accrual DeFi, minage) — nettoyés à chaque navigation
};
function clearLive() {
  state.liveIntervals.forEach((i) => clearInterval(i));
  state.liveIntervals = [];
}
function addLive(ms, fn) {
  const id = setInterval(fn, ms);
  state.liveIntervals.push(id);
  return id;
}

// ============================================================
// Hashing / wallet côté client (non-custodial)
// ============================================================
const WORDS = ["alpha","bravo","cipher","delta","ember","falcon","ghost","harbor","ion","jet","krypton","lambda","mango","noble","oasis","prism","quartz","raven","spark","titan","unity","vector","willow","xenon","yucca","zephyr","amber","basil","cobalt","drift","echo","fable","globe","helix","ink","jade","kilo","lumen","mint","nexus","onyx","pixel","quark","rune","sable","tide","uranus","volt","wave","orbit","ember","flux","glow","haze"];

function clientRandomHex(bytes) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function clientSeedPhrase() {
  const hex = clientRandomHex(24);
  return hex.match(/../g).map((p) => WORDS[parseInt(p, 16) % WORDS.length]).join(" ");
}
// Hachage FNV-1a -> pseudo-adresse EVM (non déterministe cryptographique EVM réelle)
function clientAddressFromSeed(seed) {
  let hsh = 0x811c9dc5;
  const msg = seed + ":gax";
  for (let i = 0; i < msg.length; i++) { hsh ^= msg.charCodeAt(i); hsh = Math.imul(hsh, 0x01000193) >>> 0; }
  let out = "";
  let x = hsh;
  for (let i = 0; i < 32; i++) { x = (Math.imul(x ^ (x >>> 15), 2246822507) >>> 0); out += x.toString(16).padStart(8, "0"); }
  return "0x" + out.slice(0, 40);
}

// Petits graphiques SVG
function sparkline(values, color = "#2ee6a6") {
  const w = 260, hh = 56, pad = 4;
  if (!values.length) return "";
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const pts = values.map((v, i) => [pad + (i * (w - pad * 2)) / (values.length - 1 || 1), hh - pad - ((v - min) / range) * (hh - pad * 2)]);
  const path = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const area = path + ` L ${w - pad} ${hh - pad} L ${pad} ${hh - pad} Z`;
  return `<svg class="chart" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none">
    <defs><linearGradient id="g_${color.replace("#", "")}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${area}" fill="url(#g_${color.replace("#", "")})"/>
    <path d="${path}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/></svg>`;
}

function donut(data, size = 150) {
  const total = data.reduce((s, d) => s + (d.value || 0), 0) || 1;
  const colors = ["#2ee6a6", "#37d3ff", "#ffb03a", "#a78bfa", "#ff5d6c", "#5eead4"];
  let angle = -90;
  const r = size / 2 - 10;
  const cx = size / 2, cy = size / 2;
  let arcs = "";
  data.forEach((d, i) => {
    const frac = (d.value || 0) / total;
    const a2 = angle + frac * 360;
    if (frac > 0) {
      const large = frac > 0.5 ? 1 : 0;
      const x1 = cx + r * Math.cos((angle * Math.PI) / 180), y1 = cy + r * Math.sin((angle * Math.PI) / 180);
      const x2 = cx + r * Math.cos(((a2 - 0.001) * Math.PI) / 180), y2 = cy + r * Math.sin(((a2 - 0.001) * Math.PI) / 180);
      arcs += `<path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${colors[i % colors.length]}" opacity=".85"/>`;
      angle = a2;
    }
  });
  return `<svg class="donut" viewBox="0 0 ${size} ${size}">${arcs}<circle cx="${cx}" cy="${cy}" r="${r * 0.55}" fill="#0f1319"/></svg>`;
}

// (Landing, coquille d'authentification, pages légales et 404 : voir views/site.js)

function viewLogin() {
  const root = $("#root");
  let twoFactorBox = h("div", { class: "hidden" });
  const codeInput = h("input", { class: "input", placeholder: "Code TOTP (6 chiffres)", "aria-label": "code 2FA" });
  const btn2fa = h("button", { class: "btn primary full", onclick: do2fa }, "Vérifier");
  twoFactorBox.append(
    h("p", { class: "muted" }, "Votre compte utilise l'authentification à deux facteurs."),
    h("div", { class: "field" }, h("label", {}, "Code 2FA"), codeInput),
    h("div", {}, btn2fa));

  async function do2fa() {
    if (!state.twoFactor) return;
    btn2fa.disabled = true; btn2fa.innerHTML = `<span class="spin"></span>`;
    try {
      const data = await api("/auth/2fa/verify", { method: "POST", body: { userId: state.twoFactor.userId, code: codeInput.value.trim() } });
      enterApp(data);
    } catch (e) { toast("2FA", e.message, "err"); btn2fa.disabled = false; btn2fa.textContent = "Vérifier"; }
  }

  root.replaceChildren(authShell(
    h("form", { onsubmit: async (e) => {
      e.preventDefault();
      const btn = $("#login-btn"); btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`;
      try {
        const data = await api("/auth/login", { method: "POST", body: { identifier: $("#login-id").value, password: $("#login-pw").value } });
        if (data.twoFactorRequired) {
          state.twoFactor = data;
          $("#login-form").replaceWith(twoFactorBox);
        } else enterApp(data);
      } catch (err) { toast("Connexion", err.message, "err"); btn.disabled = false; btn.textContent = "Se connecter"; }
    } },
      h("div", { class: "field" }, h("label", {}, "Email ou pseudonyme"), h("input", { id: "login-id", class: "input", type: "text", required: "", placeholder: "vous@exemple.com" })),
      h("div", { class: "field" }, h("label", {}, "Mot de passe"), h("input", { id: "login-pw", class: "input", type: "password", required: "", placeholder: "••••••••" })),
      h("div", { style: "display:flex;justify-content:space-between;margin:4px 0 14px;font-size:.82rem" },
        h("a", { href: "#forgot" }, "Mot de passe oublié ?"), h("a", { href: "#signup" }, "Créer un compte")),
      h("button", { id: "login-btn", class: "btn primary full", type: "submit" }, "Se connecter")),
    "Connexion", "Accédez à votre univers gaming unifié."));
}

function viewSignup() {
  const root = $("#root");
  const form = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const btn = $("#signup-btn"); btn.disabled = true; btn.innerHTML = `<span class="spin"></span>`;
      try {
        const data = await api("/auth/signup", { method: "POST", body: {
          email: $("#su-email").value, username: $("#su-username").value, password: $("#su-pw").value, country: $("#su-country").value,
        } });
        await enterApp(data);
        const celebrate = () => GAX.celebrate({ icon: "🎮", title: "Bienvenue sur GAX !", text: "Votre aventure commence. Réclamez votre coffre de bienvenue dans Récompenses, puis activez la 2FA pour protéger votre compte.", cta: "C'est parti !", level: "big" });
        if (GAX.welcomeVideo) GAX.welcomeVideo({ username: data.user && data.user.username, onClose: celebrate }); else celebrate();
      } catch (err) { toast("Inscription", err.message, "err"); btn.disabled = false; btn.textContent = "Créer mon compte"; }
    }
  });
  form.append(
    h("div", { class: "field" }, h("label", {}, "Pseudonyme"), h("input", { id: "su-username", class: "input", required: "", minlength: "2", placeholder: "NeonPhantom" })),
    h("div", { class: "field" }, h("label", {}, "Email"), h("input", { id: "su-email", class: "input", type: "email", required: "", placeholder: "vous@exemple.com" })),
    h("div", { class: "field" }, h("label", {}, "Pays (optionnel)"), h("input", { id: "su-country", class: "input", placeholder: "France" })),
    h("div", { class: "field" }, h("label", {}, "Mot de passe (min 8)"), h("input", { id: "su-pw", class: "input", type: "password", required: "", minlength: "8", placeholder: "••••••••" })),
    h("button", { id: "signup-btn", class: "btn primary full", type: "submit" }, "Créer mon compte"),
    h("p", { class: "hint", style: "margin-top:10px" }, "En créant un compte, vous acceptez les conditions d'utilisation."));
  root.replaceChildren(authShell(form, "Créer un compte", "Rejoignez GAX et unifiez vos actifs gaming."));
}

function viewForgot() {
  const root = $("#root");
  const reqBtn = h("button", { class: "btn primary full", onclick: async () => {
    reqBtn.disabled = true; reqBtn.innerHTML = `<span class="spin"></span>`;
    try {
      const data = await api("/auth/reset", { method: "POST", body: { email: $("#f-email").value } });
      $("#f-step").classList.add("hidden");
      if (data.emailDelivery && data.taskId) {
        window._resetTaskId = data.taskId;
        $("#f-apply").classList.remove("hidden");
        $("#f-apply").prepend(h("p", { class: "hint" }, "📨 " + (data.note || "Un code vient de vous être envoyé par e-mail.")));
      } else if (data.code) {
        $("#f-apply").classList.remove("hidden");
        window._resetTaskId = data.taskId;
        $("#f-codebox").classList.remove("hidden");
        $("#f-code-display").textContent = data.code;
      } else {
        $("#f-codebox").classList.add("hidden");
        $("#f-step").replaceWith(h("div", { class: "empty", style: "padding:10px 0" }, h("span", { class: "ei" }, "📨"), h("p", {}, data.note || "Demande enregistrée."), h("a", { href: "#/contact", class: "btn sm primary" }, "Contacter le support")));
        return;
      }
      toast("Réinitialisation", "Demande traitée. Saisissez votre code de réinitialisation.");
    } catch (e) { toast("Erreur", e.message, "err"); reqBtn.disabled = false; reqBtn.textContent = "Envoyer le code"; }
  } }, "Envoyer le code");

  root.replaceChildren(authShell(
    h("div", {},
      h("div", { id: "f-step" },
        h("div", { class: "field" }, h("label", {}, "Email du compte"), h("input", { id: "f-email", class: "input", type: "email", required: "", placeholder: "vous@exemple.com" })),
        reqBtn),
      h("div", { id: "f-codebox", class: "hidden" },
        h("div", { class: "field" }, h("label", {}, "Votre code de réinitialisation"),
          h("div", { id: "f-code-display", class: "mono", style: "padding:10px;background:var(--panel-2);border-radius:8px;text-align:center" }),
        h("p", { class: "hint" }, "Environnement de développement : le code est affiché ici car aucun e-mail n'est envoyé."))),
      h("div", { id: "f-apply", class: "hidden" },
        h("div", { class: "field" }, h("label", {}, "Code de réinitialisation"), h("input", { id: "f-code", class: "input", type: "text", inputmode: "numeric", placeholder: "6 chiffres" })),
        h("div", { class: "field" }, h("label", {}, "Nouveau mot de passe"), h("input", { id: "f-npw", class: "input", type: "password", required: "", minlength: "8", placeholder: "••••••••" })),
        h("button", { class: "btn primary full", onclick: async () => {
          try {
            const taskId = window._resetTaskId || "";
            await api("/auth/reset/apply", { method: "POST", body: { taskId, code: $("#f-code").value, newPassword: $("#f-npw").value } });
            toast("Réinitialisé", "Mot de passe modifié. Connectez-vous.", "ok");
            location.hash = "#login";
          } catch (e) { toast("Erreur", e.message, "err"); }
        } }, "Réinitialiser le mot de passe"),
        h("a", { href: "#login", class: "hint", style: "display:block;margin-top:8px" }, "← Retour à la connexion")),
      h("a", { href: "#login", class: "hint" }, "← Retour à la connexion")),
    "Mot de passe oublié", "Recevez un code pour choisir un nouveau mot de passe."));
}

// (le code de reset est affiché dans #f-code-display, stocké dans window._resetTaskId)

// ============================================================
// App — entrée après connexion
// ============================================================
async function enterApp(data) {
  if (data.user) state.user = data.user;
  await ensureWallet(data.user);
  const next = state.afterLogin; state.afterLogin = null;
  if (next && location.hash !== next) { location.hash = next; return; }
  router();
}
async function ensureWallet(user) {
  try {
    const d = await api("/wallet");
    if (d.wallets.length) return;
    const seed = clientSeedPhrase();
    const addr = clientAddressFromSeed(seed);
    await api("/wallet/create", { method: "POST", body: { address: addr, label: "Wallet GAX", network: "ethereum" } });
    window._gaxSeed = seed;
  } catch {}
}

const PROTECTED_ROUTES = ["dashboard", "wallet", "games", "market", "profile", "security", "trade", "defi", "rewards", "crypto", "integrations", "proofs", "airdrop", "elite", "vault", "season", "player"];
const PUBLIC_ROUTES = ["landing", "login", "signup", "forgot", "legal", "cgu", "terms", "privacy", "contact"];
function router() {
  clearLive();
  document.body.classList.remove("nav-open");
  if (GAX.clearFx) GAX.clearFx();
  const route = (location.hash || "#/").replace(/^#/, "") || "/";
  const pathname = route.split("?")[0];
  const p = pathname.split("/").filter(Boolean);
  const top = p[0] || "";
  let r = top;
  if (!r) r = state.user ? "dashboard" : "landing"; // racine : landing (visiteur) ou dashboard (connecté)
  if (location.pathname !== "/" && location.pathname !== "/index.html") r = "404"; // chemin serveur inconnu
  if (state.user && ["login", "signup", "forgot"].includes(r)) { location.hash = "#/dashboard"; return; }
  if (!state.user && PROTECTED_ROUTES.includes(r)) { state.afterLogin = "#/" + pathname.replace(/^\//, ""); location.hash = "#login"; return; }
  if (!PROTECTED_ROUTES.includes(r) && !PUBLIC_ROUTES.includes(r)) r = "404";
  const changed = state.route !== r;
  state.route = r;
  state.params = p;
  render();
  if (changed) window.scrollTo(0, 0);
}

const PAGE_TITLES = {
  landing: "GAX — Gaming Asset Exchange | L'économie du jeu vidéo réunie",
  login: "Connexion", signup: "Créer un compte", forgot: "Mot de passe oublié",
  legal: "Mentions légales", cgu: "Conditions d'utilisation", terms: "Conditions d'utilisation", privacy: "Confidentialité", contact: "Contact", "404": "Page introuvable",
};
function render() {
  clearLive();
  const t = PAGE_TITLES[state.route] || pageTitle();
  document.title = state.route === "landing" ? t : t + " · GAX";
  try {
    switch (state.route) {
    case "login": viewLogin(); break;
    case "signup": viewSignup(); break;
    case "forgot": viewForgot(); break;
    case "dashboard": viewDashboard(); break;
    case "wallet": viewWallet(); break;
    case "games": viewGames(); break;
    case "market": viewMarket(); break;
    case "trade": viewTrade(); break;
    case "crypto": viewCrypto(); break;
    case "integrations": viewIntegrations(); break;
    case "airdrop": viewAirdrop(); break;
    case "proofs": viewProofs(); break;
    case "defi": viewDefi(); break;
    case "rewards": viewRewards(); break;
    case "profile": viewProfile(); break;
    case "security": viewSecurity(); break;
    case "elite": viewElite(); break;
    case "vault": viewVault(); break;
    case "season": viewSeason(); break;
    case "player": viewPlayer(); break;
    case "legal": viewLegal(); break;
    case "cgu": case "terms": viewCgu(); break;
    case "privacy": viewPrivacy(); break;
    case "contact": viewContact(); break;
    case "landing": viewLanding(); break;
    default: viewNotFound();
    }
    if (!PROTECTED_ROUTES.includes(state.route)) GAX.pageTransition($("#root"));
  } catch (err) {
    // Filet de sécurité : jamais d'écran noir.
    console.error("[GAX] erreur de rendu de la vue :", err);
    $("#root").replaceChildren(h("div", { class: "card", style: "max-width:720px;margin:40px auto;padding:24px" },
      h("h2", { class: "danger" }, "Oups, cet écran n'a pas pu s'afficher"),
      h("p", { class: "muted" }, "Une erreur inattendue est survenue. Rechargez la page ; si le problème persiste, contactez-nous."),
      h("div", { style: "display:flex;gap:10px;margin-top:14px" },
        h("button", { class: "btn primary", onclick: () => { location.reload(); } }, "Recharger la page"),
        h("a", { class: "btn", href: "#/contact" }, "Nous contacter"))));
  }
}

// ============================================================
// Layout de l'appli (dashboard/wallet/...)
// ============================================================
function appShell(content) {
  const groups = [
    ["Mon espace", [["dashboard", "◧", "Tableau de bord"], ["player", "🪪", "Profil joueur"], ["wallet", "▤", "Wallet"]]],
    ["Exclusif", [["elite", "👑", "GAX Elite", true], ["vault", "🎁", "Coffre rare", true], ["season", "🏆", "Saison & classement", true]]],
    ["Marché", [["crypto", "₿", "Marché mondial"], ["trade", "↗", "Trading"], ["defi", "∞", "Services DeFi"], ["market", "⌬", "Marketplace"]]],
    ["Jeux & récompenses", [["rewards", "★", "Récompenses"], ["airdrop", "🪂", "Airdrop"], ["games", "◈", "Game Hub"], ["integrations", "⊕", "Plateformes"], ["proofs", "🛡", "Preuves & Conversion"]]],
    ["Compte", [["profile", "⚙", "Paramètres"], ["security", "🔐", "Sécurité"]]],
  ];
  const side = h("aside", { class: "side", id: "app-side", "aria-label": "Navigation" },
    h("a", { href: "#/dashboard", class: "brand" }, brandLogo(38),
      h("div", {}, h("b", {}, "GAX"), h("span", {}, "GAMING ASSET EXCHANGE"))),
    h("nav", { class: "nav", style: "flex:1;display:flex;flex-direction:column;gap:2px" },
      ...groups.flatMap(([g, items]) => [h("div", { class: "nav-group" }, g),
        ...items.map(([r, ico, label, isNew]) => h("a", { href: "#/" + r, class: state.route === r ? "active" : "", "aria-current": state.route === r ? "page" : null },
          h("span", { class: "ico" }, ico), label, isNew ? h("span", { class: "tag-new" }, "EXCLU") : null))])),
    h("div", { style: "padding:10px" },
      h("button", { class: "btn ghost sm full", onclick: doLogout }, "Se déconnecter"),
      h("span", { class: "hint", style: "display:block;margin-top:8px;text-align:center" }, "GAX v1.0 · ", h("a", { href: "#/legal" }, "Légal"), " · ", h("a", { href: "#/contact" }, "Contact"))));

  const ticker = h("div", { class: "ticker" }, h("span", { class: "live-label" }, h("span", { class: "live-dot" }), "MARCHÉ LIVE"));
  const avatar = h("a", { href: "#/player", class: "avatar" + (state.elite ? " elite" : ""), title: (state.user?.username || "") + " — profil joueur", "aria-label": "Profil joueur" }, (state.user?.username || "?")[0].toUpperCase());
  const topbar = h("div", { class: "topbar" },
    h("button", { class: "btn sm menu-btn", "aria-label": "Ouvrir le menu", "aria-controls": "app-side", onclick: () => document.body.classList.toggle("nav-open") }, "☰"),
    h("div", {}, h("div", { class: "title" }, pageTitle()), h("div", { class: "crumbs" }, "GAX / " + pageTitle())),
    h("div", { class: "spacer" }),
    ticker,
    h("span", { class: "pill-virtual hide-m", title: "GAX Arena : le GAX, les gemmes et les objets sont une monnaie de jeu interne, sans valeur monétaire. Les cours crypto affichés sont réels." }, "⚡ GAX Arena"),
    h("button", { class: "btn sm hide-m", onclick: refreshAll, "aria-label": "Actualiser" }, "↻"),
    avatar);
  const bottom = h("nav", { class: "bottom-nav", "aria-label": "Navigation rapide" },
    ...[["dashboard", "◧", "Accueil"], ["vault", "🎁", "Coffre"], ["season", "🏆", "Saison"], ["crypto", "₿", "Marché"], ["player", "🪪", "Profil"]].map(([r, i, l]) =>
      h("a", { href: "#/" + r, class: state.route === r ? "active" : "" }, h("span", { class: "i" }, i), l)));
  const backdrop = h("div", { class: "side-backdrop", onclick: () => document.body.classList.remove("nav-open") });
  content.classList.add("page-enter");

  $("#root").replaceChildren(h("div", { class: "app" }, side, backdrop, h("main", { class: "main", id: "main-content" }, topbar, content), bottom));

  startGlobalTicker(ticker);
  if (state.elite === undefined) api("/exclusive/elite").then((e) => { state.elite = e.active; avatar.classList.toggle("elite", !!e.active); }).catch(() => {});
}
function startGlobalTicker(tickerEl) {
  let prev = {};
  let globalStrip = null;
  async function pull() {
    try {
      const [d, g, st] = await Promise.all([api("/trade/prices"), api("/trade/global"), api("/trade/status")]);
      const quotes = d.quotes || [];
      const top = quotes.filter((q) => q.source !== "sim").slice(0, 5);
      const sim = quotes.find((q) => q.source === "sim");
      // Capitalisation globale (réelle)
      if (!globalStrip) {
        globalStrip = h("div", { class: "ticker-global" },
          h("div", {}, h("div", { class: "gc-lbl" }, "Mcap monde"), h("div", { class: "gv", id: "tg-mcap" }, "…")),
          h("div", {}, h("div", { class: "gc-lbl" }, "Source"), h("div", { class: "gv" }, st.source === "sim" ? "HORS LIGNE" : st.source.toUpperCase())));
      }
      const mc = globalStrip.querySelector("#tg-mcap");
      if (g && !g.null && g.totalMarketCap != null) mc.textContent = GAX.fmtMcap(g.totalMarketCap);
      tickerEl.append(globalStrip);
      tickerEl.replaceChildren(
        h("span", { class: "live-label" }, h("span", { class: "live-dot " + (st.source === "sim" ? "warn" : "") }), st.source === "sim" ? "HORS LIGNE" : "LIVE"),
        globalStrip,
        ...top.map((q) => {
          const dir = q.changePct >= 0 ? "up" : "down";
          const changed = prev[q.symbol] != null && prev[q.symbol] !== q.price;
          const symEl = q.icon ? h("span", { class: "sym" }, h("img", { class: "tick-ico", src: q.icon, alt: q.symbol }), " " + q.symbol) : h("span", { class: "sym" }, q.symbol);
          const el = h("div", { class: "tick-item" + (changed ? " pulse" : "") },
            symEl,
            h("span", { class: "px" }, fmtUsd(q.price)),
            h("span", { class: "chg " + dir }, (q.changePct >= 0 ? "▲" : "▼") + " " + Math.abs(q.changePct).toFixed(2) + "%"));
          prev[q.symbol] = q.price;
          return el;
        }),
        sim ? h("div", { class: "tick-item" }, h("span", { class: "sym" }, "G " + sim.symbol), h("span", { class: "px" }, fmtUsd(sim.price)), h("span", { class: "hint" }, "Arena")) : null);
    } catch { if (globalStrip && !tickerEl.contains(globalStrip)) tickerEl.append(globalStrip); }
  }
  pull();
  addLive(60000, pull);
}
function pageTitle() {
  return {
    dashboard: "Tableau de bord", wallet: "GAX Wallet", trade: "Trading", crypto: "Marché mondial", integrations: "Plateformes de connexion", proofs: "Preuves & Conversion", airdrop: "Airdrop", defi: "Services DeFi",
    rewards: "Récompenses", games: "Game Hub", market: "Marketplace", profile: "Paramètres", security: "Sécurité",
    elite: "GAX Elite", vault: "Coffre d'objets rares", season: "Saison & classement", player: "Profil joueur",
  }[state.route] || "GAX";
}
async function doLogout() {
  try { await api("/auth/logout", { method: "POST" }); } catch {}
  state.user = null; state.elite = undefined; window._gaxSeed = null;
  location.hash = "#/";
}
let _refreshing = false;
async function refreshAll() {
  if (_refreshing) return; _refreshing = true;
  await router(); _refreshing = false;
}

// ============================================================
// Dashboard
// ============================================================
async function viewDashboard() {
  const wrap = h("div", {});
  appShell(wrap);
  const skel = h("div", { class: "grid cols-4" }, ...[1, 2, 3, 4].map(() => h("div", { class: "panel", style: "padding:18px" }, h("div", { class: "skeleton", style: "height:56px;margin-top:6px" }))));
  wrap.append(skel);
  let d;
  try { d = await api("/dashboard/summary"); } catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  skel.remove();

  const p = d.portfolio;
  const r = d.rewards || { level: 1, gems: 0, xp: 0 };
  const mk = d.market || { global: null, topMovers: [] };
  // Héro de bienvenue : niveau animé + gamers qui célèbrent + accès aux services exclusifs
  const lvlPct = Math.round((((r.xp || 0) % 500) / 500) * 100);
  const ring = h("div", { class: "lvl-ring", html: `<svg viewBox="0 0 84 84" width="84" height="84" aria-hidden="true"><defs><linearGradient id="lvlg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ff"/><stop offset=".5" stop-color="#8b5cf6"/><stop offset="1" stop-color="#ff4fd8"/></linearGradient></defs><circle cx="42" cy="42" r="36" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="8"/><circle class="lvl-arc" cx="42" cy="42" r="36" fill="none" stroke="url(#lvlg)" stroke-width="8" stroke-linecap="round" stroke-dasharray="226.2" stroke-dashoffset="226.2" transform="rotate(-90 42 42)" style="transition:stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)"/><text x="42" y="40" text-anchor="middle" fill="#fff" font-family="Space Grotesk" font-weight="700" font-size="22">${r.level}</text><text x="42" y="56" text-anchor="middle" fill="#a5abd0" font-size="9" letter-spacing="1.5">NIVEAU</text></svg>` });
  const hour = new Date().getHours();
  wrap.append(h("section", { class: "dash-hero card glow-border" },
    ring,
    h("div", {},
      h("h2", {}, (hour < 6 ? "Bonne nuit" : hour < 18 ? "Bonjour" : "Bonsoir") + ", ", h("span", { class: "grad-text" }, d.user.username), " 👋"),
      h("p", {}, "Niveau " + r.level + " · " + fmtNum(r.gems) + " 💎 · " + lvlPct + " % vers le niveau " + (r.level + 1) + ". Votre coffre quotidien vous attend !")),
    h("div", { class: "dh-cta", style: "display:flex;align-items:center;gap:12px;flex-wrap:wrap" },
      h("div", { class: "hide-m", html: GAX.gamerSvg(0, 46, 0) + GAX.gamerSvg(2, 42, 0.3) , style: "display:flex;gap:2px" }),
      h("a", { href: "#/vault", class: "btn primary" }, "🎁 Ouvrir mon coffre"))));
  requestAnimationFrame(() => setTimeout(() => { const arc = $(".lvl-arc", ring); if (arc) arc.style.strokeDashoffset = String(226.2 * (1 - lvlPct / 100)); }, 60));
  wrap.append(h("div", { class: "quick-excl" },
    ...[["#/elite", "👑", "GAX Elite", "Avantages premium"], ["#/vault", "🎁", "Coffre rare", "Objets à collectionner"], ["#/season", "🏆", "Saison", "Quêtes & classement"], ["#/player", "🪪", "Profil joueur", "Badges & estimation"]]
      .map(([href, i, t, sub]) => h("a", { href, class: "qx card" }, h("span", { class: "i" }, i), h("div", {}, h("b", {}, t), h("span", {}, sub))))));

  const kpis = h("div", { class: "grid cols-4" },
    kpi("Valeur Arena (est.)", fmtUsd(p.totalUsd), "Wallet + objets · GAX Arena", "ok"),
    kpi("Wallet (USD)", fmtUsd(p.wallet.usd), Object.keys(p.wallet.bySymbol).length + " actifs", "info"),
    kpi("Niveau & gemmes", "Nv " + r.level, r.gems + " 💎 · " + r.xp + " XP", "gold"),
    kpi("Transactions en attente", String(p.pending.length || 0), p.pending.length ? "en cours de finalisation" : "aucune", p.pending.length ? "warn" : "ok"));
  wrap.append(kpis);

  // Bandeau marketing : communauté + invitation (visuel ultra-réaliste)
  wrap.append(h("div", { class: "mk-banner", style: "margin-top:16px" },
    h("img", { src: "/marketing/team-dashboard.jpg", alt: "Communauté GAX devant un écran", loading: "lazy" }),
    h("div", { class: "mk-copy" },
      h("h3", {}, "Fais partie d'une communauté qui gagne"),
      h("p", {}, "Partage ta progression, grimpe au classement et cumule des points Genesis en publiant chaque jour. Ta régularité est ta récompense."),
      h("div", { class: "cta" },
        h("a", { href: "#/airdrop", class: "btn primary sm" }, "🪂 Booster mes gains"),
        h("a", { href: "#/rewards", class: "btn ghost sm" }, "Voir mes récompenses")))));
  if (mk.global && !mk.global.null) {
    const g = mk.global;
    const mh = h("div", { class: "panel card-3d persp", "data-tilt": "1", style: "margin-top:16px" },
      h("div", { class: "mh fx" },
        h("div", { class: "coin3d coin3d-sm ring3d" }, h("div", { class: "face front" }, "₿"), h("div", { class: "face back" }, "Ξ")),
        h("div", {},
          h("div", { style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px" },
            h("h3", { style: "margin:0;font-size:1rem" }, "Pulse du marché"),
            h("span", { class: "badge src-live" }, h("span", { class: "live-dot" }), " TEMPS RÉEL"),
            h("span", { class: "hint" }, g.asOf ? "MAJ " + new Date(g.asOf).toLocaleTimeString("fr-FR") : "")),
          h("div", { class: "mh-chips" },
            h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Mcap mondiale"), h("span", { class: "v", id: "dm-mcap" }, "…")),
            h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Volume 24 h"), h("span", { class: "v" }, GAX.fmtMcap(g.volume24h))),
            h("div", { class: "mh-stat" }, h("span", { class: "l" }, "24 h (mcap)"), h("span", { class: "v " + (g.change24h >= 0 ? "up" : "down") }, (g.change24h >= 0 ? "+" : "") + g.change24h.toFixed(2) + "%"))))));
    wrap.append(mh);
    GAX.countUp($("#dm-mcap"), g.totalMarketCap, { fmt: GAX.fmtMcap });
    if (mk.topMovers && mk.topMovers.length) {
      const moverRow = (m) => h("div", { class: "mover" },
        h("div", {}, h("b", {}, m.symbol), h("div", { class: "tagline" }, GAX.fmtPrice(m.price))),
        h("span", { class: "pct " + (m.change24h >= 0 ? "up" : "down") }, (m.change24h >= 0 ? "+" : "") + m.change24h.toFixed(2) + "%"));
      wrap.append(h("div", { class: "card", style: "margin-top:16px" },
        h("div", { class: "section-head" }, h("h3", {}, "Mouvements du moment (24 h)")),
        h("div", { class: "movers" }, ...mk.topMovers.map(moverRow))));
    }
    GAX.applyTilt(wrap);
  }

  // Récompenses rapides (accès en un clic)
  const rq = h("div", { class: "card", style: "margin-top:16px" },
    h("div", { class: "section-head" }, h("h3", {}, "★ Récompenses rapides"), h("span", { class: "badge virtual" }, "POUR DÉMARRER SANS RIEN")),
    h("div", { class: "reward-quick" },
      h("a", { href: "#/rewards", class: "rq-card" }, h("div", { class: "ico" }, "🎁"), h("div", { class: "t" }, "Quotidien"), h("div", { class: "v gold" }, "STREAK 🔥")),
      h("a", { href: "#/rewards", class: "rq-card" }, h("div", { class: "ico" }, "🎡"), h("div", { class: "t" }, "Roue de chance"), h("div", { class: "v" }, "JUSQU'À 500 GAX")),
      h("a", { href: "#/rewards", class: "rq-card" }, h("div", { class: "ico" }, "🎖"), h("div", { class: "t" }, "Battle pass"), h("div", { class: "v" }, "12 PALIERS")),
      h("a", { href: "#/rewards", class: "rq-card" }, h("div", { class: "ico" }, "⛏️"), h("div", { class: "t" }, "Minter du GAX"), h("div", { class: "v" }, "3 RIGS")),
      h("a", { href: "#/trade", class: "rq-card" }, h("div", { class: "ico" }, "↗"), h("div", { class: "t" }, "Trader / DeFi"), h("div", { class: "v" }, "TROQUE + INTÉRÊT"))));
  wrap.append(rq);

  // ---------- Activité & rétention des gains (décote d'inactivité) ----------
  const act = d.activity;
  if (act) {
    const riskPct = Math.min(30, Math.max(1, act.idleDaysSinceLastActivity) * act.rules.perDayPct);
    const gaxAtRisk = Math.round(act.totalGax * (riskPct / 100) * 100) / 100;
    const idleDown = act.idleDaysSinceLastActivity > 0;
    const kpi1 = h("div", { class: "mh-stat" }, h("span", { class: "l" }, "GAX total"), h("span", { class: "v" }, fmtNum(act.totalGax)), h("span", { class: "sub" }, "tes gains"));
    const kpi2 = h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Jours d'absence"), h("span", { class: "v " + (idleDown ? "down" : "up") }, String(act.idleDaysSinceLastActivity)), h("span", { class: "sub" }, idleDown ? "ton GAX diminue" : "tu viens de revenir, tout est bon"));
    const kpi3 = h("div", { class: "mh-stat" }, h("span", { class: "l" }, "GAX en jeu"), h("span", { class: "v " + (gaxAtRisk > 0 ? "down" : "up") }, fmtNum(gaxAtRisk)), h("span", { class: "sub" }, "≈ " + riskPct + "% si tu restes " + Math.max(1, act.idleDaysSinceLastActivity) + " jours"));
    const kpi4 = h("div", { class: "mh-stat" }, h("span", { class: "l" }, "Règle"), h("span", { class: "v" }, act.rules.perDayPct + "% / jour"), h("span", { class: "sub" }, "max " + act.rules.maxPct + " % · " + (act.lastDecay ? "dernière perte le " + new Date(act.lastDecay.at).toLocaleDateString("fr-FR") : "aucune perte")));
    const kpiRow = h("div", { class: "row", style: "flex-wrap:wrap" }, kpi1, kpi2, kpi3, kpi4);
    const infoRow = h("div", { class: "row", style: "align-items:center;gap:16px" },
      h("div", { style: "flex:2" },
        h("b", {}, "Pourquoi cette règle ?"),
        h("p", { class: "hint" }, act.rules.note)),
      h("a", { href: "#/airdrop", class: "btn primary sm" }, "Rester actif & gagner des points →"));
    const decayCard = h("div", { class: "card decay-widget" },
      h("div", { class: "section-head" }, h("h3", {}, "Ta présence & tes gains"), h("span", { class: "badge " + (idleDown ? "warn" : "on") }, idleDown ? "ATTENTION" : "ACTIF")),
      kpiRow,
      infoRow);
    wrap.append(decayCard);
  }

  // Répartition + évolution (historique réel des estimations, aucun point inventé)
  const evoBox = h("div", {}, h("div", { class: "skeleton", style: "height:90px" }));
  api("/exclusive/valuation").then((v) => {
    evoBox.replaceChildren(v.history.length > 1
      ? h("div", { html: sparkline(v.history.map((x) => x.totalUsd), "#8b5cf6") })
      : h("div", { class: "empty", style: "padding:18px" }, h("span", { class: "ei" }, "📈"), h("p", { style: "margin:0" }, "Estimation du jour : " + fmtUsd(v.totalUsd) + ". La courbe se construit jour après jour.")));
  }).catch(() => evoBox.replaceChildren(h("p", { class: "muted" }, "Estimation indisponible pour le moment.")));
  const breakdown = h("div", { class: "grid cols-2", style: "margin-top:16px" },
    h("div", { class: "card" },
      h("div", { class: "section-head" }, h("h3", {}, "Répartition des actifs")),
      h("div", { style: "display:flex;gap:24px;align-items:center;flex-wrap:wrap" },
        donut(donationData(p), 150),
        h("div", {}, ...donationData(p).map((x) => h("div", { style: "display:flex;align-items:center;gap:8px;margin:4px 0;font-size:.85rem" },
          h("span", { class: "stat-dot " + (x.key === "wallet" ? "ok" : x.key === "games" ? "info" : "warn") }),
          x.label, h("span", { class: "muted" }, " — " + fmtUsd(x.value))))))),
    h("div", { class: "card" },
      h("div", { class: "section-head" }, h("h3", {}, "Évolution de mon inventaire"), h("a", { href: "#/player", class: "hint" }, "Détail →")),
      evoBox));
  wrap.append(breakdown);

  // Transactions récentes
  wrap.append(h("div", { class: "card", style: "margin-top:16px" },
    h("div", { class: "section-head" }, h("h3", {}, "Transactions récentes")),
    d.recentTxs.length
      ? h("table", { class: "table" },
          h("thead", {}, h("tr", {}, ["Type", "Actif", "Montant", "Réseau", "Statut", "Quand"].map((x) => h("th", {}, x)))),
          h("tbody", {}, ...d.recentTxs.map((t) => h("tr", {},
            td(t.type), td(t.symbol), td(fmtNum(t.amount)), td(t.network),
            h("td", {}, badge(t.status)), td(timeAgo(t.timestamp))))))
      : h("div", { class: "empty" }, h("span", { class: "ei" }, "🧾"), h("p", { style: "margin:0 0 10px" }, "Aucune transaction pour l'instant."), h("a", { href: "#/rewards", class: "btn sm primary" }, "Réclamer mon coffre de bienvenue"))));

  // Alertes + notifications
  const right = h("div", { class: "grid cols-2", style: "margin-top:16px" },
    h("div", { class: "card" },
      h("div", { class: "section-head" }, h("h3", {}, "Alertes de sécurité")),
      d.alerts.length ? h("ul", { style: "margin:0;padding-left:18px;color:var(--muted);font-size:.86rem" }, ...d.alerts.map((a) => h("li", { style: "margin:4px 0" }, a.detail || a.type))) : h("p", { class: "muted" }, "Aucune alerte.")),
    h("div", { class: "card" },
      h("div", { class: "section-head" }, h("h3", {}, "Notifications")),
      d.notifications.length ? h("div", {}, ...d.notifications.map((n) => h("div", { style: "padding:8px 0;border-bottom:1px solid var(--line);font-size:.86rem" },
        h("b", {}, n.title || n.type), h("span", { class: "muted" }, " " + (n.body || "")), h("span", { class: "hint" }, " · " + timeAgo(n.createdAt)))) )
        : h("p", { class: "muted" }, "Aucune notification.")));
  wrap.append(right);

  function kpi(l, v, s, cls) {
    const clsMap = { ok: "accent", info: "cyan", warn: "danger", gold: "gold" };
    const color = clsMap[cls] || "";
    const el = h("div", { class: "panel kpi", style: "padding:18px" },
      h("div", { class: "lbl" }, l), h("div", { class: "val " + color }, v), h("div", { class: "sub" }, s));
    if (color === "gold") el.querySelector(".val").style.color = "var(--gold)";
    return el;
  }
}
function donationData(p) {
  const out = [{ key: "wallet", label: "Wallet (crypto)", value: p.wallet.usd }];
  for (const g of p.games.byGame) out.push({ key: "games", label: g.name, value: g.valueUsd });
  return out.filter((x) => x.value > 0);
}

// ============================================================
// Wallet
// ============================================================
async function viewWallet() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:200px" }));
  let d, net;
  try { d = await api("/wallet"); net = await api("/wallet/networks"); } catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0].remove();

  const price = (sym) => (d.coins.find((c) => c.symbol === sym) || { price: 1 }).price;

  // Cartes wallet
  const walletsRow = h("div", { class: "grid cols-3" }, ...d.wallets.map((w) => {
    const total = Object.values(w.balances || {}).reduce((s, b) => s + (b.usd || 0), 0);
    return h("div", { class: "wallet-card" },
      h("div", { class: "glow-line" }),
      h("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-bottom:10px" },
        h("div", {}, h("b", {}, w.label || "Wallet"), h("div", { class: "tagline mono" }, short(w.address, 8))),
        badge(w.network, "ok")),
      h("div", {}, h("div", { class: "kpi val accent" }, fmtUsd(total)), h("div", { class: "tagline" }, "Solde GAX Arena · vos clés restent chez vous")),
      h("div", { class: "pill-row", style: "margin-top:12px" }, ...Object.entries(w.balances || {}).map(([sym, b]) => h("span", { class: "chip" }, `${sym} ${b.amount}`))));
  }));
  wrap.append(walletsRow);

  // Actions
  const actions = h("div", { class: "grid cols-3", style: "margin-top:16px" },
    // Recharge Arena
    h("div", { class: "card" },
      h("h3", {}, "⚡ Recharge Arena"),
      h("p", { class: "hint" }, "Rechargez votre solde Arena pour vous entraîner sur les vrais cours du marché : jusqu'à 1 000 $ de valeur Arena par 24 h, gratuitement."),
      h("div", { class: "field" }, h("label", {}, "Actif"), selectCoins(d.coins, "dep-sym")),
      h("div", { class: "field" }, h("label", {}, "Montant"), h("input", { id: "dep-amt", class: "input", type: "number", min: "0", step: "any", placeholder: "100" })),
      h("button", { class: "btn primary full", onclick: async () => {
        try {
          const w = d.wallets[0];
          const r = await api("/wallet/deposit", { method: "POST", body: { walletId: w.id, symbol: $("#dep-sym").value, amount: Number($("#dep-amt").value) || 0 } });
          toast("Recharge effectuée ⚡", "Utilisé sur 24 h : " + fmtUsd(r.refill.usedUsd) + " / " + fmtUsd(r.refill.capUsd) + "."); viewWallet();
        } catch (e) { toast("Recharge Arena", e.message, "err"); }
      } }, "Recharger")),
    // Envoi entre joueurs
    h("div", { class: "card" },
      h("h3", {}, "🎁 Envoyer à un joueur"),
      h("p", { class: "hint" }, "Transfert instantané et gratuit vers n'importe quel joueur GAX, par pseudo (@pseudo) ou adresse de wallet."),
      h("div", { class: "field" }, h("label", { for: "snd-to" }, "Destinataire"), h("input", { id: "snd-to", class: "input", placeholder: "@pseudo ou 0x…", autocomplete: "off" })),
      h("div", { class: "row" },
        h("div", {}, h("div", { class: "field" }, h("label", {}, "Actif"), selectCoins(d.coins, "snd-sym"))),
        h("div", {}, h("div", { class: "field" }, h("label", { for: "snd-amt" }, "Montant"), h("input", { id: "snd-amt", class: "input", type: "number", min: "0", step: "any", placeholder: "50" })))),
      h("button", { class: "btn primary full", onclick: async () => {
        try {
          const w = d.wallets[0];
          const r = await api("/wallet/send", { method: "POST", body: { walletId: w.id, to: $("#snd-to").value.trim(), symbol: $("#snd-sym").value, amount: Number($("#snd-amt").value) || 0 } });
          toast("Envoi confirmé 🎁", (r.recipient ? r.recipient + " a reçu " : "Transfert de ") + $("#snd-amt").value + " " + $("#snd-sym").value + "."); viewWallet();
        } catch (e) { toast("Envoi", e.message, "err"); }
      } }, "Envoyer")),
    // Réseau
    h("div", { class: "card" },
      h("h3", {}, "Réseau GAX Arena"),
      h("p", { class: "hint" }, "Votre wallet fonctionne sur le réseau interne GAX Arena : transactions instantanées, sans frais, avec les cours réels de Binance et CoinGecko."),
      h("div", {}, ...net.networks.map((n) => h("div", { style: "display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--line);font-size:.88rem" },
        h("span", {}, n.name + " "), badge(n.status === "live" ? "LIVE" : "ARENA", n.status === "live" ? "on" : "info")))),
      h("p", { class: "hint", style: "margin-top:10px" }, "Le solde GAX Arena est une monnaie de jeu interne, sans valeur monétaire : il ne se retire pas vers une blockchain.")));
  wrap.append(actions);

  // Historique
  const hist = await api("/wallet/history");
  wrap.append(h("div", { class: "card", style: "margin-top:16px" },
    h("div", { class: "section-head" }, h("h3", {}, "Historique des transactions")),
    hist.transactions.length ? h("table", { class: "table" },
      h("thead", {}, h("tr", {}, ["Type", "Actif", "Montant", "Frais", "Réseau", "Hash", "Statut", "Quand"].map((x) => h("th", {}, x)))),
      h("tbody", {}, ...hist.transactions.map((t) => h("tr", {},
        td(t.direction === "in" ? "▼ " + t.type : "▲ " + t.type), td(t.symbol),
        h("td", { class: t.direction === "in" ? "accent" : "danger" }, (t.direction === "in" ? "+" : "−") + fmtNum(t.amount)),
        td(t.feeUsd ? fmtUsd(t.feeUsd) : "—"), td(t.network),
        h("td", { class: "mono" }, h("span", { onclick: () => copy(t.hash) }, short(t.hash, 6))),
        badge(t.status), td(timeAgo(t.timestamp))))))
      : h("p", { class: "muted" }, "Aucune transaction enregistrée.")));

  function selectCoins(coins, id) {
    return h("select", { id, class: "input" }, ...coins.map((c) => h("option", { value: c.symbol }, `${c.symbol} — ${c.name} (${c.network})`)));
  }
}
function td(content, cls) { const el = h("td", {}, content); if (cls) el.className = cls; return el; }
function badge(text, kind) { const b = h("span", { class: "badge " + (kind || "") }, text); if (text === "confirmed") b.className = "badge on"; else if (text === "pending") b.className = "badge warn"; else if (text === "failed") b.className = "badge info"; return b; }
function timeAgo(iso) { if (!iso) return "—"; const s = (Date.now() - new Date(iso).getTime()) / 1000; if (s < 60) return "à l'instant"; if (s < 3600) return Math.floor(s / 60) + " min"; if (s < 86400) return Math.floor(s / 3600) + " h"; return Math.floor(s / 86400) + " j"; }
async function copy(t) { try { await navigator.clipboard.writeText(t); toast("Copié", t.slice(0, 18) + "…"); } catch { toast("Copie impossible", "", "warn"); } }

// ============================================================
// Game Hub
// ============================================================
async function viewGames() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:180px" }));

  const [g, conn] = await Promise.all([api("/games"), api("/games/connections")]).catch((e) => {
    wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message)));
    return null;
  });
  if (!g) return;
  wrap.children[0]?.remove();

  // Recherche + filtres (filtrage in-place : la saisie ne perd pas le focus)
  const q = h("input", { id: "g-q", class: "input", placeholder: "Rechercher un monde…" });
  const genreF = h("select", { class: "input" }, ...["Tous les genres", ...unique(g.games.map((x) => x.genre))].map((v, i) => h("option", { value: i ? v : "" }, v)));
  const platF = h("select", { class: "input" }, ...["Toutes plateformes", ...unique(g.games.map((x) => x.platforms).flat())].map((v, i) => h("option", { value: i ? v : "" }, v)));
  const bcF = h("select", { class: "input" }, ...["Tous blockchains", ...unique(g.games.map((x) => x.blockchain).filter(Boolean))].map((v, i) => h("option", { value: i ? v : "" }, v)));

  wrap.append(h("div", { class: "row" },
    h("div", { style: "flex:3" }, h("div", { class: "field" }, h("label", {}, "Recherche"), q)),
    h("div", {}, h("div", { class: "field" }, h("label", {}, "Genre"), genreF)),
    h("div", {}, h("div", { class: "field" }, h("label", {}, "Plateforme"), platF)),
  ));

  const statusBadge = (st) => ({ arena: badge("MONDE ARENA", "info"), live: badge("LIVE", "on") }[st] || badge("MONDE ARENA", "info"));

  const list = h("div", { class: "grid cols-3" });
  wrap.append(list);
  wrap.append(h("div", { class: "card", style: "margin-top:16px" },
    h("h3", {}, "Comment ça marche"),
    h("p", { class: "muted", style: "font-size:.86rem" },
      "Les mondes GAX Arena sont les univers originaux de GAX : rejoignez-en un, lancez des expéditions et récoltez des objets de collection à garder ou à revendre sur la Marketplace. Vos vrais jeux Steam et Epic Games se connectent depuis ", h("a", { href: "#/integrations" }, "Plateformes"), " via leurs API officielles — aucun mot de passe n'est jamais demandé.")));

  let conns = conn.connections;
  let seq = 0;

  function gameCardEl(game) {
    const cc = conns.find((x) => x.gameId === game.id);
    const connected = cc && cc.status !== "revoked";
    const topRight = badge(connected ? "rejoint" : "à découvrir", connected ? "on" : "");
    const top = h("div", { class: "top" },
      h("div", { class: "glogo" }, game.name[0]),
      h("div", {}, h("h4", {}, game.name, " ", statusBadge(game.status)), h("div", { class: "tagline" }, game.genre + " · " + game.platforms.join(", "))),
      h("div", { style: "margin-left:auto" }, topRight));
    const pillChips = [];
    if (game.blockchain) pillChips.push(h("span", { class: "chip" }, "⬡ " + game.blockchain));
    for (const a of game.assetTypes) pillChips.push(h("span", { class: "chip" }, a));
    pillChips.push(h("span", { class: "chip" }, "GAX Arena"));
    const pills = h("div", { class: "pill-row" }, ...pillChips);
    const actions = [];
    if (!connected) {
      actions.push(h("button", { class: "btn primary sm", onclick: async () => {
        try { const r = await api(`/games/${game.id}/connect`, { method: "POST", body: { method: "oauth" } }); toast(game.name + " rejoint 🎮", r.connection.message); refreshConns(); }
        catch (e) { toast("Monde Arena", e.message, "err"); }
      } }, "Rejoindre"));
    } else {
      actions.push(h("button", { class: "btn sm", onclick: async () => {
        try { const r = await api(`/games/${game.id}/sync`, { method: "POST" }); toast("Expédition réussie ⚔️", `${r.assets.length} objets de collection récoltés dans ${game.name}.`); GAX.confetti({ count: 60 }); refreshConns(); }
        catch (e) { toast("Expédition", e.message, "err"); }
      } }, "Lancer une expédition"));
    }
    if (cc) {
      actions.push(h("button", { class: "btn ghost sm", onclick: async () => {
        await api(`/games/${game.id}/disconnect`, { method: "POST" });
        toast("Vous avez quitté " + game.name, ""); refreshConns();
      } }, "Quitter"));
    }
    const actionsDiv = h("div", { class: "actions" }, ...actions);
    const syncLine = cc ? h("p", { class: "hint", style: "margin-top:8px" },
      "Dernière expédition : " + (cc.lastSyncAt ? timeAgo(cc.lastSyncAt) : "aucune pour l'instant")) : null;
    return h("div", { class: "game-card" }, top, h("p", { class: "desc" }, game.description), pills, actionsDiv, syncLine);
  }

  async function refreshConns() {
    const c = await api("/games/connections");
    conns = c.connections || [];
    await refreshList();
  }

  async function refreshList() {
    const mySeq = ++seq;
    const items = await filterGames(g.games, q.value, genreF.value, platF.value, bcF.value);
    if (mySeq !== seq) return; // résultat obsolète : un filtrage plus récent a pris la main
    list.replaceChildren(
      ...(items.length ? items.map((game) => gameCardEl(game)) : [h("p", { class: "muted" }, "Aucun jeu ne correspond aux filtres.")]));
  }

  q.addEventListener("input", refreshList);
  genreF.addEventListener("change", refreshList);
  platF.addEventListener("change", refreshList);
  bcF.addEventListener("change", refreshList);
  await refreshList();

  async function filterGames(list2, qq, gg, pp, bb) {
    if (!qq && !gg && !pp && !bb) return list2;
    const params = new URLSearchParams();
    if (qq) params.set("q", qq); if (gg) params.set("genre", gg); if (pp) params.set("platform", pp); if (bb) params.set("blockchain", bb);
    const r = await api("/games?" + params.toString());
    return r.games;
  }
  function unique(arr) { return [...new Set(arr)].filter(Boolean).sort(); }
}

// ============================================================
// Marketplace
// ============================================================
async function viewMarket() {
  const wrap = h("div", {});
  appShell(wrap);
  wrap.append(h("div", { class: "skeleton", style: "height:200px" }));
  let d, conn;
  try { d = await api("/market"); conn = await api("/wallet"); } catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  wrap.children[0].remove();

  const q = h("input", { class: "input", placeholder: "Rechercher un actif…" });
  const catF = h("select", { class: "input" }, ...["Toutes catégories", ...unique(d.items.map((i) => i.category))].map((v, i) => h("option", { value: i ? v : "" }, v)));
  const rarF = h("select", { class: "input" }, ...["Toutes raretés", ...unique(d.items.map((i) => i.rarity))].map((v, i) => h("option", { value: i ? v : "" }, v)));

  wrap.append(h("div", { class: "row" },
    h("div", { style: "flex:3" }, h("div", { class: "field" }, h("label", {}, "Recherche"), q)),
    h("div", {}, h("div", { class: "field" }, h("label", {}, "Catégorie"), catF)),
    h("div", {}, h("div", { class: "field" }, h("label", {}, "Rareté"), rarF)),
    h("div", {}, h("div", { class: "field" }, h("label", {}, "Publier une offre"), h("button", { class: "btn sm full", onclick: offerModal }, "+ Publier")))));

  const grid = h("div", { class: "grid cols-3" });
  wrap.append(grid);
  wrap.append(h("p", { class: "hint", style: "margin-top:14px" }, "Marketplace GAX Arena : achetez et revendez des objets de collection entre joueurs, réglés en GAX. Le vendeur est crédité instantanément. ", h("span", { class: "badge info" }, "ARENA")));

  const gameLib = await api("/games").then((r) => r.games).catch(() => []);
  let marketItems = [];
  let seq = 0;
  function rarityColor(r) { return { common: "#5eead4", uncommon: "#9aa4b2", rare: "#37d3ff", epic: "#a78bfa", legendary: "#ffb03a", mythic: "#ff5d6c" }[r] || "#9aa4b2"; }

  function itemCardEl(it) {
    const mine = it.sellerId && state.user && it.sellerId === state.user.id;
    const sold = it.status === "sold";
    const rc = rarityColor(it.rarity);
    const priceBlock = h("div", {}, h("b", { class: "accent" }, fmtNum(it.priceGax) + " GAX"), h("div", { class: "tagline" }, sold ? "vendu à " + it.owner : "vendeur : " + it.owner));
    let actionEl;
    if (sold) actionEl = badge("VENDU", "warn");
    else if (it.status === "cancelled") actionEl = badge("RETIRÉ", "");
    else if (mine) {
      actionEl = h("button", { class: "btn ghost sm", onclick: async () => {
        try { await api(`/market/${it.id}/cancel`, { method: "POST" }); toast("Offre retirée", it.name); refreshItems(); } catch (e) { toast("Offre", e.message, "err"); }
      } }, "Retirer l'offre");
    } else {
      actionEl = h("button", { class: "btn primary sm", onclick: async () => {
        if (!conn.wallets.length) { toast("Wallet requis", "Créez votre wallet GAX pour acheter.", "warn"); location.hash = "#/wallet"; return; }
        if (!confirm(`Acheter « ${it.name} » pour ${fmtNum(it.priceGax)} GAX ?`)) return;
        try {
          const r = await api(`/market/${it.id}/buy`, { method: "POST", body: { payment: "GAX" } });
          toast("Achat confirmé 🎉", `« ${it.name} » est à vous. ${fmtNum(r.purchase.priceGax)} GAX débités.`);
          GAX.confetti({ count: 70 });
          refreshItems();
        } catch (e) { toast("Achat", e.message, "err"); }
      } }, "Acheter");
    }
    const foot = h("div", { style: "display:flex;justify-content:space-between;align-items:center;margin-top:10px" }, priceBlock, actionEl);
    return h("div", { class: "game-card" + (sold ? " is-sold" : "") },
      h("div", { class: "top" },
        h("div", { class: "glogo", style: "border:1px solid " + rc + ";color:" + rc }, it.name[0]),
        h("div", {}, h("h4", {}, it.name), h("div", { class: "tagline" }, it.category + " · " + (it.game ? gameName(it.game) : "GAX Arena"))),
        h("div", { style: "margin-left:auto" }, h("span", { class: "chip", style: "color:" + rc + ";border-color:" + rc }, it.rarity))),
      h("p", { class: "desc" }, it.description || ""),
      foot);
  }

  async function refreshItems() {
    const mySeq = ++seq;
    const filtered = await filterItems();
    marketItems = filtered;
    if (mySeq !== seq) return; // résultat obsolète
    grid.replaceChildren(
      ...(filtered.length ? filtered.map((it) => itemCardEl(it)) : [h("p", { class: "muted" }, "Aucun actif ne correspond aux filtres.")]));
  }

  q.addEventListener("input", refreshItems);
  catF.addEventListener("change", refreshItems);
  rarF.addEventListener("change", refreshItems);
  await refreshItems();

  async function filterItems() {
    const p = new URLSearchParams();
    if (q.value) p.set("q", q.value); if (catF.value) p.set("category", catF.value); if (rarF.value) p.set("rarity", rarF.value);
    const r = await api("/market?" + p.toString());
    return r.items;
  }
  function gameName(id) { const gm = gameLib.find((i) => i.id === id); return gm ? gm.name : id; }
  function unique(arr) { return [...new Set(arr)].filter(Boolean).sort(); }

  function offerModal() {
    const name = h("input", { class: "input", placeholder: "Nom de l'actif" });
    const price = h("input", { class: "input", type: "number", min: "1", step: "1", placeholder: "Prix en GAX" });
    const cat = h("select", { class: "input" }, ...["item", "skin", "currency", "collection"].map((c) => h("option", { value: c }, c)));
    const rar = h("select", { class: "input" }, ...["common", "uncommon", "rare", "epic", "legendary", "mythic"].map((c) => h("option", { value: c }, c)));
    const m = h("div", { class: "modal-wrap", onclick: (e) => { if (e.target === m) m.remove(); } },
      h("div", { class: "modal" },
        h("h3", {}, "Publier une offre"),
        h("div", { class: "field" }, h("label", {}, "Nom"), name),
        h("div", { class: "row" }, h("div", {}, h("div", { class: "field" }, h("label", {}, "Prix (GAX)"), price)), h("div", {}, h("div", { class: "field" }, h("label", {}, "Catégorie"), cat))),
        h("div", { class: "field" }, h("label", {}, "Rareté"), rar),
        h("div", { class: "row" },
          h("button", { class: "btn ghost", onclick: () => m.remove() }, "Annuler"),
          h("button", { class: "btn primary", onclick: async () => {
            try { await api("/market/offer", { method: "POST", body: { name: name.value, priceGax: Number(price.value), category: cat.value, rarity: rar.value } }); toast("Offre publiée", name.value + " est en vente."); m.remove(); refreshItems(); }
            catch (e) { toast("Publication", e.message, "err"); }
          } }, "Publier"))));
    document.body.append(m);
  }
}

// ============================================================
// Profil / Sécurité
// ============================================================
async function viewProfile() {
  const wrap = h("div", {});
  appShell(wrap);
  let p;
  try { p = await api("/profile"); } catch (e) { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; }
  const u = p.profile;
  const pref = p.preferences || {};

  const uNameInput = h("input", { id: "pf-username", class: "input", value: u.username || "" });
  const uCountryInput = h("input", { id: "pf-country", class: "input", value: u.country || "" });
  const profileCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Profil"), badge(pref.locale || "fr", "")),
    h("div", {},
      h("div", { class: "avatar", style: "width:56px;height:56px;font-size:1.3rem;margin-bottom:12px" }, (u.username || "?")[0].toUpperCase()),
      h("b", {}, u.username),
      h("div", { class: "tagline" }, u.email),
      h("div", { class: "hint" }, "Membre depuis " + new Date(u.createdAccountAt).toLocaleDateString("fr-FR")),
      h("button", { type: "button", class: "btn sm ghost", id: "pf-welcome", style: "margin-top:10px", onclick: () => GAX.welcomeVideo && GAX.welcomeVideo({ username: u.username, replay: true }) }, "▶ Revoir la vidéo de bienvenue")),
    h("div", { class: "field", style: "margin-top:14px" }, h("label", {}, "Pseudonyme"), uNameInput),
    h("div", { class: "field" }, h("label", {}, "Pays"), uCountryInput),
    h("button", { class: "btn primary", onclick: async () => {
      try { await api("/profile", { method: "PATCH", body: { username: uNameInput.value, country: uCountryInput.value } }); toast("Profil mis à jour", ""); viewProfile(); }
      catch (e) { toast("Mise à jour", e.message, "err"); }
    } }, "Enregistrer"));

  const cSec = checkbox("pf-sec", !!pref.notifications?.security);
  const cReward = checkbox("pf-reward", !!pref.notifications?.rewards);
  const cMarket = checkbox("pf-market", !!pref.notifications?.market);
  const prefsCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Préférences & notifications")),
    h("div", { class: "field" }, h("label", {}, "Notifications de sécurité"), cSec),
    h("div", { class: "field" }, h("label", {}, "Récompenses gaming"), cReward),
    h("div", { class: "field" }, h("label", {}, "Alertes marché"), cMarket),
    h("button", { class: "btn", onclick: async () => {
      try {
        await api("/profile", { method: "PATCH", body: { preferences: { locale: "fr", theme: "dark", notifications: { security: cSec.checked, rewards: cReward.checked, market: cMarket.checked } } } });
        toast("Préférences enregistrées", ""); viewProfile();
      } catch (e) { toast("Erreur", e.message, "err"); }
    } }, "Enregistrer"));

  wrap.append(h("div", { class: "grid cols-2" }, profileCard, prefsCard));

  function checkbox(id, checked) { const c = h("input", { type: "checkbox", id }); c.checked = !!checked; return c; }
}

async function viewSecurity() {
  const wrap = h("div", {});
  appShell(wrap);
  const [p, dev] = await Promise.all([api("/profile"), api("/auth/devices")]).catch((e) => { wrap.replaceChildren(h("div", { class: "card" }, h("h3", { class: "danger" }, "Erreur", " ", e.message))); return; });
  const u = p.profile;

  // 2FA
  const twofaBox = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Authentification à deux facteurs"), badge(u.totpEnabled ? "ACTIVE" : "INACTIVE", u.totpEnabled ? "on" : "warn")),
    u.totpEnabled
      ? h("div", {}, h("p", { class: "muted" }, "Votre compte est protégé par TOTP."), h("button", { class: "btn ghost", onclick: () => { const pw = prompt("Saisissez votre mot de passe pour désactiver la 2FA :"); if (pw) api("/auth/2fa/disable", { method: "POST", body: { password: pw } }).then(() => { toast("2FA désactivée", ""); viewSecurity(); }).catch((e) => toast("Erreur", e.message, "err")); } }, "Désactiver"))
      : twoFaSetup());
  wrap.append(twofaBox);

  // Mot de passe
  const pwCur = h("input", { id: "pw-cur", class: "input", type: "password", placeholder: "Mot de passe actuel" });
  const pwNew = h("input", { id: "pw-new", class: "input", type: "password", placeholder: "Nouveau (min 8)" });
  const pwCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Mot de passe")),
    h("div", { class: "row" },
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Mot de passe actuel"), pwCur)),
      h("div", {}, h("div", { class: "field" }, h("label", {}, "Nouveau (min 8)"), pwNew))),
    h("button", { class: "btn", onclick: async () => {
      try {
        await api("/profile/change-password", { method: "POST", body: { currentPassword: pwCur.value, newPassword: pwNew.value } });
        toast("Mot de passe modifié", ""); viewSecurity();
      } catch (e) { toast("Erreur", e.message, "err"); }
    } }, "Changer"));
  wrap.append(pwCard);

  // Appareils
  const deviceRows = dev.devices.map((d) => {
    const revokeBtn = h("button", { class: "btn sm", onclick: async () => {
      if (!confirm("Révoquer cette session ?")) return;
      try { await api("/auth/devices/revoke", { method: "POST", body: { token: d.token } }); toast("Session révoquée", ""); viewSecurity(); }
      catch (e) { toast("Erreur", e.message, "err"); }
    } }, "Révoquer");
    return h("tr", {}, td(d.device || "—"), td(d.ip || "—"), td(timeAgo(d.createdAt)), td(timeAgo(d.expiresAt)), h("td", {}, revokeBtn));
  });
  const devicesCard = h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Appareils & sessions connectées")),
    h("table", { class: "table" },
      h("thead", {}, h("tr", {}, ["Appareil", "IP", "Créée", "Expire", ""].map((x) => h("th", {}, x)))),
      h("tbody", {}, ...deviceRows)));
  wrap.append(devicesCard);

  // Vérification email
  const emailBadge = badge(u.emailVerified ? "VÉRIFIÉ" : "EN ATTENTE", u.emailVerified ? "on" : "warn");
  const emailContent = u.emailVerified ? h("p", { class: "muted" }, "Adresse e-mail vérifiée.") : emailVerifyCard(u, emailBadge);
  wrap.append(h("div", { class: "card" },
    h("div", { class: "section-head" }, h("h3", {}, "Vérification d'email"), emailBadge),
    emailContent));

  // Seed Mode Arena
  if (window._gaxSeed) {
    const seedCard = h("div", { class: "card" },
      h("div", { class: "section-head" }, h("h3", {}, "Seed du wallet"), badge("NON-CUSTODIAL", "info")),
      h("p", { class: "hint" }, "Généré et stocké CÔTÉ CLIENT uniquement. Le serveur ne reçoit que l'adresse publique. Conservez ce seed : c'est votre seul moyen de récupération."),
      h("div", { class: "mono", style: "padding:12px;background:var(--panel-2);border-radius:8px;word-break:break-all;line-height:1.8" }, window._gaxSeed),
      h("button", { class: "btn sm", style: "margin-top:8px", onclick: () => copy(window._gaxSeed) }, "Copier le seed"));
    wrap.append(seedCard);
  }

  function twoFaSetup() {
    const secretBox = h("div", { class: "hidden" });
    const code = h("input", { class: "input", placeholder: "6 chiffres", inputmode: "numeric" });
    const provBtn = h("button", { class: "btn primary", onclick: async () => {
      try {
        const r = await api("/auth/2fa/enable", { method: "POST" });
        secretBox.classList.remove("hidden");
        secretBox.innerHTML = "";
        secretBox.append(
          h("p", { class: "hint" }, "Ajoutez ce secret dans votre application d'authentification (Google Authenticator, Authy, 1Password…), ou ouvrez le lien sur votre téléphone :"),
          h("a", { class: "btn sm", href: r.provisioning.otpauth, style: "margin:6px 0 10px" }, "📱 Ouvrir dans mon application 2FA"),
          h("div", { class: "mono", style: "padding:10px;background:var(--panel-2);border-radius:8px;text-align:center;letter-spacing:.15em" }, r.provisioning.secret));
        confirmBtn.disabled = false;
      } catch (e) { toast("2FA", e.message, "err"); }
    } }, "Générer le secret");
    const confirmBtn = h("button", { class: "btn cyan", disabled: "", onclick: async () => {
      confirmBtn.disabled = true;
      try { await api("/auth/2fa/confirm", { method: "POST", body: { code: code.value.trim() } }); toast("2FA activée", "Votre compte est maintenant protégé."); viewSecurity(); }
      catch (e) { toast("Activation 2FA", e.message, "err"); confirmBtn.disabled = false; }
    } }, "Activer avec le code");
    return h("div", {},
      h("p", { class: "muted" }, "Activez la 2FA (TOTP, compatible apps comme Authy/1Password)."),
      h("div", { class: "row" }, h("div", { style: "display:flex;gap:8px" }, provBtn, confirmBtn), h("div", {}, h("div", { class: "field" }, h("label", {}, "Code de l'app TOTP"), code))),
      secretBox);
  }

  function emailVerifyCard(u, badgeEl) {
    const box = h("div", {}, h("div", { class: "skeleton", style: "height:40px" }));
    const codeIn = h("input", { id: "ev-code-in", class: "input", placeholder: "6 chiffres", inputmode: "numeric", autocomplete: "one-time-code" });
    let taskId = u.emailVerificationTaskId;
    const verifyRow = h("div", { class: "row", style: "margin-top:8px" },
      h("div", {}, h("div", { class: "field" }, h("label", { for: "ev-code-in" }, "Code reçu"), codeIn)),
      h("div", { style: "display:flex;align-items:flex-end" }, h("button", { class: "btn primary", onclick: async () => {
        try {
          await api("/profile/verify-email", { method: "POST", body: { taskId, code: codeIn.value.trim() } });
          toast("E-mail vérifié ✅", ""); GAX.confetti({ count: 60 }); viewSecurity();
        } catch (e) { toast("Vérification", e.message, "err"); }
      } }, "Vérifier")));
    api("/auth/email-code").then((r) => {
      if (r.delivery === "email") {
        const sendBtn = h("button", { class: "btn sm", onclick: async () => {
          sendBtn.disabled = true;
          try { const s = await api("/auth/email-code/send", { method: "POST" }); if (s.taskId) taskId = s.taskId; toast("Code envoyé 📨", "Consultez votre boîte de réception (" + u.email + ")."); }
          catch (e) { toast("Envoi", e.message, "err"); }
          sendBtn.disabled = false;
        } }, "Envoyer un nouveau code");
        box.replaceChildren(h("p", { class: "hint" }, "Un code de vérification a été envoyé à " + u.email + " lors de l'inscription."), sendBtn, verifyRow);
      } else if (r.code) {
        codeIn.value = r.code;
        box.replaceChildren(h("p", { class: "hint" }, "Environnement de développement : code pré-rempli (aucun service d'e-mail configuré)."), verifyRow);
      } else {
        if (badgeEl) { badgeEl.textContent = "ENREGISTRÉE"; badgeEl.className = "badge on"; }
        box.replaceChildren(h("p", { class: "muted" }, "Adresse e-mail enregistrée : " + u.email + ". Elle sert à vous identifier et à vous contacter pour la sécurité de votre compte."));
      }
    }).catch(() => box.replaceChildren(h("p", { class: "muted" }, "Adresse e-mail : " + u.email)));
    return box;
  }
}

// ============================================================
// Bootstrap
// ============================================================
window.addEventListener("hashchange", router);
(async function boot() {
  // restaure la session si cookie présent
  try {
    const res = await fetch("/api/auth/session", { credentials: "same-origin" }).then((r) => r.json());
    if (res.ok && res.authenticated) { state.user = res.user; await ensureWallet(res.user); }
  } catch {}
  router();
})();
