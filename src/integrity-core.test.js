import { describe, it, expect } from 'vitest';
import '../integrity-core.js';

const I = globalThis.GradacusIntegrity;
const ids = () => { let n = 0; return () => 'new-' + (++n); };
const course = (o = {}) => ({ id: 'c1', code: 'CSE110', credits: 3, grade: 'A', included: true, replaced: false, repeatOf: null, ...o });
const base = (o = {}) => ({ program: '136', priorCgpa: '', priorCredits: '', courses: [], planner: { program: 'CSE', activeSemesterId: null, semesters: [] }, customCourses: {}, ...o });

describe('credits', () => {
  it.each([[3, 3], ['3', 3], ['1.5', 1.5], [' 4 ', 4], [0.5, 0.5], [30, 30]])('accepts %s', (v, n) => {
    expect(I.parseCredits(v)).toMatchObject({ ok: true, value: n });
  });
  it.each([
    ['', 'empty'], [null, 'empty'], [undefined, 'empty'], ['   ', 'empty'],
    ['abc', 'not-a-number'], ['3abc', 'not-a-number'], ['1e500', 'not-a-number'], [NaN, 'not-a-number'], [Infinity, 'not-a-number'], [{}, 'not-a-number'],
    [0, 'not-positive'], ['-3', 'not-positive'], [31, 'too-large'], ['999', 'too-large']
  ])('rejects %j (%s)', (v, reason) => {
    const r = I.parseCredits(v);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe(reason);
  });
});

describe('previous record', () => {
  it('empty means "not provided"', () => {
    expect(I.parsePriorCgpa('')).toMatchObject({ ok: true, empty: true });
    expect(I.parsePriorCredits(undefined)).toMatchObject({ ok: true, empty: true });
  });
  it.each([['0', 0], ['4', 4], ['3.42', 3.42]])('CGPA %s is accepted', (v, n) => expect(I.parsePriorCgpa(v)).toMatchObject({ ok: true, value: n }));
  it.each(['4.01', '-0.1', '99', 'x', '3,4'])('CGPA %s is rejected', v => expect(I.parsePriorCgpa(v).ok).toBe(false));
  it.each(['-1', '401', 'many'])('credits %s is rejected', v => expect(I.parsePriorCredits(v).ok).toBe(false));

  it('usable only when both are valid and credits are above zero', () => {
    expect(I.effectivePrior({ priorCgpa: '3.4', priorCredits: '60' })).toMatchObject({ usable: true, cgpa: 3.4, credits: 60 });
    expect(I.effectivePrior({ priorCgpa: '', priorCredits: '' })).toMatchObject({ usable: false, problem: null });
    expect(I.effectivePrior({ priorCgpa: '3.4', priorCredits: '' })).toMatchObject({ usable: false, problem: 'incomplete' });
    expect(I.effectivePrior({ priorCgpa: '', priorCredits: '60' })).toMatchObject({ usable: false, problem: 'incomplete' });
    expect(I.effectivePrior({ priorCgpa: '9', priorCredits: '60' })).toMatchObject({ usable: false, problem: 'cgpa-invalid' });
    expect(I.effectivePrior({ priorCgpa: '3', priorCredits: '-5' })).toMatchObject({ usable: false, problem: 'credits-invalid' });
    expect(I.effectivePrior({ priorCgpa: '3', priorCredits: '0' })).toMatchObject({ usable: false, problem: null });
  });
  it('a bad previous CGPA can no longer inflate the result: it is never usable', () => {
    expect(I.effectivePrior({ priorCgpa: '99', priorCredits: '120' }).usable).toBe(false);
  });
});

describe('which courses count', () => {
  it('counts a graded, included course with usable credits', () => expect(I.courseStatus(course())).toMatchObject({ counts: true, credits: 3 }));
  it.each([
    [{ grade: '' }, 'no-grade'], [{ grade: 'Z' }, 'grade-unknown'], [{ grade: 'P' }, 'grade-unknown'],
    [{ credits: 'x' }, 'credits-invalid'], [{ credits: -1 }, 'credits-invalid'],
    [{ included: false }, 'excluded-by-student'], [{ replaced: true }, 'excluded-by-student']
  ])('%j does not count (%s)', (o, reason) => expect(I.courseStatus(course(o))).toMatchObject({ counts: false, reason }));
});

describe('inspectState reads and reports, and never changes anything', () => {
  it('a healthy record set has no issues', () => {
    expect(I.inspectState(base({ courses: [course()], priorCgpa: '3.2', priorCredits: '30' }))).toEqual([]);
  });
  it('reports each problem with an area, code and id, and keeps the record', () => {
    const s = base({ courses: [course({ id: 'a', credits: 'x' }), course({ id: 'b', grade: 'Q' })], priorCgpa: '7', priorCredits: '10' });
    const before = JSON.stringify(s);
    const codes = I.inspectState(s).map(i => i.code).sort();
    expect(codes).toEqual(['credits-invalid', 'grade-unknown', 'prior-cgpa-invalid']);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('flags an incomplete previous record', () => {
    expect(I.inspectState(base({ priorCgpa: '3.1' })).map(i => i.code)).toContain('prior-incomplete');
  });
  it('flags an unrecognised program', () => {
    expect(I.inspectState(base({ program: 'abc' })).map(i => i.code)).toContain('invalid-program');
  });
  it('flags deadlines without a valid due date or title', () => {
    const s = base({ deadlines: { items: [{ id: 'd1', title: 'Quiz', due: 'soon' }, { id: 'd2', title: '', due: '2027-01-05T10:00' }, { id: 'd3', title: 'OK', due: '2027-01-05T10:00' }] } });
    expect(I.inspectState(s).map(i => i.code).sort()).toEqual(['due-invalid', 'title-missing']);
  });
  it('rejects impossible dates such as 2027-02-31 only if the engine does', () => {
    expect(I.isValidDue('2027-13-45T10:00')).toBe(false);
    expect(I.isValidDue('2027-01-05T10:00')).toBe(true);
    expect(I.isValidDue('2027-01-05')).toBe(true);
    expect(I.isValidDue('')).toBe(false);
    expect(I.isValidDue(null)).toBe(false);
  });
  it('the summary contains counts only: no codes, grades or dates', () => {
    const s = base({ courses: [course({ id: 'a', code: 'SECRET999', credits: 'x' })] });
    const text = JSON.stringify(I.summarize(I.inspectState(s)));
    expect(text).not.toContain('SECRET999');
    expect(text).toContain('credits-invalid');
  });
  it('describes a problem in plain words using the course code the student typed', () => {
    const [i] = I.inspectState(base({ courses: [course({ credits: '' })] }));
    expect(I.describeIssue(i)).toBe('CSE110 has no usable credit value, so it is not counted.');
  });
});

describe('repairShape keeps every record', () => {
  it('is a no-op on healthy records, and idempotent', () => {
    const s = base({ courses: [course(), course({ id: 'c2', code: 'CSE111' })] });
    const before = JSON.stringify(s);
    expect(I.repairShape(s, { newId: ids() }).repairs).toEqual([]);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('drops an exact duplicate of a course (what a double-applied sync leaves)', () => {
    const s = base({ courses: [course(), course()] });
    const r = I.repairShape(s, { newId: ids() });
    expect(s.courses).toHaveLength(1);
    expect(r.repairs).toEqual([{ area: 'course', code: 'duplicate-dropped' }]);
  });
  it('keeps two DIFFERENT courses that share an id, giving the second a new id: no grade is lost', () => {
    const s = base({ courses: [course({ grade: 'A' }), course({ grade: 'B' })] });
    I.repairShape(s, { newId: ids() });
    expect(s.courses.map(c => c.grade)).toEqual(['A', 'B']);
    expect(new Set(s.courses.map(c => c.id)).size).toBe(2);
  });
  it('gives an id to a course that has none, keeping its grade and credits', () => {
    const s = base({ courses: [{ code: 'MAT110', credits: 3, grade: 'B+', included: true }] });
    I.repairShape(s, { newId: ids() });
    expect(s.courses[0]).toMatchObject({ id: 'new-1', code: 'MAT110', credits: 3, grade: 'B+' });
  });
  it('does NOT change invalid credits or grades: they are preserved and reported instead', () => {
    const s = base({ courses: [course({ credits: 'x', grade: 'Q' })] });
    I.repairShape(s, { newId: ids() });
    expect(s.courses[0]).toMatchObject({ credits: 'x', grade: 'Q' });
  });
  it('removes only entries that are not records at all', () => {
    const s = base({ courses: [null, 'x', course()] });
    I.repairShape(s, { newId: ids() });
    expect(s.courses).toHaveLength(1);
  });
  it('repairs the roadmap: duplicate course codes inside a semester, bad active semester', () => {
    const s = base({ planner: { program: 'CSE', activeSemesterId: 'gone', semesters: [{ id: 's1', number: 1, label: 'S1', codes: ['CSE110', 'CSE110', 7, 'MAT110'] }] } });
    I.repairShape(s, { newId: ids() });
    expect(s.planner.semesters[0].codes).toEqual(['CSE110', 'MAT110']);
    expect(s.planner.activeSemesterId).toBeNull();
  });
  it('keeps a semester whose course list is missing, with an empty list', () => {
    const s = base({ planner: { program: 'CSE', activeSemesterId: null, semesters: [{ id: 's1', number: 1, label: 'S1' }] } });
    I.repairShape(s, { newId: ids() });
    expect(s.planner.semesters).toHaveLength(1);
    expect(s.planner.semesters[0].codes).toEqual([]);
  });
  it('repairs deadlines: duplicate items, bad reminders, progress range, preferences', () => {
    const it1 = { id: 'd1', title: 'Quiz', due: '2027-01-05T10:00', reminders: [1440, 'x', -5, 60], progress: 140, subtasks: 'no' };
    const s = base({ deadlines: { items: [it1, { ...it1 }], courses: [], customTypes: [], prefs: { urgentH: 5, defRem: ['x'], period: -2, view: 'grid' } } });
    I.repairShape(s, { newId: ids() });
    const d = s.deadlines;
    expect(d.items).toHaveLength(1);
    expect(d.items[0].reminders).toEqual([1440, 60]);
    expect(d.items[0].progress).toBe(100);
    expect(d.items[0].subtasks).toEqual([]);
    expect(d.prefs).toMatchObject({ urgentH: 48, defRem: [1440, 60], period: 14, view: 'list' });
  });
  it('restores a missing program from the roadmap rather than guessing', () => {
    const s = base({ program: undefined });
    I.repairShape(s, { newId: ids() });
    expect(s.program).toBe('136');
    const t = base({ program: 'zzz', planner: { program: 'unknown', semesters: [] } });
    I.repairShape(t, { newId: ids() });
    expect(t.program).toBe('zzz');            // not guessed; reported by inspectState instead
  });
  it('preserves historical records: nothing with content is ever deleted', () => {
    const s = base({
      priorCgpa: '3.5', priorCredits: '90',
      courses: [course({ id: 'h1', grade: 'F', replaced: true }), course({ id: 'h2', grade: 'A', repeatOf: 'h1' }), course({ id: 'h3', grade: 'W' })]
    });
    I.repairShape(s, { newId: ids() });
    expect(s.courses.map(c => c.id)).toEqual(['h1', 'h2', 'h3']);
    expect(s.priorCgpa).toBe('3.5');
  });
});

describe('checkWritable blocks only what would make the account unreadable', () => {
  it('accepts normal and partly-invalid records', () => {
    expect(I.checkWritable(base({ courses: [course({ credits: 'x' })] })).ok).toBe(true);
  });
  it.each([
    [null, 'not-an-object'], [[], 'not-an-object'], [{ courses: 'no' }, 'courses-missing'],
    [{ courses: [], planner: { semesters: 'x' } }, 'planner-malformed'],
    [{ courses: [], deadlines: { items: {} } }, 'deadlines-malformed']
  ])('refuses %j', (s, reason) => expect(I.checkWritable(s)).toEqual({ ok: false, reason }));
  it('refuses records that cannot be serialised', () => {
    const s = base(); s.self = s;
    expect(I.checkWritable(s).reason).toBe('not-serialisable');
  });
});
