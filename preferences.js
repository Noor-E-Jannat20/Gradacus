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
  }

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
    if (!Object.prototype.hasOwnProperty.call(Core.OPTIONS, key)) return false;
    let value = t.type === 'checkbox' ? (t.checked ? 'on' : 'off') : t.value;
    if (key === 'inAppDays') value = parseInt(value, 10);
    set(key, value);
    return true;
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
      ${radios('greeting', 'Greeting style', '', [
        { value: 'warm', label: 'Warm and Conversational', note: `Good morning, ${nm}. Ready for a new day?` },
        { value: 'simple', label: 'Simple and Professional', note: `Good morning, ${nm}. Your academic overview is ready.` }
      ], p.greeting)}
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
      ${o.remindersHtml || ''}
      <fieldset class="px-group"><legend>Progress recognition</legend>
        <label class="px-check"><input type="checkbox" name="px-recognition"${p.recognition === 'on' ? ' checked' : ''}>
          <span class="px-opt-body"><b>Show progress recognition</b><small>Occasional encouraging notes, and the \u201cYour Progress, Your Pace\u201d section on the Dashboard. Based only on what you record. Never compared with anyone.</small></span></label>
      </fieldset>
      <div class="px-reset"><button type="button" class="btn small ghost" data-px-reset>Reset preferences to defaults</button>
        <p class="px-hint" id="px-reset-hint">Restores the choices above. Your courses, grades, deadlines and your email reminder on/off choice are not changed.</p></div>
    </section>`;
  }

  window.gradacusPrefs = { get, all, set, handle, reset, apply, reduced, scrollBehavior, date, time, sectionHtml, defaults: Core.DEFAULTS };
})();
