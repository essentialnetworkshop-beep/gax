/* GAX — Pulse FX (v4) : interactions élastiques (ressort + aimantation).
   Remplace l'effet « eau » (abandonné). Aucune couche n'est ajoutée à l'écran
   (ni voile, ni halo, ni trace) : seules les interactions changent.
   - APPUI  : l'élément s'enfonce légèrement (scale 0.965) puis revient avec un
              rebond élastique (courbe de ressort) — sensation de tactile.
   - AIMANT : au survol, l'élément est doucement attiré vers le curseur
              (± 8 px max), et repart EXACTEMENT à sa position initiale
              (le transform est purgé au retour au calme → zéro trace).
   Zéro dépendance ; respecte prefers-reduced-motion (module inactif). */
(function () {
  "use strict";
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const GAX = window.GAX || (window.GAX = {});
  if (GAX.pulseFx) return;

  // Cibles : boutons et zones de contenu interactives.
  const SEL = "button, a, .kpi, .mover, .mh-stat, .panel, .tick-item, .steam-game, .proof-row, .order-row, .range-pill";
  // Exclusions : éléments dont le transform est déjà géré (tilt 3D, roue, anneau, barres minage, graphiques).
  const EXCLUDE = "[data-tilt], .level-ring, .wheel, .coin3d, .mine-bar, .live-dot, .pro-chart, .depth-book, .gc-wrap";

  function candidate(el) {
    if (!el || el.nodeType !== 1 || el === document.body) return null;
    const hit = el.closest ? el.closest(SEL) : null;
    if (!hit || hit.matches(EXCLUDE)) return null;
    if (hit.tagName === "A" && !hit.getAttribute("href")) return null;
    return hit;
  }

  // État par élément (faible coût : WeakMap, transform seul, pas de layout).
  const states = new WeakMap();
  function st(el) {
    let s = states.get(el);
    if (!s) { s = { mx: 0, my: 0, press: 1, base: null, rt: 0 }; states.set(el, s); el.classList.add("px-el"); }
    return s;
  }
  function apply(el, s) {
    el.classList.toggle("px-pressing", s.press < 1);
    el.style.transform = "translate3d(" + s.mx.toFixed(2) + "px," + s.my.toFixed(2) + "px,0) scale(" + s.press.toFixed(3) + ")";
  }
  function release(el, s) {
    clearTimeout(s.rt);
    s.mx = 0; s.my = 0; s.press = 1;
    el.classList.add("px-release"); // retour élastique (courbe de ressort)
    apply(el, s);
    s.rt = setTimeout(() => {
      el.classList.remove("px-release");
      el.style.transform = ""; // purge totale : AUCUNE trace, retour exact
    }, 560);
  }

  let hoverEl = null;

  // --- Aimantation : le curseur attire doucement l'élément survolé ---
  document.addEventListener("pointermove", (e) => {
    const el = candidate(e.target);
    if (el !== hoverEl) {
      if (hoverEl) release(hoverEl, st(hoverEl));
      hoverEl = el;
      if (el) st(el).base = el.getBoundingClientRect(); // position de référence
      return;
    }
    if (!el) return;
    const s = st(el);
    if (!s.base) s.base = el.getBoundingClientRect();
    const cx = s.base.left + s.base.width / 2;
    const cy = s.base.top + s.base.height / 2;
    let mx = (e.clientX - cx) * 0.14;
    let my = (e.clientY - cy) * 0.14;
    s.mx = Math.max(-8, Math.min(8, mx));
    s.my = Math.max(-5, Math.min(5, my));
    apply(el, s);
  }, { passive: true });

  // --- Ressort : enfoncement rapide à la pression, rebond au relâchement ---
  document.addEventListener("pointerdown", (e) => {
    const el = candidate(e.target);
    if (!el) return;
    const s = st(el);
    s.press = 0.965;
    apply(el, s);
  }, { passive: true });

  document.addEventListener("pointerup", () => {
    if (hoverEl) { const s = st(hoverEl); s.press = 1; apply(hoverEl, s); }
  }, { passive: true });
  document.addEventListener("pointercancel", () => { if (hoverEl) release(hoverEl, st(hoverEl)); });

  // La position de référence devient fausse après défilement/redimensionnement : on relâche.
  function invalidate() { if (hoverEl) { release(hoverEl, st(hoverEl)); hoverEl = null; } }
  addEventListener("scroll", invalidate, { capture: true, passive: true });
  addEventListener("resize", invalidate, { passive: true });
  addEventListener("blur", invalidate, { passive: true });

  GAX.pulseFx = { release, invalidate };
})();
