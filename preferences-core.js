/* ======================================================================
   Gradacus: personal preferences, pure logic (Cycle 4).

   No DOM and no storage in this file, so it can be loaded as a classic <script> in the browser
   (window.GradacusPrefsCore) and imported by the unit tests (src/preferences-core.test.js).

   Storage model (no new database, no new collection):
     state.prefs = { ...only the choices that differ from the default... }
   lives inside the existing per-user state document (Firestore users/{uid}.data) or the guest copy in
   localStorage, so it syncs, restores and resets exactly like the rest of the student's records.
   An absent key means "default". Reset = delete state.prefs.

   The reminder choices (email on/off, default reminder times, "urgent" window) are NOT duplicated here:
   they already live in state.deadlines.prefs, which the reminder service reads. The Settings screen simply
   shows them in the same place as the new choices.

   Cycle 13 adds ONE more sparse key to the same object, `dashboard` = { order?, hidden? }, for which dashboard
   sections are shown and in what order (see SECTIONS below). Same storage, same reset, same sync as above.

   Display formats only change how a stored date or time is SHOWN. Nothing in this file reads or writes the
   stored values (deadline `due` strings, completedAt, grades, credits).
   ====================================================================== */
(function (root) {
  'use strict';

  const DEFAULTS = Object.freeze({
    greeting: 'warm',          // 'warm' | 'simple'
    density: 'comfortable',    // 'comfortable' | 'compact'
    motion: 'standard',        // 'standard' | 'reduced'
    textSize: 'standard',      // 'standard' | 'larger'
    dateFormat: 'mdy',         // 'mdy' Dec 13 | 'dmy' 13 Dec | 'iso' 2026-12-13   (mdy is how Gradacus always showed dates)
    timeFormat: '12h',         // '12h' 9:05 PM | '24h' 21:05
    inAppDays: 7,              // Notifications panel: list deadlines due within N days (0 = no upcoming alerts)
    recognition: 'on'          // 'on' | 'off'  (progress recognition messages + "Your Progress, Your Pace")
  });

  const OPTIONS = Object.freeze({
    greeting: ['warm', 'simple'],
    density: ['comfortable', 'compact'],
    motion: ['standard', 'reduced'],
    textSize: ['standard', 'larger'],
    dateFormat: ['mdy', 'dmy', 'iso'],
    timeFormat: ['12h', '24h'],
    inAppDays: [0, 3, 7, 14],
    recognition: ['on', 'off']
  });

  const KEYS = Object.keys(DEFAULTS);

  function isValid(key, value) {
    return Object.prototype.hasOwnProperty.call(OPTIONS, key) && OPTIONS[key].indexOf(value) !== -1;
  }

  // Anything stored is untrusted (old versions, hand-edited, another app): keep only known keys with known
  // values that differ from the default. Returns a fresh sparse object (possibly empty).
  function sanitize(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    KEYS.forEach(k => {
      if (!(k in raw)) return;
      let v = raw[k];
      if (k === 'inAppDays' && typeof v === 'string' && /^\d+$/.test(v)) v = parseInt(v, 10);
      if (isValid(k, v) && v !== DEFAULTS[k]) out[k] = v;
    });
    const dash = sanitizeDashboard(raw.dashboard);
    if (dash) out.dashboard = dash;
    return out;
  }

  // Every preference with its default filled in.
  function resolve(raw) {
    const clean = sanitize(raw);
    delete clean.dashboard;          // the layout has its own resolver (resolveDashboard); this stays the scalar preferences only
    return Object.assign({}, DEFAULTS, clean);
  }

  // Pure update: returns the next sparse object. An invalid key/value leaves the preferences unchanged.
  function withPref(raw, key, value) {
    const next = sanitize(raw);
    if (!isValid(key, value)) return next;
    if (value === DEFAULTS[key]) delete next[key]; else next[key] = value;
    return next;
  }

  /* ---------- dashboard layout (Cycle 13) ----------
     Only the sections listed here can be moved or hidden. The greeting and its contextual notice, the profile
     invitation and “Your Progress, Your Pace” are not listed on purpose: the first two carry practical notices
     (overdue deadlines, unfinished records), and the last already has its own switch (`recognition`), so it is not
     controlled twice. Account, sync-status and Settings controls are not part of the dashboard page at all.

     size: 'full' sections use the whole row; 'half' sections sit in pairs. A half section with no partner next to it
     (because of a hidden or full neighbour) is widened to a full row, so no row is ever left half empty. */
  const SECTIONS = Object.freeze([
    { id: 'standing',  label: 'Cumulative CGPA',    note: 'Your CGPA and your direction.',                        size: 'full' },
    { id: 'progress',  label: 'Academic progress',  note: 'Credits earned toward your degree.',                   size: 'full' },
    { id: 'metrics',   label: 'Credit summary',     note: 'Completed and remaining credits, courses, semester.',  size: 'full' },
    { id: 'semester',  label: 'Current semester',   note: 'The courses in your current semester.',                size: 'half' },
    { id: 'deadlines', label: 'Upcoming deadlines', note: 'The next deadlines that are still open.',              size: 'half' },
    { id: 'grades',    label: 'Grade overview',     note: 'How your recorded grades are spread.',                 size: 'half' },
    { id: 'quick',     label: 'Quick access',       note: 'Shortcuts to common actions.',                         size: 'half' }
  ]);
  const SECTION_IDS = Object.freeze(SECTIONS.map(s => s.id));
  const SECTION_BY_ID = Object.freeze(SECTIONS.reduce((m, s) => { m[s.id] = s; return m; }, {}));
  const DEFAULT_ORDER = SECTION_IDS;

  // Three ready-made orders (a shortcut that only writes `order`; there is no separate stored “preset”).
  const ARRANGEMENTS = Object.freeze([
    { id: 'balanced', label: 'Balanced',       note: 'The standard Gradacus order.',                     order: DEFAULT_ORDER },
    { id: 'results',  label: 'Results first',  note: 'Grades sit beside your CGPA and progress.',        order: ['standing', 'progress', 'metrics', 'grades', 'semester', 'deadlines', 'quick'] },
    { id: 'planning', label: 'Planning first', note: 'Deadlines and your semester come first.',          order: ['deadlines', 'semester', 'standing', 'progress', 'metrics', 'grades', 'quick'] }
  ]);

  const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

  // Untrusted input -> a sparse { order?, hidden? } or null. Unknown ids and duplicates are dropped, missing sections are
  // appended in their default order (so a list from an older or newer version still gives every section exactly once), and
  // hiding every section is not allowed (the whole hidden list is then ignored).
  function sanitizeDashboard(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    if (Array.isArray(raw.order)) {
      const seen = {}, order = [];
      raw.order.forEach(id => { if (typeof id === 'string' && SECTION_BY_ID[id] && !seen[id]) { seen[id] = true; order.push(id); } });
      DEFAULT_ORDER.forEach(id => { if (!seen[id]) order.push(id); });
      if (!sameList(order, DEFAULT_ORDER)) out.order = order;
    }
    if (Array.isArray(raw.hidden)) {
      const set = {};
      raw.hidden.forEach(id => { if (typeof id === 'string' && SECTION_BY_ID[id]) set[id] = true; });
      const hidden = DEFAULT_ORDER.filter(id => set[id]);
      if (hidden.length && hidden.length < SECTIONS.length) out.hidden = hidden;
    }
    return Object.keys(out).length ? out : null;
  }

  // Everything filled in: { order: [all ids], hidden: [ids], visible: [ids in display order] }.
  function resolveDashboard(rawPrefs) {
    const d = sanitizeDashboard(rawPrefs && typeof rawPrefs === 'object' ? rawPrefs.dashboard : null) || {};
    const order = d.order ? d.order.slice() : DEFAULT_ORDER.slice();
    const hidden = d.hidden ? d.hidden.slice() : [];
    return { order, hidden, visible: order.filter(id => hidden.indexOf(id) === -1) };
  }

  // Pure updates. Each returns the next sparse preferences object (never mutates its input). A request that would
  // produce an invalid layout returns the preferences unchanged.
  function withDashboard(rawPrefs, dash) {
    const next = sanitize(rawPrefs);
    const d = sanitizeDashboard(dash);
    if (d) next.dashboard = d; else delete next.dashboard;
    return next;
  }
  function moveSection(rawPrefs, id, delta) {
    const r = resolveDashboard(rawPrefs);
    const i = r.order.indexOf(id), j = i + (delta < 0 ? -1 : 1);
    if (i === -1 || j < 0 || j >= r.order.length || (delta !== -1 && delta !== 1)) return sanitize(rawPrefs);
    const order = r.order.slice(); order[i] = order[j]; order[j] = id;
    return withDashboard(rawPrefs, { order, hidden: r.hidden });
  }
  function setSectionVisible(rawPrefs, id, visible) {
    const r = resolveDashboard(rawPrefs);
    if (!SECTION_BY_ID[id]) return sanitize(rawPrefs);
    const isHidden = r.hidden.indexOf(id) !== -1;
    if (visible === !isHidden) return sanitize(rawPrefs);
    if (!visible && r.visible.length <= 1) return sanitize(rawPrefs);           // the last visible section stays
    const hidden = visible ? r.hidden.filter(x => x !== id) : r.hidden.concat(id);
    return withDashboard(rawPrefs, { order: r.order, hidden });
  }
  function applyArrangement(rawPrefs, arrangementId) {
    const a = ARRANGEMENTS.filter(x => x.id === arrangementId)[0];
    if (!a) return sanitize(rawPrefs);
    return withDashboard(rawPrefs, { order: a.order, hidden: resolveDashboard(rawPrefs).hidden });
  }
  function resetDashboard(rawPrefs) { const next = sanitize(rawPrefs); delete next.dashboard; return next; }
  function isDefaultDashboard(rawPrefs) { return !sanitizeDashboard(rawPrefs && rawPrefs.dashboard); }
  // 'balanced' | 'results' | 'planning' | 'custom' (by order only; hiding a section does not make an order custom)
  function arrangementOf(rawPrefs) {
    const o = resolveDashboard(rawPrefs).order;
    const a = ARRANGEMENTS.filter(x => sameList(x.order, o))[0];
    return a ? a.id : 'custom';
  }

  // The rows the dashboard (and the Settings preview) draw: consecutive visible half sections pair up; a half section
  // without a partner is widened. Returns [{ ids: [..], span: 'full' | 'pair' }] and a per-id span map.
  function layoutRows(rawPrefs) {
    const v = resolveDashboard(rawPrefs).visible, rows = [], span = {};
    for (let i = 0; i < v.length; i++) {
      const cur = v[i], nxt = v[i + 1];
      if (SECTION_BY_ID[cur].size === 'half' && nxt && SECTION_BY_ID[nxt].size === 'half') {
        rows.push({ ids: [cur, nxt], span: 'pair' }); span[cur] = span[nxt] = 'half'; i++;
      } else { rows.push({ ids: [cur], span: 'full' }); span[cur] = 'full'; }
    }
    return { rows, span };
  }

  /* ---------- date and time display ---------- */

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const NBSP = '\u00a0';
  const pad = n => String(n).padStart(2, '0');
  const valid = d => d instanceof Date && !isNaN(d.getTime());
  const fmtOf = f => (OPTIONS.dateFormat.indexOf(f) !== -1 ? f : DEFAULTS.dateFormat);

  // opts: { now: Date, weekday: 'long'|'short'|undefined, month: 'short'|'long', year: 'auto'|'always' }
  //  - year 'auto' (default): the year is shown only when it is not the current year (as Gradacus always did);
  //    the ISO style always shows it, because 12-13 on its own is ambiguous.
  function formatDate(d, format, opts) {
    if (!valid(d)) return '';
    const o = opts || {};
    const f = fmtOf(format);
    const now = valid(o.now) ? o.now : new Date();
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    const wd = o.weekday === 'long' ? WEEKDAYS[d.getDay()] : o.weekday === 'short' ? WEEKDAYS[d.getDay()].slice(0, 3) : '';
    const mon = o.month === 'long' ? MONTHS[m] : MONTHS[m].slice(0, 3);
    const showYear = f === 'iso' || o.year === 'always' || (o.year !== 'never' && y !== now.getFullYear());
    let core;
    if (f === 'iso') core = y + '-' + pad(m + 1) + '-' + pad(day);
    else if (f === 'dmy') core = day + ' ' + mon + (showYear ? ' ' + y : '');
    else core = mon + ' ' + day + (showYear ? ', ' + y : '');
    return wd ? wd + ', ' + core : core;
  }

  function formatTime(d, format) {
    if (!valid(d)) return '';
    const h = d.getHours(), m = d.getMinutes();
    if (format === '24h') return pad(h) + ':' + pad(m);
    return ((h % 12) || 12) + ':' + pad(m) + NBSP + (h < 12 ? 'AM' : 'PM');
  }

  root.GradacusPrefsCore = { DEFAULTS, OPTIONS, KEYS, isValid, sanitize, resolve, withPref, formatDate, formatTime, MONTHS, WEEKDAYS,
    SECTIONS, SECTION_IDS, DEFAULT_ORDER, ARRANGEMENTS, sanitizeDashboard, resolveDashboard, withDashboard, moveSection, setSectionVisible,
    applyArrangement, resetDashboard, isDefaultDashboard, arrangementOf, layoutRows };
})(typeof globalThis !== 'undefined' ? globalThis : this);
