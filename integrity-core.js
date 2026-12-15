/* ======================================================================
   Gradacus: academic-record integrity rules, pure logic (Cycle 9).

   No DOM, no Firebase, no storage. Loaded as a classic <script> (window.GradacusIntegrity) and imported by the unit
   tests (src/integrity-core.test.js).

   The rule this file serves: invalid or incomplete data must never silently change a calculation or break saving,
   and a student's historical records must never be thrown away to make that true.

     - parse*            : accept or reject ONE typed value (credits, previous CGPA, previous credits) with a reason
     - effectivePrior    : the previous-record figures the CGPA may use, and what is wrong when it may not use them
     - inspectState      : read-only. Lists what is wrong or incomplete (areas, codes, ids; never grades or other values)
     - repairShape       : the only changes made to stored records: missing containers, duplicate ids, impossible
                           preference values. It never deletes a course, grade, semester or deadline that has content.
     - checkWritable     : the one thing that can block a save: records so malformed that the account would become unreadable
   ====================================================================== */
(function (root) {
  'use strict';

  const GRADES = ['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F'];
  const PROGRAMS = ['136', '124'];
  const PROGRAM_BY_PLANNER = { CSE: '136', CS: '124' };
  // Sanity limits, not curriculum rules: wide enough that no real record falls outside them.
  const LIMITS = { creditsMax: 30, priorCreditsMax: 400, cgpaMax: 4 };
  const URGENT_HOURS = [24, 48, 72];
  const DEADLINE_VIEWS = ['list', 'calendar'];
  const PRIORITIES = ['low', 'medium', 'high'];

  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const blank = v => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
  // Number() rather than parseFloat(): "3abc" and "1e500" must not be read as numbers.
  function toNumber(v) {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return NaN;
    const t = v.trim();
    return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  }

  /* ---------- single values ---------- */

  // reason: null | 'empty' | 'not-a-number' | 'not-positive' | 'too-large' | 'out-of-range'
  function parseCredits(v) {
    if (blank(v)) return { ok: false, value: null, reason: 'empty' };
    const n = toNumber(v);
    if (!Number.isFinite(n)) return { ok: false, value: null, reason: 'not-a-number' };
    if (n <= 0) return { ok: false, value: null, reason: 'not-positive' };
    if (n > LIMITS.creditsMax) return { ok: false, value: null, reason: 'too-large' };
    return { ok: true, value: n, reason: null };
  }
  // Empty is allowed for the "previous record" fields: it means "not provided".
  function parsePriorCgpa(v) {
    if (blank(v)) return { ok: true, empty: true, value: null, reason: null };
    const n = toNumber(v);
    if (!Number.isFinite(n)) return { ok: false, empty: false, value: null, reason: 'not-a-number' };
    if (n < 0 || n > LIMITS.cgpaMax) return { ok: false, empty: false, value: null, reason: 'out-of-range' };
    return { ok: true, empty: false, value: n, reason: null };
  }
  function parsePriorCredits(v) {
    if (blank(v)) return { ok: true, empty: true, value: null, reason: null };
    const n = toNumber(v);
    if (!Number.isFinite(n)) return { ok: false, empty: false, value: null, reason: 'not-a-number' };
    if (n < 0 || n > LIMITS.priorCreditsMax) return { ok: false, empty: false, value: null, reason: 'out-of-range' };
    return { ok: true, empty: false, value: n, reason: null };
  }
  const isGrade = g => GRADES.indexOf(g) !== -1;

  // problem: null | 'cgpa-invalid' | 'credits-invalid' | 'incomplete'. `usable` is the only thing a calculation may rely on.
  function effectivePrior(state) {
    const s = state || {};
    const g = parsePriorCgpa(s.priorCgpa), c = parsePriorCredits(s.priorCredits);
    if (!g.ok) return { usable: false, cgpa: null, credits: null, problem: 'cgpa-invalid' };
    if (!c.ok) return { usable: false, cgpa: null, credits: null, problem: 'credits-invalid' };
    if (g.empty && c.empty) return { usable: false, cgpa: null, credits: null, problem: null };
    if (g.empty || c.empty) return { usable: false, cgpa: null, credits: null, problem: 'incomplete' };
    if (!(c.value > 0)) return { usable: false, cgpa: null, credits: null, problem: null };   // 0 previous credits: nothing to carry over
    return { usable: true, cgpa: g.value, credits: c.value, problem: null };
  }

  // Why a course is, or is not, part of the CGPA. Mirrors the calculation in app.js.
  function courseStatus(c) {
    if (!isObj(c)) return { counts: false, reason: 'not-a-record' };
    if (!c.included || c.replaced) return { counts: false, reason: 'excluded-by-student' };
    if (blank(c.grade)) return { counts: false, reason: 'no-grade' };
    if (!isGrade(c.grade)) return { counts: false, reason: 'grade-unknown' };
    const cr = parseCredits(c.credits);
    if (!cr.ok) return { counts: false, reason: 'credits-invalid' };
    return { counts: true, reason: null, credits: cr.value };
  }

  /* ---------- reading the records (changes nothing) ---------- */

  const isValidDue = due => {
    if (typeof due !== 'string' || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(due)) return false;
    return !Number.isNaN(new Date(due).getTime());
  };

  // severity 'excluded': the entry is left out of a calculation or index until fixed. 'warning': kept and used, but incomplete.
  function inspectState(state) {
    const issues = [];
    const add = (area, code, id, severity, label) => issues.push({ area, code, id: id == null ? null : String(id), severity, label: label || '' });
    if (!isObj(state)) { add('records', 'not-an-object', null, 'excluded'); return issues; }
    if (!Array.isArray(state.courses)) add('records', 'courses-missing', null, 'excluded');
    if (state.program !== undefined && PROGRAMS.indexOf(String(state.program)) === -1) add('program', 'invalid-program', null, 'excluded');

    const pg = parsePriorCgpa(state.priorCgpa), pc = parsePriorCredits(state.priorCredits);
    if (!pg.ok) add('prior', 'prior-cgpa-invalid', null, 'excluded');
    if (!pc.ok) add('prior', 'prior-credits-invalid', null, 'excluded');
    if (pg.ok && pc.ok && (pg.empty !== pc.empty)) add('prior', 'prior-incomplete', null, 'excluded');

    (Array.isArray(state.courses) ? state.courses : []).forEach(c => {
      if (!isObj(c)) { add('course', 'not-a-record', null, 'excluded'); return; }
      const label = typeof c.code === 'string' ? c.code.trim() : '';
      const hasGrade = !blank(c.grade);
      if (hasGrade && !isGrade(c.grade)) add('course', 'grade-unknown', c.id, 'excluded', label);
      if (hasGrade && c.included && !c.replaced && !parseCredits(c.credits).ok) add('course', 'credits-invalid', c.id, 'excluded', label);
      if (hasGrade && !label) add('course', 'code-missing', c.id, 'warning', label);
    });

    const items = state.deadlines && Array.isArray(state.deadlines.items) ? state.deadlines.items : [];
    items.forEach(it => {
      if (!isObj(it)) { add('deadline', 'not-a-record', null, 'excluded'); return; }
      const label = typeof it.title === 'string' ? it.title.trim() : '';
      if (!label) add('deadline', 'title-missing', it.id, 'warning', '');
      if (!isValidDue(it.due)) add('deadline', 'due-invalid', it.id, 'excluded', label);
    });
    return issues;
  }

  const WORDS = {
    'not-an-object': 'The saved records are not in a usable form.',
    'courses-missing': 'The course list is missing.',
    'invalid-program': 'The degree program is not recognised, so degree progress cannot be worked out.',
    'prior-cgpa-invalid': 'Previous CGPA must be a number from 0 to 4. It is not being used.',
    'prior-credits-invalid': 'Previous credits must be a number from 0 to 400. They are not being used.',
    'prior-incomplete': 'Previous CGPA and previous credits are used together. Fill in both, or clear both. Neither is being used yet.',
    'grade-unknown': 'has a grade this version does not recognise, so it is not counted.',
    'credits-invalid': 'has no usable credit value, so it is not counted.',
    'code-missing': 'has a grade but no course code.',
    'title-missing': 'A deadline has no title.',
    'due-invalid': 'has no valid due date, so it gets no reminders.',
    'not-a-record': 'An entry is not a valid record.'
  };
  function describeIssue(i) {
    const w = WORDS[i.code] || 'Needs attention.';
    if (i.area === 'course' || (i.area === 'deadline' && i.code === 'due-invalid')) return (i.label ? i.label : (i.area === 'course' ? 'A course' : 'A deadline')) + ' ' + w;
    return w;
  }
  // Counts only. Safe to log: no course codes, no grades, no dates.
  function summarize(issues) {
    const byArea = {}, byCode = {};
    (issues || []).forEach(i => { byArea[i.area] = (byArea[i.area] || 0) + 1; byCode[i.code] = (byCode[i.code] || 0) + 1; });
    return { total: (issues || []).length, byArea, byCode };
  }

  /* ---------- the only changes made to stored records ---------- */

  const sameRecord = (a, b) => { try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; } };
  function randomId(prefix) {
    try { if (root.crypto && root.crypto.randomUUID) return root.crypto.randomUUID(); } catch (_) { /* fall through */ }
    return (prefix || 'r') + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  // Every record keeps its id. An exact copy of a record with the same id (what a double-applied sync would leave) is
  // dropped. A different record that happens to share an id keeps its content and gets a new id: nothing is lost.
  function uniqueIds(list, newId, repairs, area) {
    const seen = new Map(), out = [];
    list.forEach(rec => {
      if (!isObj(rec)) { repairs.push({ area, code: 'dropped-non-record' }); return; }
      const id = typeof rec.id === 'string' && rec.id !== '' ? rec.id : null;
      if (id === null) { rec.id = newId(); repairs.push({ area, code: 'id-added' }); seen.set(rec.id, rec); out.push(rec); return; }
      if (!seen.has(id)) { seen.set(id, rec); out.push(rec); return; }
      if (sameRecord(seen.get(id), rec)) { repairs.push({ area, code: 'duplicate-dropped' }); return; }
      rec.id = newId(); repairs.push({ area, code: 'id-reassigned' }); seen.set(rec.id, rec); out.push(rec);
    });
    return out;
  }

  // Mutates and returns { state, repairs }. Idempotent: a second call reports no repairs.
  // opts.newId: id generator (tests). `repairs` holds areas and codes only, never values.
  function repairShape(state, opts) {
    const repairs = [], newId = (opts && opts.newId) || (() => randomId('r'));
    if (!isObj(state)) return { state, repairs };

    if (Array.isArray(state.courses)) state.courses = uniqueIds(state.courses, newId, repairs, 'course');

    if (PROGRAMS.indexOf(String(state.program)) === -1 && isObj(state.planner) && PROGRAM_BY_PLANNER[state.planner.program]) {
      state.program = PROGRAM_BY_PLANNER[state.planner.program]; repairs.push({ area: 'program', code: 'program-restored-from-roadmap' });
    }

    const pl = state.planner;
    if (isObj(pl) && Array.isArray(pl.semesters)) {
      pl.semesters = uniqueIds(pl.semesters, () => randomId('s'), repairs, 'semester');
      pl.semesters.forEach(sem => {
        if (!Array.isArray(sem.codes)) { sem.codes = []; repairs.push({ area: 'semester', code: 'codes-reset' }); return; }
        const codes = [], seen = new Set();
        sem.codes.forEach(c => {
          if (typeof c !== 'string' || c === '') { repairs.push({ area: 'semester', code: 'dropped-non-code' }); return; }
          if (seen.has(c)) { repairs.push({ area: 'semester', code: 'duplicate-code-dropped' }); return; }
          seen.add(c); codes.push(c);
        });
        sem.codes = codes;
      });
      if (pl.activeSemesterId != null && !pl.semesters.some(s => s.id === pl.activeSemesterId)) {
        pl.activeSemesterId = null; repairs.push({ area: 'semester', code: 'active-semester-cleared' });
      }
    }

    const dl = state.deadlines;
    if (isObj(dl)) {
      if (!Array.isArray(dl.items)) dl.items = [];
      if (!Array.isArray(dl.courses)) dl.courses = [];
      if (!Array.isArray(dl.customTypes)) dl.customTypes = [];
      dl.items = uniqueIds(dl.items, () => randomId('d'), repairs, 'deadline');
      dl.courses = uniqueIds(dl.courses, () => randomId('d'), repairs, 'deadline-course');
      dl.items.forEach(it => {
        if (!Array.isArray(it.reminders)) { it.reminders = []; repairs.push({ area: 'deadline', code: 'reminders-reset' }); }
        else {
          const ok = it.reminders.filter(m => Number.isFinite(Number(m)) && Number(m) > 0 && m !== null && m !== '');
          if (ok.length !== it.reminders.length) { it.reminders = ok; repairs.push({ area: 'deadline', code: 'invalid-reminders-dropped' }); }
        }
        if (!Array.isArray(it.subtasks)) { it.subtasks = []; repairs.push({ area: 'deadline', code: 'subtasks-reset' }); }
        else it.subtasks = uniqueIds(it.subtasks, () => randomId('t'), repairs, 'subtask');
        if (it.progress !== undefined && it.progress !== null) {
          const p = Number(it.progress);
          if (!Number.isFinite(p)) { it.progress = 0; repairs.push({ area: 'deadline', code: 'progress-reset' }); }
          else if (p < 0 || p > 100) { it.progress = Math.min(100, Math.max(0, p)); repairs.push({ area: 'deadline', code: 'progress-clamped' }); }
        }
      });
      const P = isObj(dl.prefs) ? dl.prefs : (dl.prefs = {});
      if (P.urgentH !== undefined && URGENT_HOURS.indexOf(Number(P.urgentH)) === -1) { P.urgentH = 48; repairs.push({ area: 'preferences', code: 'urgent-window-reset' }); }
      if (P.defRem !== undefined && !(Array.isArray(P.defRem) && P.defRem.every(m => Number(m) > 0))) { P.defRem = [1440, 60]; repairs.push({ area: 'preferences', code: 'default-reminders-reset' }); }
      if (P.period !== undefined && !(Number.isFinite(Number(P.period)) && Number(P.period) > 0)) { P.period = 14; repairs.push({ area: 'preferences', code: 'period-reset' }); }
      if (P.view !== undefined && DEADLINE_VIEWS.indexOf(P.view) === -1 && P.view !== 'timeline') { P.view = 'list'; repairs.push({ area: 'preferences', code: 'view-reset' }); }
    }
    return { state, repairs };
  }

  // The single gate in front of a save. Only records that would make the account unreadable are refused: a wrong value
  // inside a course is kept and reported (inspectState), because refusing to save would lose the student's other edits.
  function checkWritable(state) {
    if (!isObj(state)) return { ok: false, reason: 'not-an-object' };
    if (!Array.isArray(state.courses)) return { ok: false, reason: 'courses-missing' };
    if (state.planner !== undefined && !(isObj(state.planner) && Array.isArray(state.planner.semesters))) return { ok: false, reason: 'planner-malformed' };
    if (state.deadlines !== undefined && !(isObj(state.deadlines) && Array.isArray(state.deadlines.items))) return { ok: false, reason: 'deadlines-malformed' };
    try { JSON.stringify(state); } catch (_) { return { ok: false, reason: 'not-serialisable' }; }
    return { ok: true, reason: null };
  }

  root.GradacusIntegrity = {
    GRADES, PROGRAMS, LIMITS,
    parseCredits, parsePriorCgpa, parsePriorCredits, isGrade, isValidDue, effectivePrior, courseStatus,
    inspectState, describeIssue, summarize, repairShape, checkWritable
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
