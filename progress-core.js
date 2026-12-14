/* ======================================================================
   Gradacus: individual progress recognition, pure logic (Cycle 4).

   No DOM and no storage in this file (window.GradacusProgressCore in the browser, imported by
   src/progress-core.test.js).

   Principles
     - Everything is derived from the student's real records. Nothing is compared with anyone else.
     - Missing data is never evidence of anything: an achievement simply is not reached yet, and
       unreached achievements are never listed, counted or hinted at (no checklist, no pressure).
     - A message is shown at most once. The only thing stored is which achievement ids have already been
       acknowledged: state.progress = { seen: [id, ...] } (inside the existing state document).
     - First look at an existing account: what is already true is marked as acknowledged silently, so no
       "first time" message is ever shown for something that happened long ago.
     - There are no streaks, no levels, no scores and no rankings here.
   ====================================================================== */
(function (root) {
  'use strict';

  const SEVERAL_TASKS = 5;   // "Several academic tasks completed"

  const GROUPS = [
    { id: 'start',    label: 'Getting started' },
    { id: 'plan',     label: 'Planning ahead' },
    { id: 'progress', label: 'Making progress' },
    { id: 'forward',  label: 'Continuing forward' }
  ];

  // test(facts) -> reached right now, from real records. `event: true` achievements cannot be derived from
  // records alone; they are earned by something that happens and are then remembered in progress.seen.
  // `toast` is the one short recognition line shown when it is reached for the first time.
  const ACHIEVEMENTS = [
    { id: 'first-course',        group: 'start',    label: 'First course record added',    test: f => f.gradedCount > 0, toast: 'Every beginning counts.' },
    { id: 'profile-complete',    group: 'start',    label: 'Academic profile completed',   test: f => f.profileComplete },
    { id: 'first-cgpa',          group: 'start',    label: 'First CGPA calculated',        test: f => f.hasStanding },
    { id: 'first-semester',      group: 'plan',     label: 'First semester planned',       test: f => f.plannedSemesters.some(s => s.total > 0), toast: 'You\u2019ve started charting the road ahead.' },
    { id: 'deadlines-started',   group: 'plan',     label: 'First deadline added',         test: f => f.deadlines.total > 0 },
    { id: 'first-deadline-done', group: 'progress', label: 'First deadline completed',     test: f => f.deadlines.completed > 0 },   // its message ("One less thing to worry about.") is the existing completion toast
    { id: 'several-done',        group: 'progress', label: 'Several tasks completed',      test: f => f.deadlines.completed >= SEVERAL_TASKS },
    { id: 'semester-completed',  group: 'forward',  label: 'Semester plan completed',      test: f => f.plannedSemesters.some(s => s.total > 0 && s.graded >= s.total) },
    { id: 'returned',            group: 'forward',  label: 'Returned to update your records', event: true }
  ];
  const BY_ID = {};
  ACHIEVEMENTS.forEach(a => { BY_ID[a.id] = a; });

  const n = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

  // facts come from the app (real data). Unknown or missing values become 0 / false / [].
  function normaliseFacts(x) {
    const f = x || {};
    const d = f.deadlines || {};
    return {
      gradedCount: n(f.gradedCount),
      courseRows: n(f.courseRows),
      hasStanding: !!f.hasStanding,
      profileComplete: !!f.profileComplete,
      plannedSemesters: Array.isArray(f.plannedSemesters)
        ? f.plannedSemesters.filter(s => s && typeof s === 'object').map(s => ({ total: n(s.total), graded: n(s.graded) }))
        : [],
      deadlines: { total: n(d.total), completed: n(d.completed) }
    };
  }

  // Stored value -> { seen: [known unique ids] }, or null when nothing valid is stored yet.
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Array.isArray(raw.seen)) return null;
    const seen = [];
    raw.seen.forEach(id => { if (typeof id === 'string' && BY_ID[id] && seen.indexOf(id) === -1) seen.push(id); });
    return { seen };
  }

  const derivedReached = facts => ACHIEVEMENTS.filter(a => !a.event && a.test(facts)).map(a => a.id);

  // Everything the student has reached, in catalog order: what the records show now, plus remembered events.
  function reached(factsIn, progressIn) {
    const facts = normaliseFacts(factsIn), p = sanitize(progressIn);
    const now = new Set(derivedReached(facts));
    return ACHIEVEMENTS.filter(a => (a.event ? !!(p && p.seen.indexOf(a.id) !== -1) : now.has(a.id))).map(a => a.id);
  }

  // What to do after the student's records changed.
  //   progress: the stored value (or undefined the very first time)
  //   opts.returned: true when this session began after a break and the student has now changed their records
  // -> { progress, changed, baseline, newIds, toast }
  function detect(factsIn, progressIn, opts) {
    const facts = normaliseFacts(factsIn), o = opts || {};
    const p = sanitize(progressIn);
    const now = derivedReached(facts);
    if (!p) return { progress: { seen: now }, changed: true, baseline: true, newIds: [], toast: null };   // silent first look
    const seen = p.seen.slice();
    const fresh = now.filter(id => seen.indexOf(id) === -1);
    if (o.returned && seen.indexOf('returned') === -1) fresh.push('returned');
    if (!fresh.length) return { progress: p, changed: false, baseline: false, newIds: [], toast: null };
    fresh.forEach(id => seen.push(id));
    // one line at most, in catalog order, even if several things became true at once
    const withToast = ACHIEVEMENTS.find(a => fresh.indexOf(a.id) !== -1 && a.toast);
    return { progress: { seen }, changed: true, baseline: false, newIds: fresh, toast: withToast ? withToast.toast : null };
  }

  // Only groups that have something reached are returned (nothing about what is still ahead).
  function groups(factsIn, progressIn) {
    const ids = new Set(reached(factsIn, progressIn));
    return GROUPS.map(g => ({ id: g.id, label: g.label, items: ACHIEVEMENTS.filter(a => a.group === g.id && ids.has(a.id)).map(a => ({ id: a.id, label: a.label })) }))
      .filter(g => g.items.length);
  }

  const plural = (k, one, many) => k + ' ' + (k === 1 ? one : many);

  // Short factual lines about where things stand. Present state only (course records carry no dates, so
  // "recently added" cannot be claimed). Returns [] when there is nothing to say.
  function snapshot(factsIn) {
    const f = normaliseFacts(factsIn), out = [];
    const planned = f.plannedSemesters.filter(s => s.total > 0);
    if (planned.length) out.push(plural(planned.length, 'semester', 'semesters') + ' planned \u00b7 ' + plural(planned.reduce((a, s) => a + s.total, 0), 'course', 'courses') + ' placed');
    // Graded courses only: the total of course records includes the whole degree list, which says nothing about progress.
    if (f.gradedCount > 0) out.push(plural(f.gradedCount, 'course', 'courses') + ' graded');
    return out;
  }

  // Cycle 7: 'Today' / 'Yesterday' for a recent completion, otherwise null (the caller formats the date).
  function dayLabel(ms, nowMs) {
    if (!Number.isFinite(ms) || !Number.isFinite(nowMs)) return null;
    const start = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
    const diff = Math.round((start(nowMs) - start(ms)) / 864e5);
    return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : null;
  }

  // The one opening line of the section: addressed to the student by name when there is one, and only when
  // something has actually been reached (an empty section says nothing about what is missing).
  function lead(name, hasAny) {
    if (!hasAny) return '';
    const nm = String(name == null ? '' : name).replace(/\s+/g, ' ').trim().slice(0, 40);
    return nm ? 'This is what you\u2019ve done so far, ' + nm + '.' : 'This is what you\u2019ve done so far.';
  }

  root.GradacusProgressCore = { SEVERAL_TASKS, GROUPS, ACHIEVEMENTS, normaliseFacts, sanitize, reached, detect, groups, snapshot, dayLabel, lead };
})(typeof globalThis !== 'undefined' ? globalThis : this);
