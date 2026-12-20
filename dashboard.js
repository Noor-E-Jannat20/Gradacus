/* ======================================================================
   Gradacus: personalised dashboard, rendering (Cycle 2).

   Loaded BEFORE onboarding.js and app.js. It owns only the new, personal parts of the dashboard:
   the greeting block, the single contextual message, the context-aware quick actions. (The Cycle 2
   milestone line is now the "Your Progress, Your Pace" section, progress.js.) All decisions come from dashboard-core.js (pure, unit-tested); the facts it works
   from are collected by dbRender() in app.js from the student's real records.

   Hooks:
     gradacusDashboard.startSession({ isNew })  once per sign-in / guest start (called from onboarding.js prepare)
     gradacusDashboard.render(facts)            at the end of every dbRender()
   Visit history lives in state.activity = { firstDay, lastDay, prevDay } (local calendar days, written at most
   once per day, so a refresh never changes the greeting).
   ====================================================================== */
(function () {
  'use strict';
  const Core = window.GradacusDashboardCore;
  if (!Core) { console.error('dashboard-core.js did not load; the personalised dashboard is disabled.'); return; }

  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function startSession(ctx) {
    if (typeof state === 'undefined' || !state) return;
    const r = Core.touchActivity(state.activity, Core.localDay(new Date()), { isNew: !!(ctx && ctx.isNew) });
    if (!r.activity) return;
    state.activity = r.activity;
    // Progress recognition needs to know whether this session began after a break (Cycle 4).
    if (window.gradacusProgress) window.gradacusProgress.beginSession(Core.visitKind(state.activity, Core.localDay(new Date())));
    if (r.changed && typeof saveState === 'function') saveState();
  }

  function setText(id, text) { const el = $(id); if (el) el.textContent = text; }

  function renderHero(facts, name) {
    const now = new Date();
    const kind = Core.visitKind(typeof state !== 'undefined' && state ? state.activity : null, Core.localDay(now));
    const prefs = window.gradacusPrefs;
    const g = Core.greeting({ name, hour: now.getHours(), kind, style: prefs ? prefs.get('greeting') : 'warm' });
    setText('dbHeadTitle', g.heading);
    setText('dbSupport', g.support);
    const eb = $('dbEyebrow'); if (eb && eb.lastElementChild) eb.lastElementChild.textContent = Core.LABEL;
    setText('dbDesc', Core.DESCRIPTION);

    const box = $('dbMessage');
    if (box) {
      let m = Core.contextMessage(facts, kind);
      // Students who switched progress recognition off get the practical messages only (overdue, approaching, incomplete records).
      if (m && prefs && prefs.get('recognition') === 'off' && (m.id === 'first-time' || m.id === 'completed')) m = null;
      if (!m) { box.hidden = true; box.innerHTML = ''; box.removeAttribute('data-msg'); }
      else {
        const a = m.action;
        box.dataset.msg = m.id;
        box.innerHTML = `<span>${esc(m.text)}</span>` + (a ? `<button type="button" class="text-link" data-goto="${esc(a.goto)}">${esc(a.label)} \u2192</button>` : '');
        box.hidden = false;
      }
    }
  }

  function renderActions(facts) {
    const wrap = $('dbActions');
    if (!wrap) return;
    // These buttons are rebuilt on every render. If one of them has focus, put it back on its twin (Cycle 7).
    const act = document.activeElement;
    const had = act && wrap.contains(act) && act.dataset && act.dataset.ctx ? (act.dataset.dash ? 'dash:' + act.dataset.dash : 'goto:' + act.dataset.goto) : null;
    wrap.querySelectorAll('[data-ctx]').forEach(b => b.remove());
    const extra = Core.contextActions(facts, Core.profileComplete(facts));
    const frag = document.createDocumentFragment();
    extra.forEach(a => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'quick-action';
      b.dataset.ctx = '1';
      if (a.profile) b.dataset.dash = 'profile'; else b.dataset.goto = a.goto;
      b.textContent = a.label;
      frag.appendChild(b);
    });
    wrap.insertBefore(frag, wrap.firstChild);
    if (had) {
      const twin = Array.from(wrap.querySelectorAll('[data-ctx]')).find(b => (b.dataset.dash ? 'dash:' + b.dataset.dash : 'goto:' + b.dataset.goto) === had);
      if (twin) twin.focus({ preventScroll: true });
    }
  }

  function render(facts) {
    const f = facts || {};
    renderHero(f, f.name || '');
    renderActions(f);
  }

  // "Complete Academic Profile" opens the existing profile editor (no second settings screen).
  const page = $('page-dashboard');
  // "Customise this page" opens the one Settings dialog, where the dashboard layout lives (no second settings screen).
  if (page) page.addEventListener('click', e => {
    if (e.target.closest('[data-customise]') && typeof window.dlOpenSettings === 'function') { e.preventDefault(); window.dlOpenSettings(); }
  });
  if (page) page.addEventListener('click', e => {
    const b = e.target.closest('[data-dash="profile"]');
    if (!b) return;
    e.preventDefault();
    if (window.gradacusProfile && window.gradacusProfile.openProfile) window.gradacusProfile.openProfile();
  });

  window.gradacusDashboard = { startSession, render };
})();
