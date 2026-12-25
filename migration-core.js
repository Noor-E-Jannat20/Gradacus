/* ======================================================================
   Gradacus: moving course records from this device into an account that already has records (Cycle 14). Pure logic.

   No DOM, no storage, no network. Loaded as a classic <script> (window.GradacusMigration) and imported by the unit tests.

   What this does and does NOT do
   - It compares COURSE HISTORY rows only (state.courses). Planner, deadlines, previous CGPA/credits, profile and preferences are
     never merged: they are interlinked (deadline -> course id, planner -> codes, prior values feed the CGPA), so merging them
     would need assumptions. They are reported as "not part of this import" and stay as they are in the account.
   - Two courses are "the same course" ONLY when their codes are identical after trimming, upper-casing and removing spaces
     ("cse 110" = "CSE110"). There is no equivalence table and no guessing that two different codes are the same course.
   - Nothing is ever changed unless it is explicitly selected. An account record is replaced only when the student chooses
     "use the device version" for that exact code, and the plan shown to the student lists every such replacement.
   - No academic calculation lives here. Summaries are counts, never a CGPA.
   - Re-running the same import changes nothing (rows already present are classed "same"), so an interrupted or repeated
     import is harmless.
   ====================================================================== */
(function (root) {
  'use strict';

  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const clone = v => JSON.parse(JSON.stringify(v));

  // Identity of a course = its code, normalised. Not a guess about equivalence: only formatting is ignored.
  function normCode(code) { return String(code == null ? '' : code).trim().toUpperCase().replace(/\s+/g, ''); }

  // What a record says, ignoring its random id (and ignoring WHICH row a retake points at, only whether it is one).
  function rowSig(r) {
    return [r.credits == null ? '' : String(r.credits), r.grade == null ? '' : String(r.grade),
      r.included === false ? 0 : 1, r.replaced ? 1 : 0, r.repeatOf ? 1 : 0].join('|');
  }
  const sigList = rows => rows.map(rowSig).sort();
  const sameRows = (a, b) => { const x = sigList(a), y = sigList(b); return x.length === y.length && x.every((s, i) => s === y[i]); };

  function groupByCode(courses) {
    const map = {}, order = [];
    (Array.isArray(courses) ? courses : []).forEach(r => {
      if (!isObj(r)) return;
      const k = normCode(r.code); if (!k) return;
      if (!map[k]) { map[k] = []; order.push(k); }
      map[k].push(r);
    });
    return { map, order };
  }

  function summarise(st) {
    const s = isObj(st) ? st : {};
    const g = groupByCode(s.courses);
    return {
      courseRecords: g.order.reduce((n, k) => n + g.map[k].length, 0),
      courseCodes: g.order.length,
      plannedSemesters: isObj(s.planner) && Array.isArray(s.planner.semesters) ? s.planner.semesters.filter(x => x && Array.isArray(x.codes) && x.codes.length).length : 0,
      deadlines: isObj(s.deadlines) && Array.isArray(s.deadlines.items) ? s.deadlines.items.length : 0,
      priorCgpa: s.priorCgpa == null || String(s.priorCgpa) === '' ? null : String(s.priorCgpa),
      priorCredits: s.priorCredits == null || String(s.priorCredits) === '' ? null : String(s.priorCredits)
    };
  }

  // Replacing an account code's rows must not leave another account row pointing (repeatOf) at a row that is removed.
  function replaceBlocker(accountCourses, code) {
    const removedIds = {};
    accountCourses.forEach(r => { if (isObj(r) && normCode(r.code) === code) removedIds[r.id] = true; });
    const blocked = accountCourses.some(r => isObj(r) && normCode(r.code) !== code && r.repeatOf && removedIds[r.repeatOf]);
    return blocked ? 'linked-to-another-course' : null;
  }

  /* analyse(accountState, deviceState) -> {
       account, device: summaries,
       courses: [{ code, status: 'new' | 'same' | 'different', deviceRows, accountRows, canReplace, replaceBlocker }],
       counts: { new, same, different },
       notMerged: [ 'planner' | 'deadlines' | 'prior' ... ] areas where the device copy has content this import does not move } */
  function analyse(accountState, deviceState) {
    const A = isObj(accountState) ? accountState : {}, D = isObj(deviceState) ? deviceState : {};
    const ga = groupByCode(A.courses), gd = groupByCode(D.courses);
    const courses = gd.order.map(code => {
      const deviceRows = gd.map[code], accountRows = ga.map[code] || [];
      let status = 'new', blocker = null;
      if (accountRows.length) { status = sameRows(deviceRows, accountRows) ? 'same' : 'different'; }
      if (status === 'different') blocker = replaceBlocker(Array.isArray(A.courses) ? A.courses : [], code);
      return { code, status, deviceRows: clone(deviceRows), accountRows: clone(accountRows), canReplace: status === 'different' && !blocker, replaceBlocker: blocker };
    });
    const counts = { new: 0, same: 0, different: 0 };
    courses.forEach(c => { counts[c.status]++; });
    const sd = summarise(D), sa = summarise(A), notMerged = [];
    if (sd.plannedSemesters) notMerged.push('planner');
    if (sd.deadlines) notMerged.push('deadlines');
    if (sd.priorCgpa !== null || sd.priorCredits !== null) notMerged.push('prior');
    if (isObj(D.profile)) notMerged.push('profile');
    if (isObj(D.prefs)) notMerged.push('preferences');
    return { account: sa, device: sd, courses, counts, notMerged };
  }

  /* buildImport(accountState, deviceState, selection, makeId) -> { state, changes, unchanged }
     selection: { CODE: 'import' | 'replace' } (anything else, or absent, is left alone).
       'import'  is honoured only for a code that is NEW to the account.
       'replace' is honoured only for a code that DIFFERS and is not blocked.
     Returns a deep copy; the inputs are never modified. `changes` lists exactly what was done (shown in the confirm step). */
  function buildImport(accountState, deviceState, selection, makeId) {
    const next = clone(isObj(accountState) ? accountState : {});
    if (!Array.isArray(next.courses)) next.courses = [];
    const an = analyse(accountState, deviceState), sel = isObj(selection) ? selection : {};
    const mk = typeof makeId === 'function' ? makeId : (() => { let n = 0; return () => 'imp-' + (++n) + '-' + Math.random().toString(36).slice(2, 8); })();
    const usedIds = {}; next.courses.forEach(r => { if (isObj(r) && r.id != null) usedIds[r.id] = true; });
    const changes = [];

    an.courses.forEach(c => {
      const choice = sel[c.code];
      if (!((choice === 'import' && c.status === 'new') || (choice === 'replace' && c.canReplace))) return;
      const removed = c.status === 'different' ? c.accountRows.map(r => ({ credits: r.credits, grade: r.grade })) : [];
      if (c.status === 'different') {
        const gone = {}; c.accountRows.forEach(r => { gone[r.id] = true; });
        next.courses = next.courses.filter(r => !(isObj(r) && gone[r.id]));
      }
      // Give each incoming row an id that cannot collide, and keep retakes pointing at their own (renamed) original.
      const idMap = {};
      c.deviceRows.forEach(r => { let id = r.id; if (id == null || usedIds[id]) id = mk(); idMap[r.id] = id; usedIds[id] = true; });
      c.deviceRows.forEach(r => {
        const row = clone(r); row.id = idMap[r.id];
        if (row.repeatOf) row.repeatOf = idMap[row.repeatOf] || null;   // a retake whose original is not part of this code is kept as a plain record
        next.courses.push(row);
      });
      const added = c.deviceRows.map(r => ({ credits: r.credits, grade: r.grade }));
      changes.push({ code: c.code, kind: c.status === 'different' ? 'replace' : 'add', added, removed });
      // A custom course defined on the device is carried over only if the account has no definition for that code.
      const dc = isObj(deviceState && deviceState.customCourses) ? deviceState.customCourses : {};
      if (dc[c.code] && isObj(dc[c.code])) {
        next.customCourses = isObj(next.customCourses) ? next.customCourses : {};
        if (!next.customCourses[c.code]) next.customCourses[c.code] = clone(dc[c.code]);
      }
    });

    return { state: next, changes, unchanged: an.courses.length - changes.length };
  }

  // Default selection when the review opens: add what is new, leave everything that differs with the account.
  function defaultSelection(analysis) {
    const sel = {}; analysis.courses.forEach(c => { if (c.status === 'new') sel[c.code] = 'import'; }); return sel;
  }

  // The recovery copy kept before an import is applied.
  function recoveryRecord(accountState, nowIso) { return { v: 1, at: nowIso || null, json: JSON.stringify(accountState) }; }

  root.GradacusMigration = { normCode, rowSig, summarise, analyse, buildImport, defaultSelection, recoveryRecord };
})(typeof globalThis !== 'undefined' ? globalThis : this);
