import { describe, it, expect } from 'vitest';
import '../brand-voice.js';
import '../dashboard-core.js';

const C = globalThis.GradacusDashboardCore;
const base = { hasProfileName: true, semester: 3, courseRows: 0, gradedCount: 0, hasStanding: false, priorPartial: false,
  deadlines: { open: 0, overdue: 0, approaching: 0, completed: 0 }, plannedSemesters: [] };
const facts = o => Object.assign({}, base, o, { deadlines: Object.assign({}, base.deadlines, (o && o.deadlines) || {}) });

describe('timeOfDay', () => {
  it.each([[0, 'evening'], [4, 'evening'], [5, 'morning'], [11, 'morning'], [12, 'afternoon'], [16, 'afternoon'], [17, 'evening'], [23, 'evening']])('hour %i -> %s', (h, t) => {
    expect(C.timeOfDay(h)).toBe(t);
  });
  it('falls back safely on bad input', () => {
    expect(C.timeOfDay(undefined)).toBe('morning');
    expect(C.timeOfDay(24)).toBe('morning');
    expect(C.timeOfDay(-1)).toBe('morning');
  });
});

describe('greeting', () => {
  it('uses the spec wording for each time of day', () => {
    expect(C.greeting({ name: 'Rafi', hour: 8 })).toMatchObject({ heading: 'Good morning, Rafi.', support: 'Ready for a new day?' });
    expect(C.greeting({ name: 'Rafi', hour: 14 })).toMatchObject({ heading: 'Good afternoon, Rafi.', support: 'Let\u2019s see how things are progressing.' });
    expect(C.greeting({ name: 'Rafi', hour: 20 })).toMatchObject({ heading: 'Good evening, Rafi.', support: 'A quiet moment to review your progress.' });
  });
  it('new and returning users', () => {
    expect(C.greeting({ name: 'Rafi', hour: 9, kind: 'new' })).toMatchObject({ heading: 'Welcome, Rafi.', support: 'Your academic space is ready.' });
    expect(C.greeting({ name: 'Rafi', hour: 9, kind: 'returning' })).toMatchObject({ heading: 'Welcome back, Rafi.', support: 'Pick up wherever you left off.' });
    expect(C.greeting({ name: 'Rafi', hour: 9, kind: 'inactive' })).toMatchObject({ heading: 'Welcome back, Rafi.', support: 'Pick up wherever you left off.' });
  });
  it.each([undefined, null, '', '   ', 42])('never shows an awkward greeting without a name (%s)', n => {
    const g = C.greeting({ name: n, hour: 9 });
    expect(g.heading).toBe('Good morning.');
    expect(g.heading).not.toMatch(/undefined|null|,\s*\./);
    expect(C.greeting({ name: n, hour: 9, kind: 'new' }).heading).toBe('Welcome.');
    expect(C.greeting({ name: n, hour: 9, kind: 'returning' }).heading).toBe('Welcome back.');
  });
  it('is deterministic: same input, same greeting', () => {
    const a = C.greeting({ name: 'Nadia', hour: 13, kind: 'regular' });
    for (let i = 0; i < 20; i++) expect(C.greeting({ name: 'Nadia', hour: 13, kind: 'regular' })).toEqual(a);
  });
  it('keeps unusual names intact (no markup interpretation here, escaping is the renderer\'s job)', () => {
    expect(C.greeting({ name: 'Jos\u00e9 Mar\u00eda', hour: 9 }).heading).toBe('Good morning, Jos\u00e9 Mar\u00eda.');
  });
});

describe('visit history', () => {
  it('local day string', () => {
    expect(C.localDay(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12');
    expect(C.localDay('garbage')).toBeNull();
  });
  it('daysBetween ignores bad input and never goes negative', () => {
    expect(C.daysBetween('2026-12-01', '2026-12-12')).toBe(11);
    expect(C.daysBetween('2026-12-12', '2026-12-01')).toBe(0);
    expect(C.daysBetween('nope', '2026-12-01')).toBeNull();
    expect(C.daysBetween('2026-02-30', '2026-03-01')).toBeNull();
  });
  it('first ever visit of a new account records firstDay', () => {
    const r = C.touchActivity(undefined, '2026-12-12', { isNew: true });
    expect(r).toEqual({ activity: { firstDay: '2026-12-12', lastDay: '2026-12-12', prevDay: null }, changed: true });
  });
  it('an existing user with no record is never treated as new', () => {
    const r = C.touchActivity(undefined, '2026-12-12', { isNew: false });
    expect(r.activity.firstDay).toBeNull();
    expect(C.visitKind(r.activity, '2026-12-12')).toBe('regular');
  });
  it('a refresh on the same day changes nothing (greeting cannot flip)', () => {
    const a = { firstDay: '2026-12-01', lastDay: '2026-12-12', prevDay: '2026-12-01' };
    const r = C.touchActivity(a, '2026-12-12');
    expect(r.changed).toBe(false);
    expect(r.activity).toEqual(a);
  });
  it('a new day moves lastDay into prevDay', () => {
    const r = C.touchActivity({ firstDay: '2026-12-01', lastDay: '2026-12-05', prevDay: null }, '2026-12-12');
    expect(r.activity).toEqual({ firstDay: '2026-12-01', lastDay: '2026-12-12', prevDay: '2026-12-05' });
    expect(r.changed).toBe(true);
  });
  it('visitKind: new all of the first day, then regular / returning / inactive by gap', () => {
    const k = (first, prev, today) => C.visitKind({ firstDay: first, lastDay: today, prevDay: prev }, today);
    expect(k('2026-12-12', null, '2026-12-12')).toBe('new');
    expect(k('2026-12-01', '2026-12-11', '2026-12-12')).toBe('regular');
    expect(k('2026-12-01', '2026-12-09', '2026-12-12')).toBe('returning');   // 3 days
    expect(k('2026-11-01', '2026-11-29', '2026-12-12')).toBe('returning');   // 13 days
    expect(k('2026-11-01', '2026-11-28', '2026-12-12')).toBe('inactive');    // 14 days
  });
  it('corrupt stored activity is ignored safely', () => {
    expect(C.visitKind({ firstDay: 5, lastDay: 'x', prevDay: {} }, '2026-12-12')).toBe('regular');
    expect(C.visitKind('str', '2026-12-12')).toBe('regular');
    expect(C.sanitizeActivity([])).toBeNull();
  });
  it('a clock set in the past cannot produce a long absence', () => {
    expect(C.visitKind({ firstDay: '2026-01-01', lastDay: '2026-12-20', prevDay: '2026-12-19' }, '2026-12-12')).toBe('regular');
  });
});

describe('contextMessage', () => {
  it('first-time user with nothing recorded', () => {
    const m = C.contextMessage(facts({}), 'new');
    expect(m.id).toBe('first-time');
    expect(m.text).toBe('Every academic journey starts somewhere. Let\u2019s establish your records.');
  });
  it('a "new" user who already has records is not told they are starting out', () => {
    expect((C.contextMessage(facts({ gradedCount: 2, hasStanding: true, courseRows: 2 }), 'new') || {}).id).not.toBe('first-time');
  });
  it('approaching deadlines state the real count and window', () => {
    const one = C.contextMessage(facts({ deadlines: { open: 2, approaching: 1 } }), 'regular');
    expect(one.id).toBe('approaching');
    expect(one.text).toBe('One deadline is coming up in the next 7 days.');
    expect(C.contextMessage(facts({ deadlines: { open: 4, approaching: 3 } }), 'regular').text).toBe('3 deadlines are coming up in the next 7 days.');
  });
  it('overdue is calm, never framed as failure, and outranks approaching', () => {
    const m = C.contextMessage(facts({ deadlines: { open: 2, overdue: 1, approaching: 1 } }), 'regular');
    expect(m.id).toBe('overdue');
    expect(m.text).not.toMatch(/fail|behind|late|missed|!/i);
    expect(m.text).toBe('This deadline has passed. You can still update its status or review your schedule.');
    expect(C.contextMessage(facts({ deadlines: { open: 3, overdue: 2 } }), 'regular').text).toBe('2 deadlines have passed. You can still update their status or review your schedule.');
  });
  it('a long-ago completion no longer produces a message that would repeat unchanged every day', () => {
    expect(C.contextMessage(facts({ deadlines: { completed: 3 } }), 'regular')).toBeNull();
  });
  it('some graded and the rest still blank is normal (the degree list is mostly future courses): no message', () => {
    expect(C.contextMessage(facts({ gradedCount: 4, hasStanding: true, courseRows: 30 }), 'regular')).toBeNull();
  });
  it('a half-filled prior CGPA entry counts as records started (so it is not called a first visit)', () => {
    expect(C.contextMessage(facts({ priorPartial: true }), 'new').id).toBe('incomplete');
  });
  it('incomplete records: prior CGPA entered without prior credits', () => {
    expect(C.contextMessage(facts({ gradedCount: 1, hasStanding: true, courseRows: 1, priorPartial: true }), 'regular').id).toBe('incomplete');
  });
  it('no upcoming deadlines: no hero message (the Upcoming Deadlines card already says the schedule is clear)', () => {
    expect(C.contextMessage(facts({ gradedCount: 3, hasStanding: true, courseRows: 3 }), 'regular')).toBeNull();
  });
  it('a half-filled previous CGPA entry is explained plainly', () => {
    const m = C.contextMessage(facts({ gradedCount: 1, hasStanding: true, courseRows: 1, priorPartial: true }), 'regular');
    expect(m.text).toBe('Your previous CGPA details are only partly filled in, so they aren\u2019t counted yet. Add the rest whenever you\u2019re ready.');
  });
  it('does not claim a clear schedule while deadlines are open but not near', () => {
    expect(C.contextMessage(facts({ gradedCount: 3, hasStanding: true, courseRows: 3, deadlines: { open: 4 } }), 'regular')).toBeNull();
  });
  it('returns exactly one message (or none)', () => {
    const m = C.contextMessage(facts({ deadlines: { open: 3, overdue: 1, approaching: 1, completed: 2 }, gradedCount: 1, courseRows: 5, hasStanding: true }), 'returning');
    expect(Array.isArray(m)).toBe(false);
    expect(m.id).toBe('overdue');
  });
  it('is deterministic and tolerates garbage', () => {
    const f = facts({ deadlines: { approaching: 1 } });
    expect(C.contextMessage(f, 'regular')).toEqual(C.contextMessage(f, 'regular'));
    expect(() => C.contextMessage(undefined, undefined)).not.toThrow();
    expect(() => C.contextMessage({ deadlines: { open: 'x', overdue: -3 }, gradedCount: NaN }, 'regular')).not.toThrow();
  });
});

describe('milestones', () => {
  it('nothing recorded -> nothing to celebrate (no fabricated achievements)', () => {
    expect(C.milestones(facts({}))).toEqual([]);
    expect(C.milestones(undefined)).toEqual([]);
  });
  it('reports only what has really happened', () => {
    const m = C.milestones(facts({ gradedCount: 1, hasStanding: true, plannedSemesters: [{ number: 4, total: 3, graded: 0 }], deadlines: { completed: 1 } }));
    expect(m).toEqual(['First course record added', 'CGPA calculation recorded', 'First semester planned', 'First deadline completed']);
  });
  it('semester plan completed needs a planned semester that is fully graded', () => {
    expect(C.milestones(facts({ plannedSemesters: [{ number: 2, total: 3, graded: 2 }] }))).not.toContain('Semester plan completed');
    expect(C.milestones(facts({ plannedSemesters: [{ number: 2, total: 3, graded: 3 }] }))).toContain('Semester plan completed');
    expect(C.milestones(facts({ plannedSemesters: [{ number: 2, total: 0, graded: 0 }] }))).toEqual([]);
  });
  it('contains no comparison or ranking language', () => {
    const all = C.milestones(facts({ gradedCount: 1, hasStanding: true, plannedSemesters: [{ number: 1, total: 1, graded: 1 }], deadlines: { completed: 1 } })).join(' ');
    expect(all).not.toMatch(/rank|top|better|than|leaderboard|peers|average/i);
  });
});

describe('contextActions and profileComplete', () => {
  it('offers profile completion only while the essentials are missing', () => {
    expect(C.contextActions(facts({ semester: null }), C.profileComplete(facts({ semester: null }))).map(a => a.label)).toEqual(['Complete Academic Profile', 'Add Courses']);
    expect(C.contextActions(facts({ gradedCount: 2 }), true).map(a => a.label)).toEqual(['Calculate CGPA']);
  });
  it('profileComplete needs a name and an explicit semester', () => {
    expect(C.profileComplete(facts({}))).toBe(true);
    expect(C.profileComplete(facts({ hasProfileName: false }))).toBe(false);
    expect(C.profileComplete(facts({ semester: 0 }))).toBe(false);
    expect(C.profileComplete(undefined)).toBe(false);
  });
});

describe('copy', () => {
  it('fixed intro strings match the brief', () => {
    expect(C.LABEL).toBe('A moment to take stock.');
    expect(C.DESCRIPTION).toBe('See where you stand and what deserves your attention.');
    expect(C.EMPTY.cgpa).toBe('Your academic standing will appear here once you\u2019ve added your course records.');
    expect(C.EMPTY.semester).toBe('Set your current semester to make your academic overview more relevant.');
    expect(C.EMPTY.deadlines).toBe('Your schedule is clear. Enjoy the breathing room. You can add your next academic deadline whenever you\u2019re ready.');
  });
});

describe('greeting style (Cycle 4 preference)', () => {
  it('warm is the default and unchanged', () => {
    expect(C.greeting({ name: 'Rafi', hour: 9 })).toMatchObject({ heading: 'Good morning, Rafi.', support: 'Ready for a new day?' });
    expect(C.greeting({ name: 'Rafi', hour: 9, style: 'warm' })).toEqual(C.greeting({ name: 'Rafi', hour: 9 }));
    expect(C.greeting({ name: 'Rafi', hour: 9, style: 'nonsense' })).toEqual(C.greeting({ name: 'Rafi', hour: 9 }));
  });
  it('simple keeps the salutation and uses plain supporting lines', () => {
    expect(C.greeting({ name: 'Rafi', hour: 9, style: 'simple' })).toMatchObject({ heading: 'Good morning, Rafi.', support: 'Your academic overview is ready.' });
    expect(C.greeting({ name: 'Rafi', hour: 14, style: 'simple' })).toMatchObject({ heading: 'Good afternoon, Rafi.', support: 'View your current progress.' });
    expect(C.greeting({ name: 'Rafi', hour: 20, style: 'simple' })).toMatchObject({ heading: 'Good evening, Rafi.', support: 'View your current progress.' });
  });
  it('simple on a return stays brief; warm keeps the welcome-back line', () => {
    expect(C.greeting({ name: 'Rafi', hour: 9, kind: 'inactive', style: 'simple' })).toMatchObject({ heading: 'Welcome back, Rafi.', support: 'Your academic overview is ready.' });
    expect(C.greeting({ name: 'Rafi', hour: 9, kind: 'inactive', style: 'warm' }).support).toBe('Pick up wherever you left off.');
  });
  it('no name: never a dangling comma or "undefined", in either style', () => {
    ['warm', 'simple'].forEach(style => {
      ['new', 'returning', 'regular'].forEach(kind => {
        const g = C.greeting({ hour: 9, kind, style });
        expect(g.heading).not.toMatch(/undefined|,\s*\./);
      });
    });
  });
});

describe('Cycle 7: messages name the real deadline or semester', () => {
  const day = 864e5, now = new Date(2026, 11, 14, 10, 0).getTime();
  const at = (days, title, course) => ({ title, course, ms: now + days * day });
  const f7 = o => facts(Object.assign({ now }, o));
  it('one overdue deadline is named, with how long ago', () => {
    const m = C.contextMessage(f7({ deadlines: { open: 1, overdue: 1 }, nextOverdue: at(-2, 'Lab 3', 'CSE220') }), 'regular');
    expect(m.id).toBe('overdue');
    expect(m.text).toBe('\u201cLab 3\u201d (CSE220) was due 2 days ago. You can still update its status or review your schedule.');
    expect(m.action.goto).toBe('page-deadlines');
  });
  it('several overdue deadlines give a count and name the most recent', () => {
    const m = C.contextMessage(f7({ deadlines: { open: 3, overdue: 3 }, nextOverdue: at(-1, 'Quiz 2', '') }), 'regular');
    expect(m.text).toContain('3 deadlines have passed, the most recent being \u201cQuiz 2\u201d.');
  });
  it('overdue without details keeps the plain wording', () => {
    const m = C.contextMessage(facts({ deadlines: { open: 1, overdue: 1 } }), 'regular');
    expect(m.id).toBe('overdue');
    expect(m.action).toBeUndefined();
  });
  it('an approaching deadline is named with a relative day, and the rest are counted', () => {
    const one = C.contextMessage(f7({ deadlines: { open: 1, approaching: 1 }, nextDue: at(1, 'Quiz 2', 'MAT215') }), 'regular');
    expect(one.text).toBe('\u201cQuiz 2\u201d (MAT215) is due tomorrow.');
    const three = C.contextMessage(f7({ deadlines: { open: 3, approaching: 3 }, nextDue: at(0, 'Essay', '') }), 'regular');
    expect(three.text).toBe('\u201cEssay\u201d is due today, and 2 more are coming up in the next 7 days.');
  });
  it('a student who has been away is told their records are untouched, not how long they were gone', () => {
    const m = C.contextMessage(f7({}), 'inactive');
    expect(m).toEqual({ id: 'returned', text: 'Your records are just as you left them.' });
  });
  it('a recent completion is acknowledged once, with the next deadline', () => {
    const m = C.contextMessage(f7({ deadlines: { open: 1, completed: 2 }, lastCompleted: at(-1, 'Project', 'CSE110'), nextDue: at(5, 'Report', '') }), 'regular');
    expect(m.id).toBe('completed');
    expect(m.text).toBe('You finished \u201cProject\u201d (CSE110) yesterday. Your next deadline is \u201cReport\u201d, due in 5 days.');
  });
  it('says nothing else is open only when that is true', () => {
    const none = C.contextMessage(f7({ deadlines: { open: 0, completed: 1 }, lastCompleted: at(0, 'Project', '') }), 'regular');
    expect(none.text).toBe('You finished \u201cProject\u201d today. Nothing else is open right now.');
    const far = C.contextMessage(f7({ deadlines: { open: 2, completed: 1 }, lastCompleted: at(0, 'Project', '') }), 'regular');
    expect(far.text).toBe('You finished \u201cProject\u201d today.');
  });
  it('a completion older than three days is not mentioned', () => {
    expect(C.contextMessage(f7({ deadlines: { completed: 1 }, lastCompleted: at(-3, 'Old', '') }), 'regular')).toBeNull();
  });
  it('an earlier semester with ungraded courses is named', () => {
    const m = C.contextMessage(f7({ plannedSemesters: [{ number: 1, total: 4, graded: 4 }, { number: 2, total: 5, graded: 3 }, { number: 3, total: 5, graded: 0 }] }), 'regular');
    expect(m.text).toBe('Semester 2 still has 2 courses without a grade. Adding them keeps your CGPA accurate.');
    const one = C.contextMessage(f7({ plannedSemesters: [{ number: 2, total: 5, graded: 4 }] }), 'regular');
    expect(one.text).toBe('Semester 2 still has 1 course without a grade. Adding it keeps your CGPA accurate.');
  });
  it('the current and future semesters are never nagged about', () => {
    expect(C.contextMessage(f7({ plannedSemesters: [{ number: 3, total: 5, graded: 0 }, { number: 4, total: 5, graded: 0 }] }), 'regular')).toBeNull();
  });
  it('long titles are shortened and whitespace is collapsed', () => {
    const m = C.contextMessage(f7({ deadlines: { open: 1, approaching: 1 }, nextDue: at(1, 'A  very\nlong title '.repeat(8), '') }), 'regular');
    expect(m.text).not.toMatch(/\n|  /);
    expect(m.text).toContain('\u2026');
  });
});
