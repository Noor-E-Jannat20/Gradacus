/* ======================================================================
   Gradacus: personalised dashboard, pure logic (Cycle 2).

   No DOM and no storage in this file, so it can be loaded as a classic <script> in the browser
   (window.GradacusDashboardCore) and imported by the unit tests (src/dashboard-core.test.js).

   What it decides (everything from real data, nothing random):
     - which greeting to show: time of day (local) + visit kind (new / returning / long absence / regular)
     - which single contextual message to show
     - which quiet milestones have really been reached
     - which empty-state wording to use

   Visit history is kept as three local calendar days in state.activity = { firstDay, lastDay, prevDay }.
   It is written at most once per day, so a page refresh never changes the greeting.
   ====================================================================== */
(function (root) {
  'use strict';

  // Shared wording (section intro, empty states) comes from brand-voice.js, which loads first.
  const V = root.GradacusVoice;
  if (!V) { console.error('brand-voice.js did not load; the dashboard copy is disabled.'); return; }

  const DAY_MS = 864e5;
  const RETURNING_AFTER_DAYS = 3;      // 3-13 days since the previous visit -> "Welcome back"
  const INACTIVE_AFTER_DAYS = 14;      // 14+ days -> "Welcome back ... pick up wherever you left off"
  const APPROACHING_DAYS = 7;          // an open deadline due within this window counts as "approaching"

  // The dashboard's section introduction (Cycle 3). The greeting below it is still personal (Cycle 2).
  const LABEL = V.SECTIONS.dashboard.heading;
  const DESCRIPTION = V.SECTIONS.dashboard.description;

  const EMPTY = {
    cgpa: 'Your academic standing will appear here once you\u2019ve added your course records.',
    semester: 'Set your current semester to make your academic overview more relevant.',
    deadlines: V.joinEmpty(V.EMPTY.deadlines),
    grades: 'Your progress will appear here as you enter course grades.',
    progress: 'Degree progress will appear here once you\u2019ve added your course records.',
    semesterPlan: 'No courses are planned for this semester yet.',
    noSemester: 'No semester planned yet. Add a semester in the Degree Roadmap to begin.'
  };

  /* ---------- time and visit history ---------- */

  const pad = n => String(n).padStart(2, '0');
  function localDay(d) {
    const x = d instanceof Date ? d : new Date(d);
    return isNaN(x) ? null : x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
  }
  function validDay(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const p = s.split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    return t.getUTCFullYear() === +p[0] && t.getUTCMonth() === +p[1] - 1 && t.getUTCDate() === +p[2];   // rejects 2026-02-30
  }
  function dayNumber(s) {
    if (!validDay(s)) return null;
    const p = s.split('-');
    return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS);
  }
  // Whole calendar days from a to b (never negative, so a wrong device clock cannot break anything); null if unknown.
  function daysBetween(a, b) {
    const x = dayNumber(a), y = dayNumber(b);
    return x === null || y === null ? null : Math.max(0, y - x);
  }

  // morning 05:00-11:59, afternoon 12:00-16:59, evening 17:00-04:59
  function timeOfDay(hour) {
    const h = Number.isInteger(hour) ? hour : NaN;
    if (!(h >= 0 && h <= 23)) return 'morning';
    if (h >= 5 && h < 12) return 'morning';
    if (h >= 12 && h < 17) return 'afternoon';
    return 'evening';
  }

  function sanitizeActivity(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return {
      firstDay: validDay(raw.firstDay) ? raw.firstDay : null,
      lastDay: validDay(raw.lastDay) ? raw.lastDay : null,
      prevDay: validDay(raw.prevDay) ? raw.prevDay : null
    };
  }

  // Called once when a session starts. Returns the new activity record and whether it changed (so the caller saves only then).
  //  - brand-new account/guest: firstDay = today
  //  - existing user who had no record before this update: firstDay stays unknown (null), so they are never called "new"
  function touchActivity(prev, today, opts) {
    const isNew = !!(opts && opts.isNew);
    const a = sanitizeActivity(prev);
    if (!validDay(today)) return { activity: a, changed: false };
    if (!a) return { activity: { firstDay: isNew ? today : null, lastDay: today, prevDay: null }, changed: true };
    if (a.lastDay === today) return { activity: a, changed: false };
    const next = { firstDay: a.firstDay, lastDay: today, prevDay: a.lastDay };
    return { activity: next, changed: true };
  }

  // 'new' | 'returning' | 'inactive' | 'regular'
  function visitKind(activity, today) {
    const a = sanitizeActivity(activity);
    if (!a || !validDay(today)) return 'regular';
    if (a.firstDay === today) return 'new';
    const gap = daysBetween(a.prevDay, today);
    if (gap === null) return 'regular';
    if (gap >= INACTIVE_AFTER_DAYS) return 'inactive';
    if (gap >= RETURNING_AFTER_DAYS) return 'returning';
    return 'regular';
  }

  /* ---------- greeting ---------- */

  const SALUTE = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' };
  const SUPPORT = {
    morning: 'Ready for a new day?',
    afternoon: 'Let\u2019s see how things are progressing.',
    evening: 'A quiet moment to review your progress.'
  };

  // "Simple and Professional" (Cycle 4 preference). The salutation is the same; the supporting line is plain and factual.
  const SUPPORT_SIMPLE = {
    morning: 'Your academic overview is ready.',
    afternoon: 'View your current progress.',
    evening: 'View your current progress.'
  };

  // name may be empty: the greeting then simply has no name (never "Good morning, ." or "undefined").
  // style: 'warm' (default, the Cycle 2/3 wording) or 'simple'. Any other value is treated as 'warm'.
  function greeting(o) {
    const x = o || {};
    const name = typeof x.name === 'string' ? x.name.replace(/\s+/g, ' ').trim() : '';
    const tod = timeOfDay(x.hour);
    const kind = x.kind || 'regular';
    const simple = x.style === 'simple';
    const withName = lead => lead + (name ? ', ' + name : '') + '.';
    if (kind === 'new') return { heading: withName('Welcome'), support: 'Your academic space is ready.', timeOfDay: tod, kind };
    if (kind === 'returning' || kind === 'inactive') return { heading: withName('Welcome back'), support: simple ? SUPPORT_SIMPLE[tod] : 'Pick up wherever you left off.', timeOfDay: tod, kind };
    return { heading: withName(SALUTE[tod]), support: (simple ? SUPPORT_SIMPLE : SUPPORT)[tod], timeOfDay: tod, kind: 'regular' };
  }

  /* ---------- facts -> contextual message ---------- */

  // facts (built by the app from real data):
  //  { now, hasProfileName, semester (explicit integer >= 1 or null),
  //    courseRows, gradedCount, hasStanding, priorPartial,
  //    deadlines: { open, overdue, approaching, completed },
  //    plannedSemesters: [{ number, total, graded }],
  //    Cycle 7 (all optional; the generic wording is used when they are missing):
  //    now (ms), nextOverdue / nextDue: { title, course, ms }, lastCompleted: { title, course, ms } }
  function normaliseFacts(f) {
    const x = f || {};
    const d = x.deadlines || {};
    const n = v => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    return {
      hasProfileName: !!x.hasProfileName,
      semester: Number.isInteger(x.semester) && x.semester >= 1 ? x.semester : null,
      courseRows: n(x.courseRows),
      gradedCount: n(x.gradedCount),
      hasStanding: !!x.hasStanding,
      priorPartial: !!x.priorPartial,
      deadlines: { open: n(d.open), overdue: n(d.overdue), approaching: n(d.approaching), completed: n(d.completed) },
      plannedSemesters: Array.isArray(x.plannedSemesters) ? x.plannedSemesters.filter(s => s && Number.isInteger(s.number)).map(s => ({ number: s.number, total: n(s.total), graded: n(s.graded) })) : [],
      now: Number.isFinite(x.now) ? x.now : null,
      nextOverdue: item(x.nextOverdue),
      nextDue: item(x.nextDue),
      lastCompleted: item(x.lastCompleted)
    };
  }

  /* ---------- naming a real deadline in a sentence (Cycle 7) ---------- */

  const oneLine = (v, max) => { const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1).trimEnd() + '\u2026' : t; };
  // { title, course, ms } or null. A deadline without a usable time cannot be placed on a calendar day, so it is ignored.
  function item(x) {
    if (!x || typeof x !== 'object' || !Number.isFinite(x.ms)) return null;
    return { title: oneLine(x.title, 48), course: oneLine(x.course, 12), ms: x.ms };
  }
  // \u201cLab 3\u201d (CSE220). Falls back to \u201cdeadline\u201d wording when a title is missing.
  const label = it => (it.title ? '\u201c' + it.title + '\u201d' : 'a deadline') + (it.course ? ' (' + it.course + ')' : '');
  // Whole local calendar days from `fromMs` to `toMs` (negative when it is in the past).
  function calendarDays(toMs, fromMs) {
    const a = dayNumber(localDay(new Date(fromMs))), b = dayNumber(localDay(new Date(toMs)));
    return a === null || b === null ? null : b - a;
  }
  function whenDue(d) { return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : 'in ' + d + ' days'; }
  function whenPast(d) { return d >= 0 ? 'earlier today' : d === -1 ? 'yesterday' : -d + ' days ago'; }
  const RECENT_COMPLETION_DAYS = 3;     // a completion is worth mentioning for this many calendar days

  // Records the student has really started: a counted CGPA, any graded course, or a prior CGPA/credits entry (even if only half filled in).
  const recordsStarted = f => f.hasStanding || f.gradedCount > 0 || f.priorPartial;

  // One message, chosen by priority from real data. Returns { id, text, action? } or null.
  // Cycle 7: messages name the real deadline or semester they are about, every claim comes from the student's
  // records, and a message that would repeat unchanged every day (the old "completed tasks are adding up") is gone.
  function contextMessage(facts, kind) {
    const f = normaliseFacts(facts);
    const k = kind || 'regular';
    const review = { goto: 'page-deadlines', label: 'Review deadlines' };

    if (k === 'new' && !recordsStarted(f) && f.deadlines.open === 0 && f.deadlines.completed === 0)
      return { id: 'first-time', text: 'Every academic journey starts somewhere. Let\u2019s establish your records.' };

    if (f.deadlines.overdue > 0) {
      const o = f.nextOverdue, n = f.deadlines.overdue;
      const d = o && f.now !== null ? calendarDays(o.ms, f.now) : null;
      let text;
      if (o && d !== null) {
        text = n === 1
          ? label(o) + ' was due ' + whenPast(d) + '. ' + V.OVERDUE.text
          : n + ' deadlines have passed, the most recent being ' + label(o) + '. You can still update their status or review your schedule.';
      } else {
        text = (n === 1 ? V.OVERDUE.title : n + ' deadlines have passed.') + ' ' + (n === 1 ? V.OVERDUE.text : 'You can still update their status or review your schedule.');
      }
      return { id: 'overdue', text, action: o ? review : undefined };
    }

    if (f.deadlines.approaching > 0) {
      const u = f.nextDue, n = f.deadlines.approaching;
      const d = u && f.now !== null ? calendarDays(u.ms, f.now) : null;
      if (u && d !== null) {
        const more = n - 1;
        return { id: 'approaching', action: review,
          text: label(u) + ' is due ' + whenDue(d) + (more > 0 ? ', and ' + more + ' more ' + (more === 1 ? 'is' : 'are') + ' coming up in the next ' + APPROACHING_DAYS + ' days.' : '.') };
      }
      return { id: 'approaching', text: (n === 1 ? 'One deadline is' : n + ' deadlines are') + ' coming up in the next ' + APPROACHING_DAYS + ' days.' };
    }

    // Someone back after a few days is told their records are untouched, not how long they were away.
    if (k === 'returning' || k === 'inactive')
      return { id: 'returned', text: 'Your records are just as you left them.' };

    if (f.lastCompleted && f.now !== null) {
      const d = calendarDays(f.lastCompleted.ms, f.now);
      if (d !== null && d <= 0 && -d < RECENT_COMPLETION_DAYS) {
        const when = d === 0 ? 'today' : d === -1 ? 'yesterday' : -d + ' days ago';
        const tail = f.nextDue && calendarDays(f.nextDue.ms, f.now) !== null
          ? ' Your next deadline is ' + label(f.nextDue) + ', due ' + whenDue(calendarDays(f.nextDue.ms, f.now)) + '.'
          : f.deadlines.open === 0 ? ' Nothing else is open right now.' : '';
        return { id: 'completed', text: 'You finished ' + label(f.lastCompleted) + ' ' + when + '.' + tail };
      }
    }

    // Records that really are unfinished, said specifically. Never about future semesters (those are blank by design).
    if (f.priorPartial)
      return { id: 'incomplete', text: 'Your previous CGPA details are only partly filled in, so they aren\u2019t counted yet. Add the rest whenever you\u2019re ready.' };
    if (f.semester) {
      const past = f.plannedSemesters.filter(s => s.number < f.semester && s.total > s.graded).sort((x, y) => x.number - y.number)[0];
      if (past) {
        const gap = past.total - past.graded;
        return { id: 'incomplete', text: 'Semester ' + past.number + ' still has ' + gap + ' course' + (gap === 1 ? '' : 's') + ' without a grade. Adding ' + (gap === 1 ? 'it' : 'them') + ' keeps your CGPA accurate.' };
      }
    }
    // No "schedule is clear" message here: the Upcoming Deadlines card already says so when nothing is open.
    return null;
  }

  /* ---------- quiet milestones (derived, never stored, never compared) ---------- */

  function milestones(facts) {
    const f = normaliseFacts(facts);
    const out = [];
    if (f.gradedCount > 0) out.push('First course record added');
    if (f.hasStanding) out.push('CGPA calculation recorded');
    if (f.plannedSemesters.some(s => s.total > 0)) out.push('First semester planned');
    if (f.deadlines.completed > 0) out.push('First deadline completed');
    if (f.plannedSemesters.some(s => s.total > 0 && s.graded >= s.total)) out.push('Semester plan completed');
    return out;
  }

  /* ---------- quick actions that fit where the student stands ---------- */

  // Extra, context-specific actions shown ahead of the standing ones (New Deadline / Plan Courses / Academic Resources).
  function contextActions(facts, profileComplete) {
    const f = normaliseFacts(facts);
    const out = [];
    if (!profileComplete) out.push({ label: 'Complete Academic Profile', profile: true });
    out.push(f.gradedCount > 0
      ? { label: 'Calculate CGPA', goto: 'page-cgpa' }
      : { label: 'Add Courses', goto: 'page-cgpa' });
    return out;
  }

  // The profile counts as complete when the three essentials exist: preferred name, an explicit semester, and a profile record.
  function profileComplete(facts) { const f = normaliseFacts(facts); return !!(f.hasProfileName && f.semester); }

  root.GradacusDashboardCore = {
    LABEL, DESCRIPTION, EMPTY, RETURNING_AFTER_DAYS, INACTIVE_AFTER_DAYS, APPROACHING_DAYS,
    localDay, daysBetween, timeOfDay, sanitizeActivity, touchActivity, visitKind,
    greeting, normaliseFacts, contextMessage, milestones, contextActions, profileComplete, calendarDays
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
