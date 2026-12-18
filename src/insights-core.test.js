// Cycle 11: historical analysis, comparisons and observations. The oracle for "does it match the records" is an
// independent brute-force CGPA written here, not the module under test.
import { describe, it, expect } from 'vitest';
import '../integrity-core.js';
import '../insights-core.js';

const I = globalThis.GradacusInsights;
const Int = globalThis.GradacusIntegrity;

const POINTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 };
const ORDER = Object.keys(POINTS);
const point = l => (l in POINTS ? POINTS[l] : null);

// The app's own arithmetic (computeStats shares tallyCourses with this test double). Kept identical in order of operations.
function tally(rows, init) {
  let qualityPoints = init ? init.qualityPoints : 0, attemptedCredits = init ? init.attemptedCredits : 0, earnedCredits = init ? init.earnedCredits : 0, counted = 0;
  rows.forEach(c => {
    const st = Int.courseStatus(c);
    if (!st.counts) return;
    const p = point(c.grade);
    if (p === null) return;
    qualityPoints += p * st.credits; attemptedCredits += st.credits; counted++;
    if (p > 0) earnedCredits += st.credits;
  });
  return { qualityPoints, attemptedCredits, earnedCredits, counted };
}

function priorInit(p) { return { qualityPoints: p.usable ? p.cgpa * p.credits : 0, attemptedCredits: p.usable ? p.credits : 0, earnedCredits: p.usable ? p.credits : 0 }; }
let uid = 0;
const row = (code, grade, o = {}) => Object.assign({ id: 'r' + (++uid), code, credits: 3, grade, included: true, replaced: false, repeatOf: null }, o);
const sem = (number, codes, credits = 3) => ({ id: 's' + number, number, courses: codes.map(c => ({ key: c, code: c, credits })) });

function ctxOf({ courses = [], semesters = [], priorCgpa = '', priorCredits = '' } = {}) {
  const prior = Int.effectivePrior({ priorCgpa, priorCredits });
  const t = tally(courses, priorInit(prior));
  return {
    courses, semesters, prior, priorInit, status: Int.courseStatus, point, tally, scaleOrder: ORDER,
    overall: { cgpa: t.attemptedCredits > 0 ? t.qualityPoints / t.attemptedCredits : null, earnedCredits: t.earnedCredits }
  };
}
const build = o => I.buildHistory(ctxOf(o));

// independent oracle: the CGPA straight from the definition
function oracleCgpa(courses, priorCgpa, priorCredits) {
  let qp = 0, cr = 0;
  const pu = Int.effectivePrior({ priorCgpa, priorCredits });
  if (pu.usable) { qp += pu.cgpa * pu.credits; cr += pu.credits; }
  courses.forEach(c => {
    if (!c.included || c.replaced || !(c.grade in POINTS)) return;
    const n = parseFloat(c.credits);
    if (!(n > 0 && n <= 30)) return;
    qp += POINTS[c.grade] * n; cr += n;
  });
  return cr > 0 ? qp / cr : null;
}

describe('history reconciles with the records', () => {
  const base = () => ({
    priorCgpa: '3.00', priorCredits: '30',
    courses: [row('AAA101', 'A'), row('BBB101', 'B'), row('CCC101', 'B+'), row('DDD101', 'C')],
    semesters: [sem(1, ['AAA101', 'BBB101']), sem(2, ['CCC101', 'DDD101'])]
  });

  it('semester GPA, credits and CGPA after each semester are exact (worked example)', () => {
    const h = build(base());
    expect(h.history.map(s => s.number)).toEqual([1, 2]);
    expect(h.history[0].gpa).toBeCloseTo(3.5, 10);
    expect(h.history[0].attempted).toBe(6);
    expect(h.history[0].earned).toBe(6);
    expect(h.history[0].cumulative.cgpa).toBeCloseTo((90 + 21) / 36, 10);        // 3.0833
    expect(h.history[1].gpa).toBeCloseTo(15.9 / 6, 10);
    expect(h.history[1].cumulative.cgpa).toBeCloseTo((90 + 21 + 15.9) / 42, 10);  // 3.0214
    expect(h.history[1].cumulative.earned).toBe(42);
    expect(h.reconciles).toBe(true);
  });

  it('the last point of the progression equals the overall CGPA when every graded course is placed', () => {
    const h = build(base());
    expect(h.progression.at(-1).cgpa).toBeCloseTo(h.overall.cgpa, 10);
    expect(h.progression[0]).toMatchObject({ kind: 'prior', cgpa: 3 });
  });

  it('every Course History row is accounted for exactly once', () => {
    const o = base(); o.courses.push(row('ZZZ999', 'A'), row('', 'B'));
    const h = build(o);
    const inSems = h.semesters.reduce((a, s) => a + s.rows.length, 0);
    expect(inSems + h.unplaced.rows.length).toBe(o.courses.length);
  });

  it('a graded course no semester lists is reported, kept in the overall CGPA, and kept out of the semester rows', () => {
    const o = base(); o.courses.push(row('ZZZ999', 'A'));
    const h = build(o);
    expect(h.unplaced.counted).toBe(1);
    expect(h.unplaced.rows[0].code).toBe('ZZZ999');
    expect(h.reconciles).toBe(true);
    expect(h.progression.at(-1).cgpa).not.toBeCloseTo(h.overall.cgpa, 6);   // so the page must say why they differ
    expect(I.buildObservations(h).some(x => x.id === 'not-placed')).toBe(true);
  });

  it('matches an independent calculation on 400 random record sets, and every part adds up', () => {
    let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const grades = ['', ...ORDER, 'Z'];
    for (let n = 0; n < 400; n++) {
      const codes = Array.from({ length: 4 + Math.floor(rnd() * 10) }, (_, i) => 'C' + i);
      const courses = [];
      codes.forEach(code => {
        const copies = rnd() < 0.15 ? 2 : 1;
        for (let k = 0; k < copies; k++) {
          const r = row(rnd() < 0.05 ? '' : code, grades[Math.floor(rnd() * grades.length)], {
            credits: [3, 3, 3, 4, 1.5, 0, -2, 'x', '', 45][Math.floor(rnd() * 10)],
            included: rnd() > 0.1, replaced: rnd() < 0.08
          });
          courses.push(r);
        }
      });
      const semesters = []; let at = 0;
      for (let s = 1 + Math.floor(rnd() * 2); at < codes.length && s < 14; s += 1 + Math.floor(rnd() * 2)) {
        const take = 1 + Math.floor(rnd() * 4);
        semesters.push(sem(s, codes.slice(at, at + take).concat(rnd() < 0.1 ? [codes[0]] : []))); at += take;
      }
      const priorCgpa = rnd() < 0.5 ? (rnd() * 4).toFixed(2) : '', priorCredits = priorCgpa ? String(Math.floor(rnd() * 100)) : '';
      const o = { courses, semesters, priorCgpa, priorCredits };
      const h = build(o);
      const want = oracleCgpa(courses, priorCgpa, priorCredits);
      if (want === null) expect(h.overall.cgpa).toBeNull(); else expect(h.overall.cgpa).toBeCloseTo(want, 9);
      expect(h.reconciles).toBe(true);
      expect(h.semesters.reduce((a, s) => a + s.rows.length, 0) + h.unplaced.rows.length).toBe(courses.length);
      const counted = courses.filter(c => Int.courseStatus(c).counts).length;
      expect(h.semesters.reduce((a, s) => a + s.counted, 0) + h.unplaced.counted).toBe(counted);
      const pu = Int.effectivePrior({ priorCgpa, priorCredits });
      const att = h.semesters.reduce((a, s) => a + s.attempted, 0) + h.unplaced.attempted + (pu.usable ? pu.credits : 0);
      const tot = tally(courses, pu.usable ? { qualityPoints: pu.cgpa * pu.credits, attemptedCredits: pu.credits, earnedCredits: pu.credits } : null);
      expect(att).toBeCloseTo(tot.attemptedCredits, 9);
    }
  });
});

describe('figures are written exactly as the CGPA tab writes them', () => {
  it('fmt2 is toFixed(2), including values that sit on a rounding edge', () => {
    [3.075, 1.005, 2.675, 3.0750000000000006, 36.9 / 12, 0, 4, 3.999, 2.345].forEach(x => expect(I.fmt2(x)).toBe(x.toFixed(2)));
    let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let i = 0; i < 5000; i++) { const x = rnd() * 4; expect(I.fmt2(x)).toBe(x.toFixed(2)); }
  });
  it('"the same" means the same as shown: two CGPAs that print alike are not reported as a change', () => {
    const h = build({ courses: [row('A1', 'B'), row('A2', 'B'), row('B1', 'B'), row('B2', 'B')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    expect(I.buildObservations(h).find(o => o.id === 'cgpa-change').text).toContain('the same as');
  });
});

describe('missing grades and incomplete semesters', () => {
  it('a semester with some courses ungraded is "partial" and names what is missing', () => {
    const h = build({ courses: [row('A1', 'B'), row('A2', '')], semesters: [sem(1, ['A1', 'A2', 'A3'])] });
    const s = h.semesters[0];
    expect(s.status).toBe('partial');
    expect(s.missing).toEqual(['A2', 'A3']);     // A3 has no Course History row at all
    expect(s.counted).toBe(1);
    expect(s.gpa).toBeCloseTo(3, 10);
  });
  it('a semester with no grades is a plan, not history', () => {
    const h = build({ courses: [row('A1', '')], semesters: [sem(1, ['A1'])] });
    expect(h.semesters[0].status).toBe('planned');
    expect(h.history).toHaveLength(0);
    expect(h.semesters[0].gpa).toBeNull();
    expect(h.progression).toEqual([]);
  });
  it('an empty roadmap block is not history either', () => {
    expect(build({ courses: [], semesters: [sem(1, [])] }).semesters[0].status).toBe('empty');
  });
  it('no records at all: nothing is invented', () => {
    const h = build({});
    expect(h.hasAnyRecord).toBe(false);
    expect(h.overall.cgpa).toBeNull();
    expect(I.buildObservations(h)).toEqual([]);
    expect(I.defaultPair(h)).toBeNull();
  });
  it('a semester GPA is null, never zero, when nothing in it is graded', () => {
    const h = build({ courses: [row('A1', '')], semesters: [sem(1, ['A1'])] });
    expect(h.semesters[0].gpa).toBeNull();
  });
  it('unusable values are left out, counted as such, and never calculated with', () => {
    const h = build({ courses: [row('A1', 'A', { credits: 'x' }), row('A2', 'Q'), row('A3', 'B')], semesters: [sem(1, ['A1', 'A2', 'A3'])] });
    expect(h.notCounted.invalid).toBe(2);
    expect(h.semesters[0].counted).toBe(1);
    expect(h.semesters[0].gpa).toBeCloseTo(3, 10);
    expect(I.buildObservations(h).some(o => o.id === 'invalid-values')).toBe(true);
  });
  it('an unusable previous record is not used as a starting point', () => {
    const h = build({ priorCgpa: '9', priorCredits: '60', courses: [row('A1', 'B')], semesters: [sem(1, ['A1'])] });
    expect(h.prior.usable).toBe(false);
    expect(h.progression[0].kind).toBe('semester');
    expect(h.history[0].cumulative.cgpa).toBeCloseTo(3, 10);
  });
});

describe('where a course lives', () => {
  it('a course listed in two semesters belongs to the earlier one, and is not counted twice', () => {
    const h = build({ courses: [row('A1', 'A')], semesters: [sem(1, ['A1']), sem(2, ['A1', 'A2'])] });
    expect(h.semesters[0].rows).toHaveLength(1);
    expect(h.semesters[1].rows).toHaveLength(0);
    expect(h.semesters[1].placedCount).toBe(1);   // only A2 is "placed" in semester 2
  });
  it('matching ignores case and spaces in the code', () => {
    const h = build({ courses: [row(' cse110 ', 'A')], semesters: [sem(1, ['CSE110'])] });
    expect(h.semesters[0].counted).toBe(1);
  });
  it('semesters are read in number order whatever order they are given in', () => {
    const h = build({ courses: [row('A1', 'A'), row('B1', 'B')], semesters: [sem(3, ['B1']), sem(1, ['A1'])] });
    expect(h.history.map(s => s.number)).toEqual([1, 3]);
  });
  it('the input records are never changed', () => {
    const o = { courses: [row('A1', 'A'), row('A1', 'B', { replaced: true, included: false })], semesters: [sem(1, ['A1'])], priorCgpa: '3', priorCredits: '30' };
    const before = JSON.stringify(o);
    const h = build(o); I.buildObservations(h); I.compare(h, 'prior', 's:1');
    expect(JSON.stringify(o)).toBe(before);
  });
});

describe('retakes are the recorded changes', () => {
  const mk = () => {
    const first = row('CSE220', 'C', { replaced: true, included: false });
    const again = row('CSE220', 'B+', { repeatOf: first.id });
    return { courses: [first, again], semesters: [sem(3, ['CSE220'])] };
  };
  it('pairs a retake with the attempt it replaced, and only the retake counts', () => {
    const h = build(mk());
    expect(h.retakes).toEqual([{ code: 'CSE220', earlier: { grade: 'C', counts: false }, retake: { grade: 'B+', counts: true }, semester: 3, replaced: true }]);
    expect(h.semesters[0].counted).toBe(1);
    expect(h.semesters[0].gpa).toBeCloseTo(3.3, 10);
    expect(h.notCounted.replaced).toBe(1);
  });
  it('is described in plain words, with both grades', () => {
    const t = I.buildObservations(build(mk())).find(o => o.id === 'retakes').text;
    expect(t).toContain('CSE220: earlier attempt C, retake B+');
    expect(t).toContain('does not count toward the CGPA');
  });
  it('a retake with no grade yet leaves the semester partial', () => {
    const first = row('X1', 'F', { replaced: true, included: false });
    const h = build({ courses: [first, row('X1', '', { repeatOf: first.id }), row('X2', 'A')], semesters: [sem(1, ['X1', 'X2'])] });
    expect(h.semesters[0].status).toBe('partial');
    expect(h.semesters[0].missing).toEqual(['X1']);
  });
});

describe('comparisons stay inside the student\'s own records', () => {
  const two = () => build({
    priorCgpa: '3.00', priorCredits: '30',
    courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', 'C'), row('B3', 'A-')],
    semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2', 'B3'])]
  });
  it('defaults to the latest recorded semester against the one before it', () => {
    expect(I.defaultPair(two())).toEqual({ a: 's:1', b: 's:2' });
  });
  it('with one recorded semester, defaults to the previous record', () => {
    const h = build({ priorCgpa: '3', priorCredits: '30', courses: [row('A1', 'A')], semesters: [sem(1, ['A1'])] });
    expect(I.defaultPair(h)).toEqual({ a: 'prior', b: 's:1' });
  });
  it('reports each measure with a direction in words and an exact difference', () => {
    const c = I.compare(two(), 's:1', 's:2');
    expect(c.ok).toBe(true);
    const gpa = c.metrics.find(m => m.id === 'gpa');
    expect(gpa.a).toBeCloseTo(3.5, 10); expect(gpa.b).toBeCloseTo((3.3 * 3 + 2 * 3 + 3.7 * 3) / 9, 10);   // 3.0 exactly: 27 / 9
    expect(gpa.word).toBe('lower'); expect(gpa.delta).toBeCloseTo(-0.5, 10);
    const att = c.metrics.find(m => m.id === 'attempted');
    expect(att.word).toBe('higher'); expect(att.delta).toBe(3);
  });
  it('compares grade distributions on the letters either period has', () => {
    const c = I.compare(two(), 's:1', 's:2');
    expect(c.gradeRows).toEqual([{ letter: 'A', a: 1, b: 0 }, { letter: 'A-', a: 0, b: 1 }, { letter: 'B+', a: 0, b: 1 }, { letter: 'B', a: 1, b: 0 }, { letter: 'C', a: 0, b: 1 }]);
  });
  it('previous record against a semester compares the CGPA only (no invented GPA for the previous record)', () => {
    const c = I.compare(two(), 'prior', 's:2');
    expect(c.ok).toBe(true);
    expect(c.metrics.map(m => m.id)).toEqual(['cgpa', 'earned']);
    expect(c.gradeRows).toBeNull();
  });
  it('refuses the same period twice and any period that is not in the records', () => {
    const h = two();
    expect(I.compare(h, 's:1', 's:1').ok).toBe(false);
    expect(I.compare(h, 's:1', 's:9').ok).toBe(false);
    expect(I.compare(h, 'someone-else', 's:1').ok).toBe(false);
    expect(I.compare(h, 'rank:top', 's:1').ok).toBe(false);
  });
  it('only offers the student\'s own periods', () => {
    expect(I.periodsAvailable(two()).map(p => p.id)).toEqual(['prior', 's:1', 's:2', 'now']);
  });
  it('a partially graded semester is compared with a caveat, and credit totals are marked not like-for-like', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', '')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    const c = I.compare(h, 's:1', 's:2');
    expect(c.caveats.join(' ')).toContain('Semester 2 has 1 course without a grade');
    expect(c.metrics.find(m => m.id === 'earned').incompleteNote).toBe(true);
  });
  it('a difference smaller than the shown precision is "the same", not a trend', () => {
    const h = build({ courses: [row('A1', 'B'), row('A2', 'B'), row('B1', 'B'), row('B2', 'B')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    const c = I.compare(h, 's:1', 's:2');
    expect(c.metrics.find(m => m.id === 'gpa').word).toBe('the same');
  });
});

describe('observations say only what the records support', () => {
  const sems3 = () => build({
    priorCgpa: '3.00', priorCredits: '30',
    courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', 'C'), row('C1', 'A-'), row('C2', 'A'), row('C3', 'B-')],
    semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2']), sem(3, ['C1', 'C2', 'C3'])]
  });
  const ids = h => I.buildObservations(h).map(o => o.id);

  it('with one recorded semester there is no comparison, and it says what is needed', () => {
    const h = build({ courses: [row('A1', 'A')], semesters: [sem(1, ['A1'])] });
    expect(ids(h)).toContain('need-second-semester');
    ['cgpa-change', 'semester-gpa', 'credits-earned', 'cgpa-span'].forEach(i => expect(ids(h)).not.toContain(i));
    expect(I.buildObservations(h).find(o => o.id === 'need-second-semester').text).toContain('once a second semester has grades');
  });
  it('with two recorded semesters it compares them but does not claim a trend', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', 'C')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    expect(ids(h)).toContain('cgpa-change');
    expect(ids(h)).not.toContain('cgpa-span');
  });
  it('across three or more recorded semesters it states the start and end figures', () => {
    const o = I.buildObservations(sems3()).find(x => x.id === 'cgpa-span');
    expect(o.text).toMatch(/^Across 3 recorded semesters \(Semester 1 to Semester 3\), your CGPA moved from 3\.08 to /);
  });
  it('the CGPA sentence quotes the same two-decimal figures the history shows', () => {
    const h = sems3();
    const o = I.buildObservations(h).find(x => x.id === 'cgpa-change');
    expect(o.text).toContain(I.fmt2(h.history[2].cumulative.cgpa));
    expect(o.text).toContain(I.fmt2(h.history[1].cumulative.cgpa));
  });
  it('a semester GPA is compared only when each semester has enough graded courses', () => {
    const h = build({ courses: [row('A1', 'A'), row('B1', 'C'), row('B2', 'C')], semesters: [sem(1, ['A1']), sem(2, ['B1', 'B2'])] });
    expect(ids(h)).not.toContain('semester-gpa');
    expect(ids(h)).toContain('cgpa-change');
  });
  it('credits are not compared when a semester is unfinished, and the note says why', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', '')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    expect(ids(h)).not.toContain('credits-earned');
    expect(I.buildObservations(h).find(o => o.id === 'credits-not-compared').text).toContain('still has courses without a grade');
  });
  it('credits are compared in plain words when both semesters are finished', () => {
    const o = I.buildObservations(sems3()).find(x => x.id === 'credits-earned');
    expect(o.text).toBe('You earned 9 credits in Semester 3, more than the 6 credits earned in Semester 2.');
  });
  it('grade spread names the lowest and highest recorded grade with their courses', () => {
    const o = I.buildObservations(sems3()).find(x => x.id === 'grade-spread');
    expect(o.text).toBe('Your recorded grades in Semester 3 vary across courses: from B- (C3) to A (C2), across 3 graded courses.');
  });
  it('no spread statement for fewer than three graded courses', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', 'C')], semesters: [sem(1, ['A1', 'A2'])] });
    expect(ids(h)).not.toContain('grade-spread');
  });
  it('previous CGPA versus today is stated both ways and carries a caveat about the entered figure', () => {
    const o = I.buildObservations(sems3()).find(x => x.id === 'prior-vs-now');
    expect(o.text).toMatch(/^Your CGPA today is 3\.\d\d, (higher than|lower than|the same as) the previous CGPA of 3\.00 you entered for 30 credits\.$/);
    expect(o.caveat).toContain('number you entered');
    const lower = build({ priorCgpa: '3.90', priorCredits: '30', courses: [row('A1', 'C'), row('A2', 'C')], semesters: [sem(1, ['A1', 'A2'])] });
    expect(I.buildObservations(lower).find(x => x.id === 'prior-vs-now').text).toContain('lower than');
  });
  it('a fall is reported as plainly and as neutrally as a rise', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', 'A'), row('B1', 'D'), row('B2', 'F')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] });
    const t = I.buildObservations(h).find(o => o.id === 'cgpa-change').text;
    expect(t).toBe('Your CGPA after Semester 2 is 2.25, lower than the 4.00 after Semester 1 (\u22121.75).');   // (24 + 3) / 12
  });
  it('a partial latest semester is said to use graded courses only', () => {
    const h = build({ courses: [row('A1', 'A'), row('B1', 'B'), row('B2', '')], semesters: [sem(1, ['A1']), sem(2, ['B1', 'B2'])] });
    expect(I.buildObservations(h).find(o => o.id === 'cgpa-change').caveat).toContain('without a grade so far');
  });
  it('roadmap credits and recorded credits are labelled as different sources', () => {
    const h = build({ courses: [row('A1', 'A'), row('A2', '')], semesters: [sem(1, ['A1', 'A2'])] });
    const o = I.buildObservations(h).find(x => x.id === 'planned-vs-recorded');
    expect(o.text).toBe('The roadmap lists 6 credits for Semester 1. Your records show 3 credits earned there so far. 1 course has no grade yet.');
    expect(o.caveat).toContain('curriculum data');
  });
  it('a planned semester contributes no recorded figure and no observation (no projection)', () => {
    const h = build({ courses: [row('A1', 'A')], semesters: [sem(1, ['A1']), sem(5, ['P1', 'P2'])] });
    expect(h.upcoming.map(s => s.number)).toEqual([5]);
    expect(JSON.stringify(I.buildObservations(h))).not.toContain('Semester 5');
  });

  it('every observation names its period and its basis, and the basis points at real semesters', () => {
    const h = sems3();
    const real = new Set(h.history.map(s => s.number));
    I.buildObservations(h).forEach(o => {
      expect(o.period, o.id).toBeTruthy();
      expect(o.basis && o.basis.source, o.id).toBeTruthy();
      o.basis.semesters.forEach(n => expect(real.has(n), o.id + ' semester ' + n).toBe(true));
    });
  });
  it('the observations change when the underlying records change', () => {
    const o = { priorCgpa: '3', priorCredits: '30', courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', 'C')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2'])] };
    const before = I.buildObservations(build(o)).map(x => x.text).join('|');
    o.courses[3].grade = 'A';
    const after = I.buildObservations(build(o)).map(x => x.text).join('|');
    expect(after).not.toBe(before);
    o.courses[3].grade = '';
    expect(I.buildObservations(build(o)).some(x => x.id === 'partial-2')).toBe(true);
  });
  it('keeps to description: no causes, no verdicts, no advice, no forecasts, no comparison with anyone else', () => {
    const banned = /\b(because|due to|caused|thanks to|as a result|struggl\w*|fail(?:ed|ing|ure)?|poor\w*|weak\w*|bad|good|great|excellent|improv\w*|declin\w*|worse|worsen\w*|better|should|must|need to|try to|behind|ahead of|lazy|rank\w*|percentile|peers|classmates|other students|average student|on track|will|likely|expect\w*|predict\w*|trend(?:ing)? (?:up|down)|unsuccessful|unsatisf\w*)\b/i;
    const retook = (() => { const f = row('R1', 'F', { replaced: true, included: false }); return { courses: [f, row('R1', 'B', { repeatOf: f.id }), row('R2', 'A'), row('R3', ''), row('R4', 'A', { credits: 'x' }), row('LOOSE', 'B'), row('S2a', 'C'), row('S2b', ''), row('S3a', 'A'), row('S3b', 'B'), row('S3c', 'D')], semesters: [sem(1, ['R1', 'R2', 'R3', 'R4']), sem(2, ['S2a', 'S2b']), sem(3, ['S3a', 'S3b', 'S3c']), sem(6, ['Plan1'])], priorCgpa: '3.1', priorCredits: '24' }; })();
    const sets = [build(retook), sems3(), build({ courses: [row('A1', 'F'), row('A2', 'F'), row('B1', 'D'), row('B2', 'F'), row('B3', 'D-')], semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2', 'B3'])], priorCgpa: '2', priorCredits: '20' })];
    const seen = new Set();
    sets.forEach(h => I.buildObservations(h).forEach(o => { seen.add(o.id.replace(/\d+$/, '')); expect(o.text + ' ' + o.caveat, o.id).not.toMatch(banned); }));
    // the check is only worth anything if it saw the sentence kinds that carry caveats and notes
    ['partial-', 'not-placed', 'retakes', 'invalid-values', 'credits-not-compared', 'planned-vs-recorded', 'prior-vs-now', 'cgpa-span', 'grade-spread'].forEach(k => expect([...seen].some(i => i.startsWith(k.replace(/-$/, ''))), k).toBe(true));
  });
});
