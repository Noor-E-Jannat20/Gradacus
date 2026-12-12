/* ======================================================================
   Gradacus: personal academic profile, pure logic.

   No DOM and no storage in this file, so it can be loaded as a classic <script> in the
   browser (window.GradacusProfileCore) and imported by the unit tests (src/profile-core.test.js).

   Where profile data lives (no new database, no schema change):
     - preferred name, interests, graduation year, goals, onboarding status
         -> state.profile       (stored inside the existing per-user state document / guest localStorage)
     - degree program           -> state.program (+ state.planner.program), the fields the app already uses
     - current semester         -> state.planner.currentSemester, the field the roadmap already uses
   Firestore rules already restrict users/{uid} to its owner, so the profile is private to its owner.
   ====================================================================== */
(function (root) {
  'use strict';

  const PROGRAMS = [
    { value: '136', planner: 'CSE', short: 'CSE', name: 'Computer Science & Engineering', credits: 136 },
    { value: '124', planner: 'CS',  short: 'CS',  name: 'Computer Science',               credits: 124 }
  ];
  const LIMITS = { name: 40, interests: 120, goals: 280, semesterMax: 20, gradYearSpan: 10, interestsShown: 12 };
  const STATUS = { PENDING: 'pending', DONE: 'done', SKIPPED: 'skipped', DISMISSED: 'dismissed' };
  const STATUS_VALUES = Object.keys(STATUS).map(k => STATUS[k]);

  const clip = (s, max) => Array.from(s).slice(0, max).join('');
  function oneLine(v, max) {
    return clip(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim(), max);
  }
  function multiLine(v, max) {
    const s = String(v == null ? '' : v).replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
      .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n')
      .replace(/\n{3,}/g, '\n\n').trim();
    return clip(s, max);
  }

  function programInfo(v) {
    const s = String(v == null ? '' : v).trim();
    return PROGRAMS.find(p => p.value === s || p.short === s.toUpperCase()) || null;
  }

  function parseSemester(v) {
    const s = String(v == null ? '' : v).trim();
    if (!/^\d{1,2}$/.test(s)) return null;
    const n = parseInt(s, 10);
    return n >= 1 && n <= LIMITS.semesterMax ? n : null;
  }

  function yearOptions(nowYear) {
    const out = [];
    for (let y = nowYear; y <= nowYear + LIMITS.gradYearSpan; y++) out.push(y);
    return out;
  }

  /* ---------- validation ---------- */

  // Essential details: preferred name, degree program, current semester.
  function validateEssentials(input) {
    const i = input || {};
    const errors = {};
    const name = oneLine(i.name, LIMITS.name);
    const info = programInfo(i.program);
    const semester = parseSemester(i.semester);
    if (!name) errors.name = 'Tell us what to call you.';
    if (!info) errors.program = 'Choose your degree program.';
    if (semester === null) errors.semester = 'Enter a semester between 1 and ' + LIMITS.semesterMax + '.';
    return { ok: Object.keys(errors).length === 0, errors, values: { name, program: info ? info.value : '', semester } };
  }

  // Optional details: all may be left empty; whatever is present must be sensible.
  function validateOptional(input, nowYear) {
    const i = input || {};
    const errors = {};
    let gradYear = null;
    const raw = String(i.gradYear == null ? '' : i.gradYear).trim();
    if (raw !== '') {
      const y = /^\d{4}$/.test(raw) ? parseInt(raw, 10) : NaN;
      if (!(y >= nowYear && y <= nowYear + LIMITS.gradYearSpan)) errors.gradYear = 'Choose a year between ' + nowYear + ' and ' + (nowYear + LIMITS.gradYearSpan) + '.';
      else gradYear = y;
    }
    return {
      ok: Object.keys(errors).length === 0,
      errors,
      values: { gradYear, interests: oneLine(i.interests, LIMITS.interests), goals: multiLine(i.goals, LIMITS.goals) }
    };
  }

  /* ---------- the stored profile object ---------- */

  function newProfile(status, now) {
    return { preferredName: '', interests: '', gradYear: null, goals: '', onboarding: { status: status || STATUS.PENDING, updatedAt: now || new Date().toISOString() } };
  }

  // Accepts whatever is in storage (possibly missing, old or hand-edited) and returns a clean profile, or null if there is none.
  function sanitizeProfile(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const ob = raw.onboarding && typeof raw.onboarding === 'object' ? raw.onboarding : {};
    const name = oneLine(raw.preferredName, LIMITS.name);
    let status = STATUS_VALUES.indexOf(ob.status) >= 0 ? ob.status : null;
    if (!status) status = name ? STATUS.DONE : STATUS.DISMISSED;      // a named profile without a status is complete
    const y = Number(raw.gradYear);
    return {
      preferredName: name,
      interests: oneLine(raw.interests, LIMITS.interests),
      gradYear: Number.isInteger(y) && y >= 1990 && y <= 2200 ? y : null,
      goals: multiLine(raw.goals, LIMITS.goals),
      onboarding: { status, updatedAt: typeof ob.updatedAt === 'string' ? ob.updatedAt : null }
    };
  }

  /* ---------- who sees onboarding? ---------- */

  // isNew: a brand-new account, or a guest with nothing saved on this device yet.
  //  'welcome' -> show the welcome / onboarding experience
  //  'nudge'   -> an existing user with no profile yet: never forced, only a dismissible invitation
  //  'none'    -> carry on straight into the app
  function entryAction(opts) {
    const o = opts || {};
    const p = sanitizeProfile(o.profile);
    if (p) {
      if (p.onboarding.status === STATUS.PENDING) return 'welcome';
      return 'none';
    }
    return o.isNew ? 'welcome' : 'nudge';
  }

  // Real work a user has already entered (default course lists with blank grades do not count).
  function hasRealRecords(s) {
    if (!s || typeof s !== 'object') return false;
    return (s.courses || []).some(c => c && c.grade)
      || String(s.priorCgpa == null ? '' : s.priorCgpa) !== ''
      || String(s.priorCredits == null ? '' : s.priorCredits) !== ''
      || ((s.deadlines && s.deadlines.items) || []).length > 0
      || !!(s.planner && (s.planner.semesters || []).some(x => x && x.codes && x.codes.length));
  }

  /* ---------- display helpers ---------- */

  function possessiveTitle(name) {
    const n = oneLine(name, LIMITS.name);
    if (!n) return 'Your academic compass.';
    return n + (/s$/i.test(n) ? '\u2019' : '\u2019s') + ' academic compass.';
  }

  function initial(name) {
    const c = Array.from(oneLine(name, LIMITS.name))[0];
    return c ? c.toLocaleUpperCase() : '';
  }

  function interestList(str) {
    const seen = new Set(), out = [];
    String(str == null ? '' : str).split(/[,;]+/).forEach(x => {
      const t = oneLine(x, 40), k = t.toLowerCase();
      if (t && !seen.has(k)) { seen.add(k); out.push(t); }
    });
    return out.slice(0, LIMITS.interestsShown);
  }

  // e.g. ['CSE', 'Semester 5', 'Graduating 2028']; parts without data are left out.
  function contextParts(o) {
    const parts = [];
    const info = programInfo(o && o.program);
    if (o && o.showProgram && info) parts.push(info.short);
    const sem = o && Number.isInteger(o.semester) && o.semester >= 1 ? o.semester : null;
    if (sem) parts.push('Semester ' + sem);
    if (o && Number.isInteger(o.gradYear)) parts.push('Graduating ' + o.gradYear);
    return parts;
  }

  root.GradacusProfileCore = {
    PROGRAMS, LIMITS, STATUS,
    programInfo, parseSemester, yearOptions,
    validateEssentials, validateOptional,
    newProfile, sanitizeProfile, entryAction, hasRealRecords,
    possessiveTitle, initial, interestList, contextParts, oneLine
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
