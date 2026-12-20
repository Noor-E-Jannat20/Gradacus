/* ======================================================================
   Gradacus: personal preferences, DOM layer (Cycle 4).

   Loaded BEFORE dashboard.js, onboarding.js and app.js. Pure rules (defaults, validation, date/time
   formatting) live in preferences-core.js. This file:
     - reads / writes state.prefs (the app's existing state object, which already syncs for accounts and
       lives in localStorage for guests), then calls saveState() like every other edit;
     - applies the visual choices as attributes on <html> (data-density / data-motion / data-text), which
       styles.css reads; nothing else in the app's data is touched;
     - renders the "Your Gradacus Experience" section of the Settings dialog (app.js supplies the reminder
       controls, which already live in state.deadlines.prefs, so nothing is stored twice).

   Cycle 13: also applies the dashboard layout (which sections show, and in what order) from state.prefs.dashboard to
   the sections inside #dbSections, and renders its controls in the same Settings section.

   Hooks used by app.js:
     gradacusPrefs.apply()            after state is loaded / replaced (also when it resets to a fresh state: defaults)
     gradacusPrefs.get(key)           resolved value
     gradacusPrefs.date(d, opts) / .time(d)   display formatting only
     gradacusPrefs.sectionHtml(opts)  / .handle(target) / .reset(extra)   Settings dialog
     gradacusPrefs.scrollBehavior()   'auto' when motion is reduced (for scrollTo / scrollIntoView)
   ====================================================================== */
(function () {
  'use strict';
  const Core = window.GradacusPrefsCore;
  if (!Core) { console.error('preferences-core.js did not load; personal preferences are disabled.'); return; }

  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hasState = () => typeof state !== 'undefined' && !!state;
  const mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function all() { return Core.resolve(hasState() ? state.prefs : null); }
  function get(key) { return all()[key]; }

  // Motion is reduced when the student chose it here OR their device asks for it. "Standard" never overrides the device.
  function reduced() { return get('motion') === 'reduced' || !!(mql && mql.matches); }
  function scrollBehavior() { return reduced() ? 'auto' : 'smooth'; }

  /* ---------- apply ---------- */
  function apply() {
    const p = all(), el = document.documentElement;
    const put = (attr, key) => { if (p[key] === Core.DEFAULTS[key]) el.removeAttribute(attr); else el.setAttribute(attr, p[key]); };
    put('data-density', 'density');
    put('data-motion', 'motion');
    put('data-text', 'textSize');
    applyDashboard();
  }

  /* ---------- dashboard layout ---------- */
  // Each configurable section is an element inside #dbSections carrying data-dsec="<id>". Reordering moves the real
  // elements (so reading and Tab order always match what is seen) and only when the order actually differs, so a
  // redraw never disturbs focus. Hidden sections get the `hidden` attribute (removed from view and from assistive tech).
  function applyDashboard() {
    const box = document.getElementById('dbSections');
    if (!box) return;
    const prefs = hasState() ? state.prefs : null;
    const r = Core.resolveDashboard(prefs), lay = Core.layoutRows(prefs);
    const els = {};
    Array.prototype.forEach.call(box.children, el => { if (el.dataset && el.dataset.dsec) els[el.dataset.dsec] = el; });
    const current = Array.prototype.map.call(box.children, el => el.dataset && el.dataset.dsec).filter(Boolean);
    if (current.join() !== r.order.join()) r.order.forEach(id => { if (els[id]) box.appendChild(els[id]); });
    r.order.forEach(id => {
      const el = els[id]; if (!el) return;
      const hide = r.hidden.indexOf(id) !== -1;
      if (el.hidden !== hide) el.hidden = hide;
      if (hide) el.removeAttribute('data-span'); else el.setAttribute('data-span', lay.span[id] || 'full');
    });
    // The way back to the controls says plainly when something is hidden, so a hidden section is never a mystery.
    const link = document.getElementById('dbCustomise');
    if (link) {
      const n = r.hidden.length;
      const text = n ? 'Customise this page (' + n + (n === 1 ? ' section hidden)' : ' sections hidden)') : 'Customise this page';
      if (link.textContent !== text) link.textContent = text;
    }
  }

  function setPrefs(next) {
    if (Object.keys(next).length) state.prefs = next; else delete state.prefs;
    apply();
    if (typeof saveState === 'function') saveState();
  }
  function dashboardChange(fn) { if (!hasState()) return false; setPrefs(fn(state.prefs)); return true; }

  /* ---------- change ---------- */
  function set(key, value) {
    if (!hasState() || !Core.isValid(key, value)) return false;
    const next = Core.withPref(state.prefs, key, value);
    if (Object.keys(next).length) state.prefs = next; else delete state.prefs;
    apply();
    if (typeof saveState === 'function') saveState();
    // Everything that shows dates, the greeting, notifications or recognition redraws from the new choice.
    if (window.dlRender) window.dlRender();
    return true;
  }

  // Settings-dialog controls carry name="px-<key>". Returns true when the event was one of ours.
  function handle(t) {
    if (!t || !t.name || t.name.indexOf('px-') !== 0) return false;
    const key = t.name.slice(3);
    if (key === 'arrangement') { dashboardChange(p => Core.applyArrangement(p, t.value)); announce('Dashboard order set.'); refreshDashboardGroup(['[name="px-arrangement"]:checked']); return true; }
    if (key.indexOf('show-') === 0) {
      const id = key.slice(5), label = (Core.SECTIONS.filter(x => x.id === id)[0] || {}).label || 'Section';
      dashboardChange(p => Core.setSectionVisible(p, id, !!t.checked));
      const shown = Core.resolveDashboard(state.prefs).hidden.indexOf(id) === -1;
      announce(label + (shown ? ' is shown on your Dashboard.' : ' is hidden from your Dashboard.')); refreshDashboardGroup(['[name="px-show-' + id + '"]']);
      return true;
    }
    if (!Object.prototype.hasOwnProperty.call(Core.OPTIONS, key)) return false;
    let value = t.type === 'checkbox' ? (t.checked ? 'on' : 'off') : t.value;
    if (key === 'inAppDays') value = parseInt(value, 10);
    set(key, value);
    return true;
  }

  // Buttons in the Settings dialog: move a section, restore the default arrangement, change the display name.
  function handleClick(t) {
    if (!t || !t.dataset) return false;
    if (t.dataset.pxMove) {
      const id = t.dataset.pxMove, dir = parseInt(t.dataset.dir, 10);
      if (t.disabled) return true;
      const label = (Core.SECTIONS.filter(x => x.id === id)[0] || {}).label || 'Section';
      dashboardChange(p => Core.moveSection(p, id, dir));
      const pos = Core.resolveDashboard(state.prefs).order.indexOf(id) + 1;
      announce(label + ' moved to position ' + pos + ' of ' + Core.SECTIONS.length + '.');
      refreshDashboardGroup(['[data-px-move="' + id + '"][data-dir="' + dir + '"]', '[data-px-move="' + id + '"][data-dir="' + (-dir) + '"]']);
      return true;
    }
    if (t.dataset.pxDashReset !== undefined) {
      dashboardChange(Core.resetDashboard);
      announce('Dashboard arrangement restored to the default.'); refreshDashboardGroup(['[data-px-dash-reset]', '[name="px-arrangement"]:checked']);
      return true;
    }
    if (t.dataset.pxName !== undefined) {
      if (typeof window.dlCloseModal === 'function') window.dlCloseModal();
      if (window.gradacusProfile && window.gradacusProfile.openProfile) window.gradacusProfile.openProfile();
      return true;
    }
    return false;
  }

  // Back to defaults. `extra` lets app.js reset the reminder choices that live in state.deadlines.prefs.
  function reset(extra) {
    if (!hasState()) return;
    delete state.prefs;
    if (typeof extra === 'function') extra();
    apply();
    if (typeof saveState === 'function') saveState();
    if (window.dlRender) window.dlRender();
  }

  /* ---------- display formatting (display only; stored values are never touched) ---------- */
  const date = (d, opts) => Core.formatDate(d, get('dateFormat'), opts);
  const time = d => Core.formatTime(d, get('timeFormat'));

  /* ---------- Settings dialog section ---------- */
  function radios(key, legend, hint, options, cur) {
    const hid = 'px-' + key + '-hint';
    return `<fieldset class="px-group"${hint ? ` aria-describedby="${hid}"` : ''}><legend>${esc(legend)}</legend>${hint ? `<p class="px-hint" id="${hid}">${esc(hint)}</p>` : ''}
      <div class="px-opts">${options.map(o => `<label class="px-opt"><input type="radio" name="px-${key}" value="${esc(o.value)}"${cur === o.value ? ' checked' : ''}>
        <span class="px-opt-body"><b>${esc(o.label)}</b>${o.note ? `<small>${esc(o.note)}</small>` : ''}</span></label>`).join('')}</div></fieldset>`;
  }

  /* ---------- the Dashboard layout group (Cycle 13) ---------- */
  // The live region sits OUTSIDE the redrawn group so it exists before its text changes (screen readers announce changes, not new elements).
  function announce(text) {
    const el = document.getElementById('px-dash-live');
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 40);
  }

  // A small picture of the dashboard's rows, drawn from the same layoutRows() the real page uses.
  function previewHtml(prefs) {
    const lab = id => esc((Core.SECTIONS.filter(x => x.id === id)[0] || {}).label || id);
    const rows = Core.layoutRows(prefs).rows;
    return `<div class="px-prev" aria-hidden="true"><div class="px-prev-hero">Greeting</div>${rows.map(r =>
      `<div class="px-prev-row ${r.span === 'pair' ? 'pair' : ''}">${r.ids.map(id => `<div class="px-prev-box">${lab(id)}</div>`).join('')}</div>`).join('')}<div class="px-prev-pace">Your Progress, Your Pace</div></div>`;
  }

  function dashboardGroupHtml() {
    const prefs = hasState() ? state.prefs : null;
    const r = Core.resolveDashboard(prefs), cur = Core.arrangementOf(prefs), n = Core.SECTIONS.length;
    const byId = id => Core.SECTIONS.filter(x => x.id === id)[0];
    const items = r.order.map((id, i) => {
      const sec = byId(id), shown = r.hidden.indexOf(id) === -1, lastShown = shown && r.visible.length <= 1;
      return `<li class="px-sec"><label class="px-sec-main"><input type="checkbox" name="px-show-${id}"${shown ? ' checked' : ''}${lastShown ? ' disabled aria-describedby="px-last-hint"' : ''}>
          <span class="px-opt-body"><b>${esc(sec.label)}</b><small>${esc(sec.note)}</small></span></label>
        <span class="px-sec-move"><button type="button" class="px-mv" data-px-move="${id}" data-dir="-1"${i === 0 ? ' disabled' : ''} aria-label="Move ${esc(sec.label)} up, currently position ${i + 1} of ${n}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></button>
        <button type="button" class="px-mv" data-px-move="${id}" data-dir="1"${i === n - 1 ? ' disabled' : ''} aria-label="Move ${esc(sec.label)} down, currently position ${i + 1} of ${n}"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button></span></li>`;
    }).join('');
    const arr = Core.ARRANGEMENTS.map(a => `<label class="px-opt"><input type="radio" name="px-arrangement" value="${a.id}"${cur === a.id ? ' checked' : ''}>
        <span class="px-opt-body"><b>${esc(a.label)}</b><small>${esc(a.note)}</small></span></label>`).join('');
    return `<fieldset class="px-group" id="pxDash" aria-describedby="px-dash-hint"><legend>Dashboard layout</legend>
      <p class="px-hint" id="px-dash-hint">Choose which sections your Dashboard shows and the order they appear in. Hiding a section only hides it from view. Your records are not changed, and the greeting, any notices about your deadlines or records, and Settings always stay.</p>
      <div class="px-opts px-arr" role="radiogroup" aria-label="Dashboard order">${arr}</div>
      ${cur === 'custom' ? '<p class="px-hint">You have arranged the sections yourself. Choosing an order above replaces it.</p>' : ''}
      <ol class="px-secs" aria-label="Dashboard sections, in the order shown">${items}</ol>
      ${r.visible.length <= 1 ? '<p class="px-hint" id="px-last-hint">At least one section stays visible.</p>' : ''}
      <p class="px-prev-cap">Preview of your Dashboard</p>${previewHtml(prefs)}
      <div class="px-dash-actions"><button type="button" class="btn small ghost" data-px-dash-reset${Core.isDefaultDashboard(prefs) ? ' disabled' : ''}>Restore default arrangement</button></div>
    </fieldset>`;
  }

  // Redraw only the layout group (so the rest of the open dialog, and its scroll position, are left alone), then put
  // focus back on the control the student was using.
  // `candidates` is an ordered list of selectors; the first that exists and is enabled gets focus.
  function refreshDashboardGroup(candidates) {
    const old = document.getElementById('pxDash');
    if (!old) return;
    const t = document.createElement('div'); t.innerHTML = dashboardGroupHtml();
    old.replaceWith(t.firstElementChild);
    const list = Array.isArray(candidates) ? candidates : [candidates];
    for (let i = 0; i < list.length; i++) {
      const el = list[i] && document.querySelector('#pxDash ' + list[i]);
      if (el && !el.disabled) { el.focus({ preventScroll: true }); return; }
    }
  }

  // opts: { name, guest, remindersHtml }
  function sectionHtml(opts) {
    const o = opts || {}, p = all(), nm = (o.name || '').trim() || 'Name';
    const now = new Date(2026, 11, 13, 21, 5);   // a fixed sample, only to show what each format looks like
    const sample = f => Core.formatDate(now, f, { now, year: 'always' });
    const dateOpts = ['mdy', 'dmy', 'iso'].map(f => `<option value="${f}"${p.dateFormat === f ? ' selected' : ''}>${esc(f === 'iso' ? sample('iso') : Core.formatDate(now, f, { now, year: 'always' }))}</option>`).join('');
    return `<section class="px-section" aria-labelledby="pxTitle">
      <h3 id="pxTitle">Your Gradacus Experience</h3>
      <p class="px-intro">Make Gradacus feel more comfortable and personal. Adjust your preferences whenever you like.</p>
      <p class="px-where">${o.guest ? 'These preferences are saved on this device only.' : 'These preferences are saved to your account and follow you to other devices.'}</p>
      <h4 class="px-cluster">Greeting</h4>
      <div class="px-group px-name"><p class="px-name-line"><span class="px-name-k">Display name</span> <b>${o.name && o.name.trim() ? esc(o.name.trim()) : 'Not set yet'}</b></p>
        <p class="px-hint" id="px-name-hint">Your greeting uses this name. It is part of your profile, so you change it there.</p>
        <button type="button" class="btn small ghost" data-px-name aria-describedby="px-name-hint">${o.name && o.name.trim() ? 'Change display name' : 'Set display name'}</button></div>
      ${radios('greeting', 'Greeting style', '', [
        { value: 'warm', label: 'Warm and Conversational', note: `Good morning, ${nm}. Ready for a new day?` },
        { value: 'simple', label: 'Simple and Professional', note: `Good morning, ${nm}. Your academic overview is ready.` }
      ], p.greeting)}
      <h4 class="px-cluster">Dashboard</h4>
      ${dashboardGroupHtml()}
      <p class="sr-only" id="px-dash-live" role="status" aria-live="polite"></p>
      <h4 class="px-cluster">Comfort and display</h4>
      ${radios('density', 'Information density', '', [
        { value: 'comfortable', label: 'Comfortable Spacing', note: 'More breathing room and relaxed card spacing.' },
        { value: 'compact', label: 'Compact Layout', note: 'Tighter spacing so more fits on screen. Text stays easy to read.' }
      ], p.density)}
      ${radios('textSize', 'Text size', '', [
        { value: 'standard', label: 'Standard' },
        { value: 'larger', label: 'Larger', note: 'Makes text bigger throughout Gradacus.' }
      ], p.textSize)}
      ${radios('motion', 'Motion', 'Gradacus always follows your device\u2019s reduced-motion setting, even when this is on Standard.', [
        { value: 'standard', label: 'Standard Motion' },
        { value: 'reduced', label: 'Reduced Motion', note: 'Turns off animated transitions and smooth scrolling.' }
      ], p.motion)}
      <fieldset class="px-group"><legend>Dates and times</legend>
        <p class="px-hint" id="px-dt-hint">This changes how dates and times are shown. The dates and times you have saved are not changed.</p>
        <div class="px-row">
          <div class="field"><label for="px-dateFormat">Date format</label><select id="px-dateFormat" name="px-dateFormat" aria-describedby="px-dt-hint">${dateOpts}</select></div>
          <div class="field"><label for="px-timeFormat">Time format</label><select id="px-timeFormat" name="px-timeFormat" aria-describedby="px-dt-hint">
            <option value="12h"${p.timeFormat === '12h' ? ' selected' : ''}>12-hour (9:05 PM)</option>
            <option value="24h"${p.timeFormat === '24h' ? ' selected' : ''}>24-hour (21:05)</option></select></div>
        </div>
      </fieldset>
      <h4 class="px-cluster">Reminders and recognition</h4>
      ${o.remindersHtml || ''}
      <fieldset class="px-group"><legend>Progress recognition</legend>
        <label class="px-check"><input type="checkbox" name="px-recognition"${p.recognition === 'on' ? ' checked' : ''}>
          <span class="px-opt-body"><b>Show progress recognition</b><small>Occasional encouraging notes, and the \u201cYour Progress, Your Pace\u201d section on the Dashboard. Based only on what you record. Never compared with anyone.</small></span></label>
      </fieldset>
      <div class="px-reset"><button type="button" class="btn small ghost" data-px-reset>Reset preferences to defaults</button>
        <p class="px-hint" id="px-reset-hint">Restores every choice on this screen, including your dashboard layout. Your courses, grades, deadlines and your email reminder on/off choice are not changed.</p></div>
    </section>`;
  }

  window.gradacusPrefs = { get, all, set, handle, handleClick, reset, apply, reduced, scrollBehavior, date, time, sectionHtml, defaults: Core.DEFAULTS };
})();
