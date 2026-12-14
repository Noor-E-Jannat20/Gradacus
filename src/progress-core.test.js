import { describe, it, expect } from 'vitest';
import '../progress-core.js';

const C = globalThis.GradacusProgressCore;
const none = { gradedCount: 0, courseRows: 0, hasStanding: false, profileComplete: false, plannedSemesters: [], deadlines: { total: 0, completed: 0 } };
const f = o => ({ ...none, ...o, deadlines: { ...none.deadlines, ...((o && o.deadlines) || {}) } });

describe('what counts as reached (from real records only)', () => {
  it('a brand-new student has reached nothing, and nothing is listed for them', () => {
    expect(C.reached(none, null)).toEqual([]);
    expect(C.groups(none, null)).toEqual([]);
  });
  it('first course record needs a real grade (suggested courses with no grades do not count)', () => {
    expect(C.reached(f({ courseRows: 40 }), null)).toEqual([]);
    expect(C.reached(f({ courseRows: 40, gradedCount: 1 }), null)).toContain('first-course');
  });
  it('first semester planned needs a course placed (empty roadmap blocks do not count)', () => {
    expect(C.reached(f({ plannedSemesters: [{ total: 0, graded: 0 }] }), null)).not.toContain('first-semester');
    expect(C.reached(f({ plannedSemesters: [{ total: 2, graded: 0 }] }), null)).toContain('first-semester');
  });
  it('semester plan completed: every planned course graded', () => {
    expect(C.reached(f({ plannedSemesters: [{ total: 3, graded: 2 }] }), null)).not.toContain('semester-completed');
    expect(C.reached(f({ plannedSemesters: [{ total: 3, graded: 3 }] }), null)).toContain('semester-completed');
  });
  it('several tasks completed starts at the documented threshold', () => {
    expect(C.reached(f({ deadlines: { total: 9, completed: C.SEVERAL_TASKS - 1 } }), null)).not.toContain('several-done');
    expect(C.reached(f({ deadlines: { total: 9, completed: C.SEVERAL_TASKS } }), null)).toContain('several-done');
  });
  it('profile, CGPA and deadlines', () => {
    const r = C.reached(f({ profileComplete: true, hasStanding: true, deadlines: { total: 2, completed: 1 } }), null);
    expect(r).toEqual(expect.arrayContaining(['profile-complete', 'first-cgpa', 'deadlines-started', 'first-deadline-done']));
  });
  it('bad input is treated as nothing reached, never an error', () => {
    [undefined, null, {}, { gradedCount: 'x', plannedSemesters: 'no', deadlines: null }, { gradedCount: -4 }].forEach(v => expect(C.reached(v, null)).toEqual([]));
  });
  it('the event achievement is reached only once remembered, and unknown ids are ignored', () => {
    expect(C.reached(none, { seen: ['returned', 'made-up'] })).toEqual(['returned']);
    expect(C.reached(none, { seen: ['made-up'] })).toEqual([]);
  });
});

describe('detect: recognition only when something genuinely happens, once', () => {
  it('the first look at an account silently records what is already true (no toast, ever, for old history)', () => {
    const r = C.detect(f({ gradedCount: 12, plannedSemesters: [{ total: 4, graded: 4 }] }), undefined);
    expect(r.baseline).toBe(true);
    expect(r.toast).toBeNull();
    expect(r.progress.seen).toEqual(expect.arrayContaining(['first-course', 'first-semester']));
  });
  it('a brand-new student gets a baseline of nothing, so their first real event is recognised', () => {
    const base = C.detect(none, undefined);
    expect(base.progress.seen).toEqual([]);
    const r = C.detect(f({ gradedCount: 1 }), base.progress);
    expect(r.toast).toBe('Every beginning counts.');
    expect(r.newIds).toEqual(['first-course']);
  });
  it('first semester planned gets its own line', () => {
    const r = C.detect(f({ plannedSemesters: [{ total: 1, graded: 0 }] }), { seen: [] });
    expect(r.toast).toBe('You\u2019ve started charting the road ahead.');
  });
  it('never repeats: the same event does not recognise twice, even after removing and re-adding', () => {
    let p = C.detect(f({ gradedCount: 1 }), { seen: [] }).progress;
    expect(C.detect(f({ gradedCount: 1 }), p)).toMatchObject({ changed: false, toast: null });
    expect(C.detect(none, p)).toMatchObject({ changed: false, toast: null });            // everything removed: nothing said, nothing lost
    expect(C.detect(f({ gradedCount: 1 }), p)).toMatchObject({ changed: false, toast: null });   // added again: not new
  });
  it('several things at once give one line at most, and all are remembered', () => {
    const r = C.detect(f({ gradedCount: 1, hasStanding: true, plannedSemesters: [{ total: 1, graded: 0 }] }), { seen: [] });
    expect(r.toast).toBe('Every beginning counts.');
    expect(r.progress.seen).toEqual(expect.arrayContaining(['first-course', 'first-cgpa', 'first-semester']));
  });
  it('achievements without a message are remembered but silent (completing a deadline already has its own toast)', () => {
    const r = C.detect(f({ deadlines: { total: 1, completed: 1 } }), { seen: [] });
    expect(r.toast).toBeNull();
    expect(r.progress.seen).toEqual(expect.arrayContaining(['first-deadline-done']));
  });
  it('returning after a break and updating records is earned once', () => {
    const r1 = C.detect(none, { seen: [] }, { returned: true });
    expect(r1.newIds).toEqual(['returned']);
    expect(r1.toast).toBeNull();
    expect(C.detect(none, r1.progress, { returned: true })).toMatchObject({ changed: false });
  });
  it('does not mutate the stored value it is given', () => {
    const p = Object.freeze({ seen: Object.freeze([]) });
    expect(() => C.detect(f({ gradedCount: 1 }), p)).not.toThrow();
  });
  it('garbage stored progress is treated like a first look', () => {
    expect(C.detect(none, 'oops').baseline).toBe(true);
    expect(C.detect(none, { seen: 'no' }).baseline).toBe(true);
  });
});

describe('what the section shows', () => {
  it('lists only reached achievements, grouped, with nothing about what is still ahead', () => {
    const g = C.groups(f({ gradedCount: 2, deadlines: { total: 3, completed: 1 } }), { seen: [] });
    expect(g.map(x => x.id)).toEqual(['start', 'plan', 'progress']);
    const all = g.flatMap(x => x.items.map(i => i.label)).join(' ');
    expect(all).not.toMatch(/not yet|locked|remaining|next|streak|level|rank|score|points/i);
  });
  it('snapshot states present facts only, with correct singular/plural', () => {
    expect(C.snapshot(none)).toEqual([]);
    expect(C.snapshot(f({ courseRows: 1, gradedCount: 1, plannedSemesters: [{ total: 1, graded: 0 }] }))).toEqual(['1 semester planned \u00b7 1 course placed', '1 course graded']);
    expect(C.snapshot(f({ courseRows: 12, gradedCount: 7, plannedSemesters: [{ total: 3 }, { total: 4 }, { total: 0 }] }))).toEqual(['2 semesters planned \u00b7 7 courses placed', '7 courses graded']);
  });
  it('wording never compares, ranks or pressures', () => {
    const text = JSON.stringify(C.ACHIEVEMENTS.map(a => [a.label, a.toast || '']));
    expect(text).not.toMatch(/rank|leaderboard|behind|ahead of|streak|compared|top \d|only \d|hurry|don.t miss/i);
  });
});

describe('Cycle 7: personal wording in the Progress section', () => {
  const noon = new Date(2026, 11, 14, 12, 0).getTime();
  it('dayLabel names today and yesterday only, by local calendar day', () => {
    expect(C.dayLabel(new Date(2026, 11, 14, 0, 5).getTime(), noon)).toBe('Today');
    expect(C.dayLabel(new Date(2026, 11, 13, 23, 55).getTime(), noon)).toBe('Yesterday');
    expect(C.dayLabel(new Date(2026, 11, 11, 9, 0).getTime(), noon)).toBeNull();
    expect(C.dayLabel(NaN, noon)).toBeNull();
  });
  it('the opening line uses the name, and is empty when nothing has been reached', () => {
    expect(C.lead('Rafi', true)).toBe('This is what you\u2019ve done so far, Rafi.');
    expect(C.lead('', true)).toBe('This is what you\u2019ve done so far.');
    expect(C.lead('Rafi', false)).toBe('');
  });
});
