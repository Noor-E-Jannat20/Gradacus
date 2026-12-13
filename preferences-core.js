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
    return out;
  }

  // Every preference with its default filled in.
  function resolve(raw) {
    return Object.assign({}, DEFAULTS, sanitize(raw));
  }

  // Pure update: returns the next sparse object. An invalid key/value leaves the preferences unchanged.
  function withPref(raw, key, value) {
    const next = sanitize(raw);
    if (!isValid(key, value)) return next;
    if (value === DEFAULTS[key]) delete next[key]; else next[key] = value;
    return next;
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

  root.GradacusPrefsCore = { DEFAULTS, OPTIONS, KEYS, isValid, sanitize, resolve, withPref, formatDate, formatTime, MONTHS, WEEKDAYS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
