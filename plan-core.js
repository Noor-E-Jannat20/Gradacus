/* ======================================================================
   Gradacus: academic planning, pure logic (Cycle 10).

   No DOM and no storage here, so this loads as a classic <script> (window.GradacusPlanCore) and is imported
   by src/plan-core.test.js. It READS the student's records and plan; it never changes them.

   Vocabulary (kept apart on purpose, because a plan is not a record):
     completed   credits the student has earned: Course History plus previously completed credits.
                 This is the number the CGPA tab already calls "earned"; it is passed in, never recomputed here.
     in progress courses placed in the CURRENT semester that are not completed yet.
     planned     courses placed in a FUTURE semester that are not completed yet.
     projected   completed + in progress + planned: where the student would be if the plan were carried out.
     not planned remaining credits that nothing in the plan covers yet.
   A planned course is never counted as completed. A course that is already completed is never counted as planned.

   What this file does NOT know, because the curriculum data does not say (see cycle-10/CURRICULUM-DATA-LIMITATIONS.md):
     which semester a course is normally offered in, co-requisites, "either/or" prerequisites, how many elective
     credits a degree needs, or how difficult any course is. None of these is guessed.
   ====================================================================== */
(function (root) {
  'use strict';

  const DEFAULTS = {
    maxCoursesPerSemester: 5,   // the roadmap's existing cap
    semestersToGraduate: 12,    // the roadmap's existing pacing figure (it is not in the curriculum data)
    heavyMarginCredits: 3,      // a semester is "heavier than an even pace" when it is more than one 3-credit course above it
    suggestionLimit: 6
  };

  const norm = s => String(s == null ? '' : s).trim().toUpperCase();
  const num = x => { const n = parseFloat(x); return Number.isFinite(n) && n > 0 ? n : 0; };
  const round1 = x => Math.round(x * 10) / 10;
  const opt = (ctx, k) => (ctx && ctx.options && ctx.options[k] != null) ? ctx.options[k] : DEFAULTS[k];

  /* ---------- identity ---------- */

  // The key a placed course is matched on. A custom course still on the placeholder code "CUSTOM" matches nothing else.
  function keyOf(ctx, id) {
    const info = ctx.info(id);
    if (info && info.isCustom) {
      const c = norm(info.code);
      return (!c || c === 'CUSTOM') ? norm(id) : c;
    }
    return norm(info && info.code ? info.code : id);
  }

  function completedSet(ctx) {
    return new Set((ctx.completedCourses || []).map(c => norm(c.code)).filter(Boolean));
  }

  function statusOfNumber(ctx, n) {
    const cur = Number.isInteger(ctx.currentSemester) ? ctx.currentSemester : 0;
    return n < cur ? 'past' : (n === cur ? 'current' : 'future');
  }

  // key -> { id, semId, number } for the first placement (lowest semester number) of each course.
  function placements(ctx, skipId) {
    const map = new Map();
    const sems = ctx.semesters.slice().sort((a, b) => a.number - b.number);
    sems.forEach(sem => sem.codes.forEach(id => {
      if (id === skipId) return;
      const k = keyOf(ctx, id);
      if (!map.has(k)) map.set(k, { id, semId: sem.id, number: sem.number });
    }));
    return map;
  }

  /* ---------- prerequisites ---------- */

  // Whether the curriculum data states prerequisites for this course at all. An EMPTY list means "none listed",
  // which is not the same thing as "none exist"; a missing list (custom course) means "not entered".
  function prereqList(ctx, id) {
    const info = ctx.info(id);
    if (!info || !Array.isArray(info.prereqs)) return { known: false, codes: [] };
    return { known: true, codes: info.prereqs.map(norm).filter(Boolean) };
  }

  // The state of each prerequisite of `id` if it sits in semester `semNumber`.
  //   done     graded and passed in Course History
  //   planned  placed in an EARLIER semester
  //   late     placed in the SAME or a LATER semester   <- an obvious violation
  //   missing  neither recorded nor planned (cannot be checked: the student may have it from before Gradacus)
  function prereqStates(ctx, id, semNumber, placeMap) {
    const done = completedSet(ctx);
    const pm = placeMap || placements(ctx, id);
    const pl = prereqList(ctx, id);
    const items = pl.codes.map(code => {
      const pinfo = ctx.info(code);
      const base = { code, name: pinfo ? pinfo.name : '', credits: pinfo ? num(pinfo.credits) : 0 };
      if (done.has(code)) return Object.assign(base, { state: 'done' });
      const at = pm.get(code);
      if (at) return Object.assign(base, at.number < semNumber ? { state: 'planned', semester: at.number } : { state: 'late', semester: at.number });
      return Object.assign(base, { state: 'missing' });
    });
    return { known: pl.known, items };
  }

  // Courses placed in the plan that list `id` as a prerequisite (and are not already completed or in the past).
  function dependentsOf(ctx, id, placeMap) {
    const key = keyOf(ctx, id);
    const done = completedSet(ctx);
    const out = [];
    ctx.semesters.forEach(sem => {
      if (statusOfNumber(ctx, sem.number) === 'past') return;
      sem.codes.forEach(other => {
        if (other === id) return;
        if (done.has(keyOf(ctx, other))) return;
        if (prereqList(ctx, other).codes.includes(key)) out.push({ id: other, key: keyOf(ctx, other), semester: sem.number, semId: sem.id });
      });
    });
    return out;
  }

  // Can `id` sit in semester `semNumber`?  blockers stop it; warnings are shown but do not stop it.
  //  - blocker prereq-order:      one of its prerequisites is planned in the same or a later semester
  //  - blocker dependent-order:   something that needs it is planned in the same or an earlier semester
  //  - warning prereq-unverified: a prerequisite is neither completed nor planned
  //  - warning already-completed: it already has a passing grade
  // Moving into or out of a PAST semester is never checked: those semesters are history, not plan.
  function checkPlacement(ctx, id, semNumber) {
    const blockers = [], warnings = [];
    const info = ctx.info(id);
    if (!info) { warnings.push({ type: 'unknown-course', id }); return { ok: true, blockers, warnings }; }
    if (statusOfNumber(ctx, semNumber) === 'past') return { ok: true, blockers, warnings };
    const pm = placements(ctx, id);
    prereqStates(ctx, id, semNumber, pm).items.forEach(p => {
      if (p.state === 'late') blockers.push({ type: 'prereq-order', id, prereq: p.code, prereqName: p.name, prereqSemester: p.semester, semester: semNumber });
      else if (p.state === 'missing') warnings.push({ type: 'prereq-unverified', id, prereq: p.code, prereqName: p.name });
    });
    dependentsOf(ctx, id).forEach(d => {
      if (semNumber >= d.semester) blockers.push({ type: 'dependent-order', id, dependent: d.id, dependentKey: d.key, dependentSemester: d.semester, semester: semNumber });
    });
    if (completedSet(ctx).has(keyOf(ctx, id))) warnings.push({ type: 'already-completed', id });
    return { ok: blockers.length === 0, blockers, warnings };
  }

  function label(ctx, id) { const i = ctx.info(id); return i && i.code && norm(i.code) !== 'CUSTOM' ? i.code : (i && i.name) || String(id); }

  // One plain sentence for a blocker. Says what is wrong and what to do about it.
  function blockerMessage(ctx, b) {
    const name = label(ctx, b.id);
    if (b.type === 'prereq-order') {
      return `${name} needs ${b.prereq} first, and ${b.prereq} is planned in Semester ${b.prereqSemester}. Plan ${b.prereq} in a semester before Semester ${b.semester}, or choose a later semester for ${name}.`;
    }
    if (b.type === 'dependent-order') {
      return `${b.dependentKey} needs ${name} first, and ${b.dependentKey} is planned in Semester ${b.dependentSemester}. Choose a semester before Semester ${b.dependentSemester} for ${name}, or move ${b.dependentKey} later.`;
    }
    return 'This course cannot go there.';
  }

  /* ---------- plan edits (return a NEW list of semesters; the caller decides whether to keep it) ---------- */

  function cloneSemesters(sems) { return sems.map(s => Object.assign({}, s, { codes: s.codes.slice() })); }

  function withSemesters(ctx, semesters) { return Object.assign({}, ctx, { semesters }); }

  // Place `id` in semester `toSemId`, removing it from wherever the plan has it now.
  function placeCourse(ctx, id, toSemId) {
    const to = ctx.semesters.find(s => s.id === toSemId);
    if (!to) return { ok: false, reason: 'no-semester', blockers: [], warnings: [], semesters: ctx.semesters };
    const from = ctx.semesters.find(s => s.codes.includes(id));
    if (from && from.id === to.id) return { ok: false, reason: 'same-semester', blockers: [], warnings: [], semesters: ctx.semesters };
    if (to.codes.length >= opt(ctx, 'maxCoursesPerSemester')) return { ok: false, reason: 'full', blockers: [], warnings: [], semesters: ctx.semesters };
    const dupe = placements(ctx, id).get(keyOf(ctx, id));
    if (dupe) return { ok: false, reason: 'already-planned', where: dupe.number, blockers: [], warnings: [], semesters: ctx.semesters };
    // Check against the plan as it would be once the course has left its old semester.
    const without = cloneSemesters(ctx.semesters);
    without.forEach(s => { s.codes = s.codes.filter(c => c !== id); });
    const check = checkPlacement(withSemesters(ctx, without), id, to.number);
    if (!check.ok) return { ok: false, reason: 'blocked', blockers: check.blockers, warnings: check.warnings, semesters: ctx.semesters };
    const next = cloneSemesters(without);
    next.find(s => s.id === to.id).codes.push(id);
    return { ok: true, blockers: [], warnings: check.warnings, semesters: next };
  }

  /* ---------- the whole picture ---------- */

  function buildModel(ctx) {
    const done = completedSet(ctx);
    const cap = opt(ctx, 'maxCoursesPerSemester');
    const required = num(ctx.required);
    const completed = Math.max(0, parseFloat(ctx.earned) || 0);
    const sems = ctx.semesters.slice().sort((a, b) => a.number - b.number);
    const placeMap = placements(ctx);
    const seen = new Set();

    let inProgress = 0, planned = 0;
    const issues = [];
    const addIssue = (severity, type, sem, extra) => issues.push(Object.assign({ severity, type, semId: sem ? sem.id : null, semester: sem ? sem.number : null }, extra || {}));

    const pace = required > 0 ? required / opt(ctx, 'semestersToGraduate') : 0;
    const heavyAbove = pace + opt(ctx, 'heavyMarginCredits');

    const lastNonEmpty = sems.reduce((m, s) => (s.codes.length && statusOfNumber(ctx, s.number) !== 'past') ? Math.max(m, s.number) : m, 0);

    const semModels = sems.map(sem => {
      const status = statusOfNumber(ctx, sem.number);
      const courses = sem.codes.map(id => {
        const info = ctx.info(id);
        const key = keyOf(ctx, id);
        const credits = info ? num(info.credits) : 0;
        const isDone = done.has(key);
        const dupe = seen.has(key);
        const ps = prereqStates(ctx, id, sem.number, placements(ctx, id));
        const counts = !isDone && !dupe && status !== 'past' && !!info;
        if (counts) { if (status === 'current') inProgress += credits; else planned += credits; }
        seen.add(key);
        return {
          id, key, code: info ? info.code : id, name: info ? info.name : '', credits,
          lab: !!(info && info.lab), project: !!(info && info.project), isCustom: !!(info && info.isCustom),
          completed: isDone, known: !!info, counts, prereqsKnown: ps.known, prereqsConfirmedNone: !!(info && info.prereqsConfirmedNone && ps.items.length === 0), prereqs: ps.items
        };
      });

      const live = status !== 'past';
      const liveCredits = courses.filter(c => c.counts).reduce((s, c) => s + c.credits, 0);
      const record = {
        placed: courses.length,
        completedCount: courses.filter(c => c.completed).length,
        completedCredits: courses.filter(c => c.completed).reduce((s, c) => s + c.credits, 0),
        unrecordedCount: courses.filter(c => !c.completed).length
      };
      const heavy = live && pace > 0 && liveCredits > heavyAbove;
      const m = {
        id: sem.id, number: sem.number, status, courses,
        count: courses.length, credits: round1(courses.reduce((s, c) => s + c.credits, 0)),
        liveCredits: round1(liveCredits),
        lab: courses.filter(c => c.lab).length, project: courses.filter(c => c.project).length,
        heavy, full: courses.length >= cap, record
      };

      // ---- issues, per course ----
      courses.forEach(c => {
        if (!c.known) { addIssue('warn', 'unknown-course', sem, { id: c.id, code: c.code }); return; }
        if (c.isCustom && (!c.name || c.name === ctx.customNamePlaceholder || norm(c.code) === 'CUSTOM' || !(c.credits > 0))) {
          addIssue('warn', 'custom-incomplete', sem, { id: c.id, code: c.code });
        }
        if (status === 'past') {
          if (!c.completed) addIssue('info', 'past-unrecorded', sem, { id: c.id, code: c.code });
          return;
        }
        if (c.completed) { addIssue('info', 'already-completed', sem, { id: c.id, code: c.code }); return; }
        c.prereqs.forEach(p => {
          if (p.state === 'late') addIssue('error', 'prereq-order', sem, { id: c.id, code: c.code, prereq: p.code, prereqSemester: p.semester });
          else if (p.state === 'missing') addIssue('warn', 'prereq-unverified', sem, { id: c.id, code: c.code, prereq: p.code });
        });
      });
      if (heavy) addIssue('warn', 'heavy-load', sem, { credits: m.liveCredits, pace: round1(pace) });
      if (live && sem.codes.length === 0 && sem.number < lastNonEmpty) addIssue('warn', 'empty-gap', sem);
      return m;
    });

    const remaining = Math.max(required - completed, 0);
    const committed = inProgress + planned;
    const unplanned = Math.max(remaining - committed, 0);
    const projected = completed + committed;
    const credits = {
      required: round1(required), completed: round1(completed), remaining: round1(remaining),
      inProgress: round1(inProgress), planned: round1(planned), committed: round1(committed),
      unplanned: round1(unplanned), projected: round1(projected), surplus: round1(Math.max(projected - required, 0))
    };

    /* ---- requirements ---- */
    const cur = ctx.curriculum || { foundation: [], core: [], elective: [] };
    const compulsoryCodes = [];
    [].concat(cur.foundation || [], cur.core || []).forEach(c => { const k = norm(c); if (k && !compulsoryCodes.includes(k)) compulsoryCodes.push(k); });
    const compulsorySet = new Set(compulsoryCodes);
    const stateOf = code => {
      const at = placeMap.get(code);
      if (done.has(code)) return 'completed';
      if (!at) return 'not-planned';
      const st = statusOfNumber(ctx, at.number);
      return st === 'current' ? 'in-progress' : (st === 'future' ? 'planned' : 'past-unrecorded');
    };
    const items = compulsoryCodes.map(code => {
      const info = ctx.info(code);
      const at = placeMap.get(code);
      const state = stateOf(code);
      return {
        code, name: info ? info.name : '', credits: info ? num(info.credits) : 0, state, semester: at ? at.number : null,
        group: (cur.foundation || []).map(norm).includes(code) ? 'foundation' : 'core'
      };
    });
    // Courses that are NOT on the compulsory list but are a listed prerequisite (directly or further back) of a compulsory
    // course. Taking the compulsory list literally would hit them as a hidden requirement. Straight from the data.
    const implied = [];
    const impSeen = new Set(compulsorySet);
    const impQueue = compulsoryCodes.slice();
    while (impQueue.length) {
      const code = impQueue.shift();
      prereqList(ctx, code).codes.forEach(p => {
        if (impSeen.has(p)) return;
        impSeen.add(p);
        const pinfo = ctx.info(p);
        if (!pinfo) return;
        const at = placeMap.get(p);
        implied.push({ code: p, name: pinfo.name, credits: num(pinfo.credits), neededFor: code, state: stateOf(p), semester: at ? at.number : null });
        impQueue.push(p);
      });
    }
    const sumBy = st => round1(items.filter(i => i.state === st).reduce((s, i) => s + i.credits, 0));
    const countBy = st => items.filter(i => i.state === st).length;
    const compulsoryTotal = round1(items.reduce((s, i) => s + i.credits, 0));
    const outstanding = items.filter(i => i.state === 'not-planned' || i.state === 'past-unrecorded');
    const priorCredits = Math.max(0, parseFloat(ctx.priorCredits) || 0);

    // Credits the degree needs beyond the compulsory list. DERIVED: total required minus the listed compulsory credits.
    // The curriculum data does not state an elective requirement, so this is arithmetic, not a rule.
    const otherRequired = round1(Math.max(required - compulsoryTotal, 0));
    const otherDone = round1((ctx.completedCourses || []).filter(c => !compulsorySet.has(norm(c.code))).reduce((s, c) => s + num(c.credits), 0));
    let otherPlanned = 0;
    semModels.forEach(sm => { if (sm.status !== 'past') sm.courses.forEach(c => { if (c.counts && !compulsorySet.has(c.key)) otherPlanned += c.credits; }); });
    otherPlanned = round1(otherPlanned);

    const requirements = {
      compulsory: {
        total: compulsoryTotal, count: items.length, items,
        completed: countBy('completed'), completedCredits: sumBy('completed'),
        inProgress: countBy('in-progress'), inProgressCredits: sumBy('in-progress'),
        planned: countBy('planned'), plannedCredits: sumBy('planned'),
        outstanding: outstanding.length, outstandingCredits: round1(outstanding.reduce((s, i) => s + i.credits, 0)),
        outstandingItems: outstanding
      },
      impliedPrereqs: implied,
      other: {
        required: otherRequired, derived: true, recorded: otherDone, planned: otherPlanned,
        stillNeeded: round1(Math.max(otherRequired - otherDone - otherPlanned, 0)),
        electiveOptions: (cur.elective || []).length
      },
      priorCredits: round1(priorCredits),
      priorUnmatched: priorCredits > 0
    };

    /* ---- what to plan next ---- */
    const targetSem = sems.find(s => statusOfNumber(ctx, s.number) === 'future' && s.codes.length < cap) || null;
    const currentNumber = Number.isInteger(ctx.currentSemester) ? ctx.currentSemester : 0;
    const ready = code => {
      const pl = prereqList(ctx, code);
      if (!pl.known) return false;
      return pl.codes.every(p => {
        if (done.has(p)) return true;
        const at = placeMap.get(p);
        return !!at && at.number === currentNumber;      // being taken now: available from the next semester
      });
    };
    const eligible = code => !done.has(code) && !placeMap.has(code) && !!ctx.info(code) && ready(code);
    // Ordering comes from the data: a course that is a listed prerequisite of more courses unlocks more of the degree.
    // (The data says nothing about the order courses are normally taken in, so nothing else is implied.)
    const catalogue = [].concat(cur.foundation || [], cur.core || [], cur.elective || []).map(norm);
    const unlocks = code => catalogue.filter(c => c !== code && prereqList(ctx, c).codes.includes(code)).length;
    const rank = list => list.map((c, i) => ({ c, i, u: unlocks(c) })).sort((a, b) => b.u - a.u || a.i - b.i).map(x => x.c);
    const suggestions = [];
    const push = (code, kind) => {
      const info = ctx.info(code);
      const check = targetSem ? checkPlacement(ctx, code, targetSem.number) : { ok: false };
      suggestions.push({ code, name: info.name, credits: num(info.credits), kind, lab: !!info.lab, project: !!info.project, unlocks: unlocks(code), semId: targetSem ? targetSem.id : null, semester: targetSem ? targetSem.number : null, canAdd: !!(targetSem && check.ok), prereqsKnown: prereqList(ctx, code).known, prereqCodes: prereqList(ctx, code).codes });
    };
    rank(compulsoryCodes.filter(eligible)).forEach(c => { if (suggestions.length < opt(ctx, 'suggestionLimit')) push(c, 'compulsory'); });
    if (requirements.other.stillNeeded > 0) {
      rank((cur.elective || []).map(norm).filter(eligible)).forEach(c => { if (suggestions.length < opt(ctx, 'suggestionLimit')) push(c, 'elective'); });
    }

    /* ---- where the plan ends ---- */
    const lastSemester = lastNonEmpty || null;
    let graduation;
    if (required <= 0) graduation = { state: 'unknown' };
    else if (remaining === 0) graduation = { state: 'complete' };
    else if (committed === 0) graduation = { state: 'no-plan', remaining: credits.remaining };
    else if (unplanned === 0) graduation = { state: 'covered', lastSemester, projected: credits.projected };
    else graduation = { state: 'short', lastSemester, projected: credits.projected, unplanned: credits.unplanned };

    const sevRank = { error: 0, warn: 1, info: 2 };
    issues.sort((a, b) => sevRank[a.severity] - sevRank[b.severity] || (a.semester || 0) - (b.semester || 0));

    return {
      credits, semesters: semModels, requirements, suggestions, graduation, issues,
      currentSemester: currentNumber,
      pace: { perSemester: round1(pace), heavyAbove: round1(heavyAbove), semestersToGraduate: opt(ctx, 'semestersToGraduate') },
      issueCounts: { error: issues.filter(i => i.severity === 'error').length, warn: issues.filter(i => i.severity === 'warn').length, info: issues.filter(i => i.severity === 'info').length }
    };
  }

  root.GradacusPlanCore = {
    DEFAULTS, norm, keyOf, statusOfNumber, placements, prereqList, prereqStates, dependentsOf,
    checkPlacement, blockerMessage, placeCourse, buildModel, completedSet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.GradacusPlanCore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
