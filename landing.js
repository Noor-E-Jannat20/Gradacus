/* ======================================================================
   Gradacus landing page behaviour (Cycle 15).

   1. Fits the composed canvas to the window (landscape or portrait arrangement) and sets --s, the scale.
   2. Opens the sign-in panel as a dialog from the small buttons. All sign-in logic stays in app.js and is untouched:
      this file only shows and hides the panel (setAuthMode, submitAuth, enterGuest and the rest keep their ids).
   3. Opens the "What Gradacus offers" dialog.

   Uses the native <dialog> element, so focus is trapped while a dialog is open, Escape closes it, the page behind is inert,
   and focus returns to the button that opened it.
   Globals from app.js, read only when something is clicked: setAuthMode, authMode, auth.
   ====================================================================== */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const overlay = $('authOverlay'), stage = $('lpStage'), authDlg = $('authDialog'), aboutDlg = $('aboutDialog');
  if (!overlay || !stage) return;

  /* ---------- 1. fit the canvas ---------- */
  const LAND = { w: 1366, h: 768 }, PORT = { w: 700, h: 1460 };
  function fit() {
    const W = window.innerWidth, H = window.innerHeight;
    if (!W || !H) return;
    const portrait = W / H < 0.9, c = portrait ? PORT : LAND;
    stage.classList.toggle('portrait', portrait);
    overlay.classList.toggle('lp-portrait', portrait);
    // Landscape and tablets: the whole picture fits the screen. Phones: scale by width, scroll if the screen is short.
    const phone = portrait && W < 600;
    stage.style.setProperty('--s', phone ? W / c.w : Math.min(W / c.w, H / c.h));
  }
  fit();
  window.addEventListener('resize', fit);
  window.addEventListener('orientationchange', fit);

  /* ---------- 2. dialogs ---------- */
  const canDialog = d => d && typeof d.showModal === 'function';
  function openDialog(d) { if (canDialog(d) && !d.open && overlay.style.display !== 'none') d.showModal(); }

  // mode: 'login' | 'signup'
  function openAuth(mode) {
    if (!authDlg) return;
    const want = mode === 'signup' ? 'signup' : 'login';
    if (typeof setAuthMode === 'function' && (typeof authMode === 'undefined' || authMode !== want)) setAuthMode(want);
    else if (typeof auth !== 'undefined' && auth && typeof setAuthMessage === 'function') setAuthMessage('');   // a stale error from an earlier try; the "sign-in service unavailable" notice is kept
    openDialog(authDlg);
    const first = $('authEmail'); if (first && authDlg.open) first.focus({ preventScroll: true });
  }

  // Click on the backdrop closes a dialog, but only when the press also started there (so selecting text in a field and
  // releasing outside the box does not close it).
  function backdropClose(d) {
    let downOnBackdrop = false;
    d.addEventListener('mousedown', e => { downOnBackdrop = e.target === d; });
    d.addEventListener('click', e => { if (e.target === d && downOnBackdrop) d.close(); downOnBackdrop = false; });
  }
  [authDlg, aboutDlg].forEach(d => { if (d) backdropClose(d); });

  const on = (id, fn) => { const el = $(id); if (el) el.addEventListener('click', fn); };
  on('openLogin', () => openAuth('login'));
  on('openSignup', () => openAuth('signup'));
  on('authClose', () => authDlg.close());
  on('openAbout', () => openDialog(aboutDlg));
  on('aboutClose', () => aboutDlg.close());
  // The same "continue without an account" action, offered where the sign-in service message points to it.
  on('guestBtnDialog', () => { const g = $('guestBtn'); if (g) g.click(); });

  // Never leave a password in a field that is not on screen.
  if (authDlg) authDlg.addEventListener('close', () => { const p = $('authPassword'); if (p) p.value = ''; });

  // Whatever hides the landing page (signing in, continuing as a guest, onboarding) hides it by setting display:none on the
  // overlay. A dialog left open would keep the whole page inert, so close both when that happens.
  new MutationObserver(() => {
    if (overlay.style.display === 'none') [authDlg, aboutDlg].forEach(d => { if (d && d.open) d.close(); });
    else fit();
  }).observe(overlay, { attributes: true, attributeFilter: ['style'] });

  window.gradacusLanding = { openAuth, fit };
})();
