/* GAX — Présence : pulsation légère (vue courante, type d'appareil) toutes les 20 s.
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
  let last = 0;
  function beat(force) {
    if (document.hidden && !force) return;
    const now = Date.now();
    if (!force && now - last < 15000) return;
    last = now;
    fetch("/api/presence/beat", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", keepalive: true,
      body: JSON.stringify({ sid, view: view(), device: device() }) }).catch(() => {});
  }
  addEventListener("hashchange", () => setTimeout(() => beat(true), 50));
  document.addEventListener("visibilitychange", () => { if (!document.hidden) beat(true); });
  addEventListener("pagehide", () => {
    try { navigator.sendBeacon("/api/presence/beat", new Blob([JSON.stringify({ sid, leave: true })], { type: "application/json" })); } catch {}
  });
  setInterval(() => beat(false), 20000);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => beat(true)); else beat(true);
})();
