/* GAX — Présence et mesure d'audience interne : pulsation légère (vue courante, type d'appareil)
   toutes les 20 s ; à l'arrivée, le site d'origine (nom de domaine seul) et les paramètres utm_*.
   Identifiant de session aléatoire propre à l'onglet ; aucune donnée personnelle envoyée. */
(function () {
  "use strict";
  const KEY = "gax_sid";
  let sid = null;
  try { sid = sessionStorage.getItem(KEY); } catch {}
  if (!sid || !/^[A-Za-z0-9_-]{16,64}$/.test(sid)) {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    sid = Array.from(b, (x) => "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"[x & 63]).join("");
    try { sessionStorage.setItem(KEY, sid); } catch {}
  }
  const device = () => (window.matchMedia && matchMedia("(max-width: 760px), (pointer: coarse)").matches ? "mobile" : "desktop");
  const view = () => {
    const r = (location.hash || "").replace(/^#\/?/, "").split(/[/?]/)[0].toLowerCase();
    return /^[a-z0-9-]{1,24}$/.test(r) ? r : "accueil";
  };
  // Origine de la visite (une fois par chargement) : domaine du site référent + campagne UTM.
  let origin = null;
  try {
    const r = document.referrer ? new URL(document.referrer) : null;
    const ref = r && r.host !== location.host ? r.hostname : null;
    const sp = new URLSearchParams(location.search);
    const utm = { s: sp.get("utm_source"), m: sp.get("utm_medium"), c: sp.get("utm_campaign") };
    origin = { ref, utm: utm.s || utm.m || utm.c ? utm : null };
  } catch {}
  let last = 0;
  function beat(force) {
    if (document.hidden && !force) return;
    const now = Date.now();
    if (!force && now - last < 15000) return;
    last = now;
    fetch("/api/presence/beat", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive: true,
      body: JSON.stringify(Object.assign({ sid, view: view(), device: device() }, origin || {})) }).catch(() => {});
    origin = null;
  }
  addEventListener("hashchange", () => setTimeout(() => beat(true), 50));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(true); });
  addEventListener("pagehide", () => {
    try { navigator.sendBeacon("/api/presence/beat", new Blob([JSON.stringify({ sid, leave: true })], { type: "application/json" })); } catch {}
  });
  setInterval(() => beat(false), 20000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => beat(true)); else beat(true);
})();
