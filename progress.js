/* ======================================================================
   Gradacus: individual progress recognition, DOM layer (Cycle 4).

   Loaded BEFORE dashboard.js, onboarding.js and app.js. Decisions come from progress-core.js (pure, tested).

   Hooks:
     gradacusProgress.afterChange()      called by saveState() (app.js) after any edit to the student's records
     gradacusProgress.beginSession(kind) once per sign-in / guest start (called from dashboard.js startSession)
     gradacusProgress.render(facts)      at the end of dbRender(): the "Your Progress, Your Pace" section

   Stored: state.progress = { seen: [ids] } only (which achievements were already acknowledged), inside the
   existing state document. Nothing else is written; the section itself is derived from real records.
   ====================================================================== */
(function () {
  'use strict';
  const Core = window.GradacusProgressCore;
  if (!Core) { console.error('progress-core.js did not load; progress recognition is disabled.'); return; }

  const $ = id => document.getElementById(id);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const prefs = () => window.gradacusPrefs;
  const recognitionOn = () => !prefs() || prefs().get('recognition') !== 'off';

  let session = { kind: 'regular', fp: null };
  let queued = false, busy = false;

  const facts = () => (typeof window.gradacusFacts === 'function' ? window.gradacusFacts() : null);
  // A cheap fingerprint of the student's records: if it differs from the session's start, they changed something.
  function fingerprint(f) {
    const n = Core.normaliseFacts(f);
    return [n.gradedCount, n.courseRows, n.deadlines.total, n.deadlines.completed, n.plannedSemesters.reduce((a, s) => a + s.total, 0)].join('|');
  }

  function beginSession(kind) {
    session = { kind: kind || 'regular', fp: null };
    const f = facts();
    if (f) session.fp = fingerprint(f);
  }

  function run() {
    queued = false;
    if (busy) return;
    // Only for a student whose records are really loaded (a failed load must never write anything).
    const ready = typeof state !== 'undefined' && state && typeof stateLoaded !== 'undefined' && stateLoaded && (isGuest || currentUser);
    if (!ready) return;
    const f = facts();
    if (!f) return;
    const returned = (session.kind === 'returning' || session.kind === 'inactive') && session.fp !== null && fingerprint(f) !== session.fp;
    const r = Core.detect(f, state.progress, { returned });
    if (!r.changed) return;
    busy = true;
    try {
      state.progress = r.progress;
      if (typeof saveState === 'function') saveState();
      // Recognition is shown only when something genuinely just happened (never for the silent first look),
      // and only if the student has not turned it off.
      if (!r.baseline && r.toast && recognitionOn() && typeof showToast === 'function') showToast(r.toast);
      if (window.dbRender) window.dbRender();
    } finally { busy = false; }
  }

  function afterChange() {
    if (queued) return;
    queued = true;
    setTimeout(run, 0);    // after the edit that triggered the save has finished
  }

  /* ---------- the dashboard section ---------- */
  function render(f) {
    const el = $('dbPace');
    if (!el) return;
    if (!recognitionOn()) { el.hidden = true; el.innerHTML = ''; return; }
    const fact = f || {};
    const gs = Core.groups(fact, typeof state !== 'undefined' && state ? state.progress : null);
    const snap = Core.snapshot(fact);
    const recent = Array.isArray(fact.recentCompleted) ? fact.recentCompleted.slice(0, 3) : [];
    const nowMs = Date.now();
    // Cycle 7: 'Today' and 'Yesterday' read more like a person than a bare date.
    const when = iso => {
      const d = new Date(iso);
      if (isNaN(d)) return '';
      return Core.dayLabel(+d, nowMs) || (prefs() ? prefs().date(d) : d.toDateString());
    };
    const hasAny = gs.length > 0 || recent.length > 0;
    const body = [];
    const lead = Core.lead(fact.name, hasAny);
    if (lead) body.push(`<p class="pace-lead">${esc(lead)}</p>`);
    if (gs.length) body.push('<div class="pace-groups">' + gs.map(g => `<div class="pace-group"><h4>${esc(g.label)}</h4><ul>${g.items.map(i => `<li>${esc(i.label)}</li>`).join('')}</ul></div>`).join('') + '</div>');
    if (recent.length) body.push(`<div class="pace-recent"><h4>Recently completed</h4><ul>${recent.map(r => `<li><span>${esc(r.title)}${r.course ? ' \u00b7 ' + esc(r.course) : ''}</span><time datetime="${esc(r.completedAt)}">${esc(when(r.completedAt))}</time></li>`).join('')}</ul></div>`);
    if (snap.length) body.push(`<p class="pace-snap">${snap.map(esc).join(' \u00b7 ')}</p>`);
    if (!body.length) body.push(`<p class="pace-empty">${fact.name ? esc(fact.name) + ', your' : 'Your'} milestones will appear here as you use Gradacus, at whatever pace suits you. There is no schedule to keep.</p>`);
    el.innerHTML = `<div class="pace-head"><h3 id="dbPaceTitle">Your Progress, Your Pace</h3><button type="button" class="text-link" id="dbPaceHide" aria-label="Hide the Your Progress, Your Pace section">Hide</button></div>${body.join('')}`;
    el.setAttribute('aria-labelledby', 'dbPaceTitle');
    el.hidden = false;
  }

  document.addEventListener('click', e => {
    if (!e.target.closest('#dbPaceHide')) return;
    if (prefs()) prefs().set('recognition', 'off');
    if (typeof showToast === 'function') showToast('Progress recognition is hidden. You can turn it back on in Settings.');
    const h = $('dbHeadTitle'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  });

  window.gradacusProgress = { afterChange, beginSession, render };
})();
