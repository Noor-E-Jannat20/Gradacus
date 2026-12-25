// Cycle 12: hypothetical scenarios. The oracle for CGPA is an independent brute-force calculation written here.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../integrity-core.js';
import '../plan-core.js';
import '../scenario-core.js';

const S = globalThis.GradacusScenario, P = globalThis.GradacusPlanCore, Int = globalThis.GradacusIntegrity;
const cur = JSON.parse(readFileSync(new URL('./data/curriculum.json', import.meta.url), 'utf8'));

/* ---------- the app's rules, as the glue passes them ---------- */
const POINTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, 'C-': 1.7, 'D+': 1.3, D: 1, 'D-': 0.7, F: 0 };
const point = l => (l in POINTS ? POINTS[l] : null);
function tally(rows, init) {
  let qp = init ? init.qualityPoints : 0, at = init ? init.attemptedCredits : 0, ea = init ? init.earnedCredits : 0;
  rows.forEach(c => { const s = Int.courseStatus(c); if (!s.counts) return; const p = point(c.grade); if (p === null) return; qp += p * s.credits; at += s.credits; if (p > 0) ea += s.credits; });
  return { qualityPoints: qp, attemptedCredits: at, earnedCredits: ea };
}
const priorInit = p => ({ qualityPoints: p.usable ? p.cgpa * p.credits : 0, attemptedCredits: p.usable ? p.credits : 0, earnedCredits: p.usable ? p.credits : 0 });
let n = 0;
const row = (code, grade, o = {}) => Object.assign({ id: 'r' + (++n), code, credits: 3, grade, included: true, replaced: false, repeatOf: null }, o);
const deepFreeze = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object') deepFreeze(v); }); return Object.freeze(o); };
function gctx(courses, priorCgpa = '', priorCredits = '') {
  return { courses, prior: Int.effectivePrior({ priorCgpa, priorCredits }), priorInit, status: Int.courseStatus, point, tally, parseCredits: Int.parseCredits };
}
// independent oracle
function oracle(rows, priorCgpa = '', priorCredits = '') {
  let qp = 0, cr = 0;
  const p = Int.effectivePrior({ priorCgpa, priorCredits });
  if (p.usable) { qp += p.cgpa * p.credits; cr += p.credits; }
  rows.forEach(c => { if (!c.included || c.replaced || !(c.grade in POINTS)) return; const x = parseFloat(c.credits); if (!(x > 0 && x <= 30)) return; qp += POINTS[c.grade] * x; cr += x; });
  return cr > 0 ? qp / cr : null;
}

describe('grade scenarios: the arithmetic', () => {
  const recs = () => [row('AAA1', 'B'), row('BBB1', 'C'), row('CCC1', 'A-')];
  it('with nothing tried, the scenario equals the record and says it is inactive', () => {
    const r = S.gradeScenario(gctx(recs()), { entries: [] });
    expect(r.active).toBe(false);
    expect(r.hypothetical.cgpa).toBeCloseTo(r.actual.cgpa, 12);
    expect(r.delta).toBe(0);
  });
  it('a different grade: worked example (B, C, A- = 8.7 / 9 credits; C becomes B+)', () => {
    const rs = recs();
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'grade', courseId: rs[1].id, grade: 'B+' }] });
    expect(r.actual.cgpa).toBeCloseTo((3 + 2 + 3.7) * 3 / 9, 12);
    expect(r.hypothetical.cgpa).toBeCloseTo((3 + 3.3 + 3.7) * 3 / 9, 12);
    expect(r.word).toBe('higher'); expect(r.delta).toBeCloseTo(0.43, 10);   // 3.33 -> 2.90 shown: (10.0/3 = 3.33) vs (8.7/3 = 2.90)
    expect(r.active).toBe(true);
  });
  it('the recorded figure is the CGPA the app would show', () => {
    const rs = recs();
    expect(S.gradeScenario(gctx(rs), { entries: [] }).actual.cgpa).toBeCloseTo(oracle(rs), 12);
  });
  it('a lower grade lowers the CGPA and is described the same neutral way', () => {
    const rs = recs();
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'grade', courseId: rs[2].id, grade: 'C' }] });
    expect(r.word).toBe('lower'); expect(r.delta).toBeLessThan(0);
  });
  it('a grade for a course that has none yet', () => {
    const rs = [...recs(), row('DDD1', '')];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'grade', courseId: rs[3].id, grade: 'A' }] });
    expect(r.hypothetical.counted).toBe(r.actual.counted + 1);
    expect(r.hypothetical.cgpa).toBeCloseTo(oracle(rs.map((c, i) => (i === 3 ? { ...c, grade: 'A' } : c))), 12);
    expect(r.explanation.assumptions.join(' ')).toContain('you have no grade recorded for it yet');
  });
  it('earned credits follow "a grade above F earns credits"', () => {
    const rs = [row('A1', 'F'), row('A2', 'B')];
    const up = S.gradeScenario(gctx(rs), { entries: [{ kind: 'grade', courseId: rs[0].id, grade: 'D-' }] });
    expect(up.actual.earned).toBe(3); expect(up.hypothetical.earned).toBe(6); expect(up.earnedDelta).toBe(3);
  });
  it('the previous record is included on both sides', () => {
    const rs = [row('A1', 'B')];
    const r = S.gradeScenario(gctx(rs, '3.00', '30'), { entries: [{ kind: 'grade', courseId: rs[0].id, grade: 'A' }] });
    expect(r.actual.cgpa).toBeCloseTo((90 + 9) / 33, 12);
    expect(r.hypothetical.cgpa).toBeCloseTo((90 + 12) / 33, 12);
    expect(r.explanation.recordsUsed[0]).toBe('Your previous record: CGPA 3.00 over 30 credits (entered by you, not checked by Gradacus).');
  });
});

describe('proposed courses and credit values', () => {
  const recs = () => [row('A1', 'B'), row('A2', 'B+')];
  it('a proposed semester: its own GPA and credits, and what it does to the cumulative CGPA', () => {
    const rs = recs();
    const r = S.gradeScenario(gctx(rs, '3.00', '30'), { entries: [
      { kind: 'proposed', code: 'NEW1', credits: 3, grade: 'A' }, { kind: 'proposed', code: 'NEW2', credits: 4, grade: 'C' }] });
    expect(r.proposed.count).toBe(2);
    expect(r.proposed.credits).toBe(7);
    expect(r.proposed.gpa).toBeCloseTo((4 * 3 + 2 * 4) / 7, 12);
    expect(r.hypothetical.cgpa).toBeCloseTo((90 + 3 * 3 + 3.3 * 3 + 12 + 8) / (30 + 6 + 7), 12);
  });
  it('different credit values give different results (credits weigh the grade)', () => {
    const rs = recs();
    const at = c => S.gradeScenario(gctx(rs), { entries: [{ kind: 'proposed', code: 'X', credits: c, grade: 'A' }] }).hypothetical.cgpa;
    expect(at(1) < at(3)).toBe(true); expect(at(3) < at(6)).toBe(true);
    const low = c => S.gradeScenario(gctx(rs), { entries: [{ kind: 'proposed', code: 'X', credits: c, grade: 'D' }] }).hypothetical.cgpa;
    expect(low(1) > low(6)).toBe(true);
  });
  it('a different credit value for a course you have taken', () => {
    const rs = [row('A1', 'A'), row('A2', 'C')];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'credits', courseId: rs[1].id, credits: 1.5 }] });
    expect(r.hypothetical.cgpa).toBeCloseTo((4 * 3 + 2 * 1.5) / 4.5, 12);
    expect(r.explanation.assumptions[0]).toBe('Assumed A2 is worth 1.5 credits instead of the 3 recorded.');
  });
  it('proposed courses with no code are described without inventing one', () => {
    const r = S.gradeScenario(gctx(recs()), { entries: [{ kind: 'proposed', credits: 3, grade: 'B' }] });
    expect(r.explanation.assumptions[0]).toBe('Assumed a proposed course of 3 credits earns B.');
  });
  it('a proposed course with no records at all still works, and there is nothing recorded to compare with', () => {
    const r = S.gradeScenario(gctx([]), { entries: [{ kind: 'proposed', code: 'N', credits: 3, grade: 'B' }] });
    expect(r.actual.cgpa).toBeNull(); expect(r.hypothetical.cgpa).toBeCloseTo(3, 12); expect(r.delta).toBeNull();
    expect(r.explanation.missing.join(' ')).toContain('no recorded CGPA to compare with');
  });
});

describe('repeating a course (the supported policy: the repeat replaces the earlier attempt)', () => {
  it('only the repeat counts', () => {
    const rs = [row('A1', 'C'), row('A2', 'A')];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[0].id, grade: 'B+' }] });
    expect(r.hypothetical.cgpa).toBeCloseTo((3.3 * 3 + 4 * 3) / 6, 12);
    expect(r.hypothetical.counted).toBe(2);                                   // not 3: the earlier C no longer counts
  });
  it('a lower repeat still replaces the earlier grade, and says so', () => {
    const rs = [row('A1', 'B'), row('A2', 'A')];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[0].id, grade: 'D' }] });
    expect(r.word).toBe('lower');
    expect(r.explanation.assumptions[0]).toContain('replaces your earlier B, even if the new grade is lower');
  });
  it('repeating a failed course earns its credits and keeps the attempted credits the same', () => {
    const rs = [row('A1', 'F'), row('A2', 'B')];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[0].id, grade: 'B' }] });
    expect(r.actual.attempted).toBe(6); expect(r.hypothetical.attempted).toBe(6);
    expect(r.actual.earned).toBe(3); expect(r.hypothetical.earned).toBe(6);
  });
  it('cannot repeat a course with no grade, one already replaced, or twice in the same scenario', () => {
    const first = row('A1', 'C', { replaced: true, included: false });
    const rs = [first, row('A1', 'B', { repeatOf: first.id }), row('A3', '')];
    const noGrade = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[2].id, grade: 'A' }] });
    expect(noGrade.problems[0].reason).toBe('not-graded');
    const replaced = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: first.id, grade: 'A' }] });
    expect(replaced.problems[0].reason).toBe('not-graded');
    const twice = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[1].id, grade: 'A' }, { kind: 'repeat', courseId: rs[1].id, grade: 'A-' }] });
    expect(twice.applied).toHaveLength(1); expect(twice.problems).toHaveLength(1);
  });
  it('a course that has already been retaken can be repeated again: the current attempt is replaced', () => {
    const first = row('A1', 'F', { replaced: true, included: false });
    const rs = [first, row('A1', 'C', { repeatOf: first.id })];
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'repeat', courseId: rs[1].id, grade: 'A' }] });
    expect(r.hypothetical.cgpa).toBeCloseTo(4, 12);
  });
});

describe('invalid input is left out and said so', () => {
  const rs = () => [row('A1', 'B'), row('A2', 'C'), row('OFF', 'A', { included: false }), row('BAD', 'B', { credits: 'x' })];
  it.each([
    [{ kind: 'grade', grade: 'Z' }, 'grade-invalid'], [{ kind: 'grade', grade: '' }, 'grade-invalid'],
    [{ kind: 'proposed', credits: 'abc', grade: 'A' }, 'credits-invalid'], [{ kind: 'proposed', credits: '', grade: 'A' }, 'credits-invalid'],
    [{ kind: 'proposed', credits: 0, grade: 'A' }, 'credits-invalid'], [{ kind: 'proposed', credits: 31, grade: 'A' }, 'credits-invalid'],
    [{ kind: 'proposed', credits: -3, grade: 'A' }, 'credits-invalid'], [{ kind: 'proposed', credits: 3, grade: 'Q' }, 'grade-invalid'],
    [{ kind: 'credits', credits: 'x' }, 'credits-invalid'], [{ kind: 'nonsense' }, 'bad-entry'], [null, 'bad-entry']
  ])('%j -> %s', (entry, reason) => {
    const records = rs();
    const e = entry && entry.kind !== 'proposed' ? Object.assign({ courseId: records[0].id }, entry) : entry;
    const r = S.gradeScenario(gctx(records), { entries: [e] });
    expect(r.problems[0].reason).toBe(reason);
    expect(r.active).toBe(false);
    expect(r.hypothetical.cgpa).toBeCloseTo(r.actual.cgpa, 12);              // the bad step changes nothing
    expect(r.explanation.missing.join(' ')).toContain('A step was left out');
  });
  it('a switched-off course: says why a grade would not count', () => {
    const records = rs();
    const r = S.gradeScenario(gctx(records), { entries: [{ kind: 'grade', courseId: records[2].id, grade: 'A' }] });
    expect(r.problems[0].reason).toBe('not-counted'); expect(r.problems[0].message).toContain('switched off');
  });
  it('a course whose recorded credits are unusable: refused until a credit step fixes it', () => {
    const records = rs();
    const bad = S.gradeScenario(gctx(records), { entries: [{ kind: 'grade', courseId: records[3].id, grade: 'A' }] });
    expect(bad.problems[0].reason).toBe('credits-unusable');
    const fixed = S.gradeScenario(gctx(records), { entries: [{ kind: 'credits', courseId: records[3].id, credits: 3 }, { kind: 'grade', courseId: records[3].id, grade: 'A' }] });
    expect(fixed.problems).toHaveLength(0); expect(fixed.applied).toHaveLength(2);
  });
  it('a course deleted after the step was added', () => {
    const r = S.gradeScenario(gctx(rs()), { entries: [{ kind: 'grade', courseId: 'gone', grade: 'A' }] });
    expect(r.problems[0].reason).toBe('course-not-found');
  });
  it('valid steps still apply when another step is invalid', () => {
    const records = rs();
    const r = S.gradeScenario(gctx(records), { entries: [{ kind: 'grade', courseId: records[0].id, grade: 'Z' }, { kind: 'grade', courseId: records[1].id, grade: 'A' }] });
    expect(r.applied).toHaveLength(1); expect(r.problems).toHaveLength(1); expect(r.active).toBe(true);
  });
});

describe('saved records can never be changed by a scenario', () => {
  it('works on deeply frozen records (any write would throw) for every kind of step', () => {
    const rs = deepFreeze([row('A1', 'B'), row('A2', 'C'), row('A3', ''), row('A4', 'F')]);
    const entries = [
      { kind: 'grade', courseId: rs[0].id, grade: 'A' }, { kind: 'grade', courseId: rs[2].id, grade: 'B' }, { kind: 'credits', courseId: rs[1].id, credits: 4 },
      { kind: 'repeat', courseId: rs[3].id, grade: 'C' }, { kind: 'proposed', code: 'N', credits: 3, grade: 'A' }];
    const frozenCtx = deepFreeze(gctx(rs, '3.0', '30'));
    expect(() => S.gradeScenario(frozenCtx, deepFreeze({ entries }))).not.toThrow();
  });
  it('the records are byte-identical afterwards', () => {
    const rs = [row('A1', 'B'), row('A2', 'C'), row('A3', '')];
    const before = JSON.stringify(rs);
    S.gradeScenario(gctx(rs), { entries: [{ kind: 'grade', courseId: rs[0].id, grade: 'A' }, { kind: 'repeat', courseId: rs[1].id, grade: 'A' }, { kind: 'proposed', credits: 3, grade: 'A' }] });
    expect(JSON.stringify(rs)).toBe(before);
  });
  it('matches an independent calculation on 500 random scenarios', () => {
    let seed = 4242; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const L = ['', ...Object.keys(POINTS)];
    for (let t = 0; t < 500; t++) {
      const rs = Array.from({ length: 1 + Math.floor(rnd() * 9) }, (_, i) => row('C' + i, L[Math.floor(rnd() * L.length)], { credits: [3, 3, 4, 1.5, 2][Math.floor(rnd() * 5)], included: rnd() > 0.1 }));
      const priorCgpa = rnd() < 0.5 ? (rnd() * 4).toFixed(2) : '', priorCredits = priorCgpa ? String(Math.floor(rnd() * 90)) : '';
      const entries = [], expected = rs.map(r => ({ ...r }));
      for (let k = 0, m = Math.floor(rnd() * 4); k < m; k++) {
        const i = Math.floor(rnd() * rs.length), g = Object.keys(POINTS)[Math.floor(rnd() * 13)], pick = rnd();
        if (pick < 0.4 && expected[i].included && !expected[i].replaced) { entries.push({ kind: 'grade', courseId: rs[i].id, grade: g }); expected[i].grade = g; }
        else if (pick < 0.7) { const c = [1, 3, 4.5][Math.floor(rnd() * 3)]; entries.push({ kind: 'proposed', code: 'P' + k, credits: c, grade: g }); expected.push({ code: 'P', credits: c, grade: g, included: true, replaced: false }); }
        else if (expected[i].included && !expected[i].replaced && expected[i].grade && !expected.some(e => e.repeatOf === rs[i].id)) {
          entries.push({ kind: 'repeat', courseId: rs[i].id, grade: g }); expected[i].replaced = true; expected[i].included = false; expected.push({ code: 'R', credits: expected[i].credits, grade: g, included: true, replaced: false, repeatOf: rs[i].id });
        }
      }
      const r = S.gradeScenario(gctx(rs, priorCgpa, priorCredits), { entries });
      const want = oracle(expected, priorCgpa, priorCredits);
      if (want === null) expect(r.hypothetical.cgpa).toBeNull(); else expect(r.hypothetical.cgpa).toBeCloseTo(want, 9);
      const base = oracle(rs, priorCgpa, priorCredits);
      if (base === null) expect(r.actual.cgpa).toBeNull(); else expect(r.actual.cgpa).toBeCloseTo(base, 9);
    }
  });
});

describe('every result explains itself', () => {
  const rs = [row('AAA1', 'B'), row('BBB1', 'C'), row('NOG1', ''), row('OFF1', 'A', { included: false })];
  const r = S.gradeScenario(gctx(rs, '3.20', '18'), { entries: [{ kind: 'grade', courseId: rs[1].id, grade: 'A' }, { kind: 'proposed', code: 'NEW1', credits: 3, grade: 'B' }] });
  it('labels the result hypothetical and names the records used', () => {
    expect(r.kind).toBe('hypothetical'); expect(r.explanation.label).toBe('Hypothetical');
    expect(r.explanation.recordsUsed.join('|')).toContain('2 graded courses in Course History');
    expect(r.explanation.recordsUsed.join('|')).toContain('Changed only in this scenario, not in your records: BBB1');
  });
  it('lists each assumption', () => {
    expect(r.explanation.assumptions).toContain('Assumed BBB1 earns A instead of the C you have recorded.');
    expect(r.explanation.assumptions).toContain('Assumed a proposed NEW1 of 3 credits earns B.');
    expect(r.explanation.assumptions.join(' ')).toContain('not a prediction');
  });
  it('states the rule and shows the arithmetic for both figures, in the CGPA tab\'s format', () => {
    expect(r.explanation.rule[0]).toContain('grade points \u00d7 credits');
    expect(r.explanation.rule.join(' ')).toContain('replaces the earlier attempt');
    expect(r.explanation.formula.recorded).toBe(`${r.actual.qualityPoints.toFixed(2)} quality points \u00f7 ${S.fmtCr(r.actual.attempted)} credits = ${r.actual.cgpa.toFixed(2)}`);
    expect(r.explanation.formula.scenario).toBe(`${r.hypothetical.qualityPoints.toFixed(2)} quality points \u00f7 ${S.fmtCr(r.hypothetical.attempted)} credits = ${r.hypothetical.cgpa.toFixed(2)}`);
  });
  it('says what is missing: courses with no grade, switched-off courses are not counted', () => {
    expect(r.explanation.missing.join(' ')).toContain('1 course in Course History has no grade');
    expect(r.explanation.notCounted.off).toBe(1);
  });
  it('says so when there is no previous record, or it is incomplete or unusable', () => {
    const none = S.gradeScenario(gctx(rs), { entries: [{ kind: 'proposed', credits: 3, grade: 'A' }] });
    expect(none.explanation.missing.join(' ')).toContain('No previous record is entered');
    const half = S.gradeScenario(gctx(rs, '3.0', ''), { entries: [{ kind: 'proposed', credits: 3, grade: 'A' }] });
    expect(half.explanation.missing.join(' ')).toContain('only one is filled in');
    const bad = S.gradeScenario(gctx(rs, '9', '30'), { entries: [{ kind: 'proposed', credits: 3, grade: 'A' }] });
    expect(bad.explanation.missing.join(' ')).toContain('cannot be used');
  });
  it('never claims a result is certain', () => {
    const all = [...r.explanation.assumptions, ...r.explanation.rule, ...r.explanation.missing, ...r.explanation.recordsUsed].join(' ');
    expect(all).not.toMatch(/\b(will (be|earn|reach|get|become)|is guaranteed|certainly|definitely|you will|expect(ed)? to)\b/i);
  });
});

/* =================== plan scenarios =================== */
function pctx({ program = 'CSE', completed = [], sems = {}, current = 4, prior = 0, customs = {}, options } = {}) {
  const info = code => {
    const k = String(code); if (customs[k]) return customs[k];
    const c = cur.courses[k.toUpperCase()];
    return c ? { code: k.toUpperCase(), name: c.name, credits: c.credits, lab: !!c.lab, project: !!c.project, prereqs: c.prereqs } : null;
  };
  const completedCourses = completed.map(code => ({ code, credits: (info(code) || { credits: 3 }).credits }));
  const sum = completedCourses.reduce((s, c) => s + c.credits, 0);
  return { program, required: cur.programs[program].credits, earned: sum + prior, priorCredits: prior, completedCourses, currentSemester: current,
    curriculum: { foundation: cur.foundation, core: cur.pools[program].core, elective: cur.pools[program].elective }, info, options,
    semesters: Object.keys(sems).map(k => ({ id: 's' + k, number: +k, codes: sems[k] })) };
}
const DONE = ['CSE110', 'CSE111', 'ENG101', 'MAT110', 'PHY111', 'CSE220'];

describe('plan scenarios: leaving out and moving courses', () => {
  const base = () => pctx({ completed: DONE, sems: { 4: ['CSE230', 'CSE260'], 5: ['CSE221', 'CSE250', 'CSE331'], 6: ['CSE370'] } });
  it('leaving a course out lowers what is planned and raises what is not planned yet, by its credits', () => {
    const r = S.planScenario(base(), { edits: [{ type: 'leave-out', id: 'CSE250' }] });
    const row = id => r.rows.find(x => x.id === id);
    expect(row('committed').delta).toBe(-3); expect(row('projected').delta).toBe(-3); expect(row('unplanned').delta).toBe(3);
    expect(row('completed').delta).toBe(0);
    expect(r.changes[0].text).toBe('Leave CSE250 out of Semester 5 (3 credits).');
    expect(r.loads.find(l => l.number === 5)).toMatchObject({ baseCredits: 9, scenarioCredits: 6, changed: true });
    expect(r.loads.find(l => l.number === 6).changed).toBe(false);
  });
  it('the saved plan is untouched, even when frozen', () => {
    const c = deepFreeze(base());
    expect(() => S.planScenario(c, deepFreeze({ edits: [{ type: 'leave-out', id: 'CSE250' }, { type: 'move', id: 'CSE370', toSemId: 's5' }] }))).not.toThrow();
  });
  it('postponing a course moves it and keeps the credits planned the same', () => {
    const r = S.planScenario(base(), { edits: [{ type: 'move', id: 'CSE250', toSemId: 's6' }] });
    expect(r.problems).toEqual([]);
    expect(r.rows.find(x => x.id === 'committed').delta).toBe(0);
    expect(r.loads.find(l => l.number === 5).scenarioCredits).toBe(6); expect(r.loads.find(l => l.number === 6).scenarioCredits).toBe(6);
    expect(r.changes[0].text).toBe('Move CSE250 from Semester 5 to Semester 6.');
  });
  it('postponing a course that something later needs is refused, with the roadmap\'s own reason', () => {
    const r = S.planScenario(base(), { edits: [{ type: 'move', id: 'CSE221', toSemId: 's6' }] });    // CSE370 (sem 6) needs CSE221
    expect(r.problems[0].reason).toBe('blocked');
    expect(r.problems[0].message).toContain('CSE370');
    expect(r.active).toBe(false);
  });
  it('leaving out a prerequisite makes the course that needs it show a new warning', () => {
    const r = S.planScenario(base(), { edits: [{ type: 'leave-out', id: 'CSE221' }] });
    expect(r.newIssues.some(i => i.type === 'prereq-unverified' && i.code === 'CSE370' && i.prereq === 'CSE221')).toBe(true);
  });
  it('a plan problem that the change removes is listed as resolved, and nothing new appears', () => {
    const c = pctx({ completed: DONE, sems: { 5: ['CSE370'], 6: ['CSE221'], 7: [] } });                // CSE370 is planned before its prerequisite CSE221
    expect(P.buildModel(c).issues.some(i => i.type === 'prereq-order' && i.code === 'CSE370')).toBe(true);
    const r = S.planScenario(c, { edits: [{ type: 'move', id: 'CSE370', toSemId: 's7' }] });
    expect(r.problems).toEqual([]);
    expect(r.resolvedIssues.some(i => i.type === 'prereq-order' && i.code === 'CSE370')).toBe(true);
    expect(r.newIssues.some(i => i.severity === 'error')).toBe(false);
    expect(r.scenario.issueCounts.error).toBe(0);
  });
  it('a semester that is full refuses another course', () => {
    const c = pctx({ completed: DONE, sems: { 5: ['CSE221', 'CSE230', 'CSE250', 'CSE260', 'CSE331'], 6: ['CSE370'] } });
    const r = S.planScenario(c, { edits: [{ type: 'move', id: 'CSE370', toSemId: 's5' }] });
    expect(r.problems[0].reason).toBe('full');
  });
  it('earlier semesters are history: nothing can be moved into or out of them', () => {
    const c = pctx({ completed: DONE, sems: { 2: ['CSE111'], 5: ['CSE221'], 6: [] } });
    expect(S.planScenario(c, { edits: [{ type: 'leave-out', id: 'CSE111' }] }).problems[0].reason).toBe('past-semester');
    expect(S.planScenario(c, { edits: [{ type: 'move', id: 'CSE221', toSemId: 's2' }] }).problems[0].reason).toBe('past-semester');
  });
  it('adding a course', () => {
    const r = S.planScenario(base(), { edits: [{ type: 'add', id: 'CSE422', toSemId: 's6' }] });
    expect(r.problems).toEqual([]);
    expect(r.rows.find(x => x.id === 'committed').delta).toBe(3);
    expect(r.changes[0].text).toBe('Add CSE422 to Semester 6 (3 credits).');
  });
  it('adding a course whose prerequisite is planned later is refused; one whose prerequisite is missing is allowed with a warning', () => {
    expect(S.planScenario(base(), { edits: [{ type: 'add', id: 'CSE422', toSemId: 's5' }] }).problems[0].reason).toBe('blocked');   // CSE221 is in 5 too
    const w = S.planScenario(pctx({ completed: DONE, sems: { 5: ['CSE250'], 6: [] } }), { edits: [{ type: 'add', id: 'CSE422', toSemId: 's6' }] });
    expect(w.problems).toEqual([]);
    expect(w.newIssues.some(i => i.type === 'prereq-unverified' && i.code === 'CSE422')).toBe(true);
  });
  it('a course already planned cannot be added again, one not planned cannot be moved', () => {
    expect(S.planScenario(base(), { edits: [{ type: 'add', id: 'CSE250', toSemId: 's6' }] }).problems[0].reason).toBe('already-planned');
    expect(S.planScenario(base(), { edits: [{ type: 'move', id: 'CSE422', toSemId: 's6' }] }).problems[0].reason).toBe('not-planned');
    expect(S.planScenario(base(), { edits: [{ type: 'leave-out', id: 'CSE422' }] }).problems[0].reason).toBe('not-planned');
  });
  it('steps apply in order: leaving out and adding elsewhere equals moving', () => {
    const a = S.planScenario(base(), { edits: [{ type: 'move', id: 'CSE250', toSemId: 's6' }] });
    const b = S.planScenario(base(), { edits: [{ type: 'leave-out', id: 'CSE250' }, { type: 'add', id: 'CSE250', toSemId: 's6' }] });
    expect(b.scenario.credits).toEqual(a.scenario.credits);
    expect(b.scenario.semesters.map(s => s.credits)).toEqual(a.scenario.semesters.map(s => s.credits));
  });
  it('credit figures always add up: projected = completed + committed, not planned = remaining - committed', () => {
    [[], [{ type: 'leave-out', id: 'CSE250' }], [{ type: 'move', id: 'CSE250', toSemId: 's6' }], [{ type: 'add', id: 'CSE422', toSemId: 's6' }]].forEach(edits => {
      const m = S.planScenario(base(), { edits }).scenario;
      expect(m.credits.projected).toBeCloseTo(m.credits.completed + m.credits.committed, 9);
      expect(m.credits.unplanned).toBeCloseTo(Math.max(m.credits.required - m.credits.completed - m.credits.committed, 0), 9);
    });
  });
  it('returns the scenario\'s own semester list, and leaves the saved one alone', () => {
    const c = base();
    const r = S.planScenario(c, { edits: [{ type: 'leave-out', id: 'CSE250' }] });
    expect(r.semesters.find(s => s.number === 5).codes).not.toContain('CSE250');
    expect(c.semesters.find(s => s.number === 5).codes).toContain('CSE250');
  });
  it('a scenario with no edits equals the saved plan', () => {
    const r = S.planScenario(base(), { edits: [] });
    expect(r.active).toBe(false); expect(r.rows.every(x => x.delta === 0)).toBe(true);
    expect(r.graduation.base).toBe(r.graduation.scenario);
  });
  it('describes where the plan ends in words, for each state', () => {
    expect(S.describeGraduation({ credits: { required: 136 }, graduation: { state: 'complete' } })).toBe('Your degree credits are complete.');
    expect(S.describeGraduation({ credits: { required: 136 }, graduation: { state: 'short', projected: 100, lastSemester: 9, unplanned: 36 } })).toBe('The plan reaches 100 of 136 credits by Semester 9; 36 credits are not planned yet.');
    expect(S.describeGraduation({ credits: { required: 136 }, graduation: { state: 'no-plan', remaining: 100 } })).toBe('Nothing is planned yet; 100 credits remain.');
    expect(S.describeGraduation({ credits: { required: 0 }, graduation: { state: 'unknown' } })).toContain('not known');
  });
  it('explains the records, assumptions, rule and what is missing', () => {
    const r = S.planScenario(pctx({ completed: DONE, prior: 20, sems: { 5: ['CSE221'] } }), { edits: [{ type: 'leave-out', id: 'CSE221' }, { type: 'move', id: 'NOPE', toSemId: 's5' }] });
    const e = r.explanation;
    expect(e.label).toBe('Hypothetical');
    expect(e.recordsUsed[0]).toContain('Credits completed');
    expect(e.assumptions.join(' ')).toContain('strictly earlier semester'); expect(e.assumptions.join(' ')).toContain('no offering schedule');
    expect(e.assumptions).toContain('Leave CSE221 out of Semester 5 (3 credits).');
    expect(e.rule.join(' ')).toContain('Credits not planned');
    expect(e.missing.join(' ')).toContain('Previous credits'); expect(e.missing.join(' ')).toContain('A step was left out');
  });
});

describe('addCandidates', () => {
  it('lists curriculum courses that are neither completed nor planned', () => {
    const c = pctx({ completed: DONE, sems: { 5: ['CSE221'] } });
    const codes = S.addCandidates(c).map(x => x.code);
    expect(codes).not.toContain('CSE110'); expect(codes).not.toContain('CSE221'); expect(codes).toContain('CSE230');
    expect(new Set(codes).size).toBe(codes.length);
  });
  it('responds to a changed scenario plan', () => {
    const c = pctx({ completed: DONE, sems: { 5: ['CSE221'] } });
    expect(S.addCandidates(c, [{ id: 's5', number: 5, codes: [] }]).map(x => x.code)).toContain('CSE221');
  });
});

/* =================== prerequisites =================== */
describe('prerequisite chains', () => {
  it('lists what is done and what is still needed, in an order where each follows its prerequisites', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110'], sems: {} }), 'CSE221');
    expect(r.ok).toBe(true);
    expect(r.nodes.map(n => [n.code, n.state])).toEqual([['CSE221', 'not-planned'], ['CSE220', 'not-planned'], ['CSE230', 'not-planned'], ['CSE110', 'done'], ['CSE111', 'not-planned']]);   // CSE220 needs CSE111 and CSE230
    expect(r.order.map(n => n.code)).toEqual(['CSE111', 'CSE230', 'CSE220']);
  });
  it('the earliest semester counts one semester per step, never before the next semester', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110'], current: 4 }), 'CSE221');
    expect(r.nodes.find(n => n.code === 'CSE111').earliest).toBe(5);
    expect(r.nodes.find(n => n.code === 'CSE230').earliest).toBe(6);       // needs CSE111
    expect(r.nodes.find(n => n.code === 'CSE220').earliest).toBe(7);       // needs CSE111 and CSE230
    expect(r.earliestSemester).toBe(8);
  });
  it('a planned prerequisite shows its semester and moves the earliest semester accordingly', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110', 'CSE111', 'CSE230'], sems: { 5: ['CSE220'] }, current: 4 }), 'CSE221');
    expect(r.nodes.find(n => n.code === 'CSE220')).toMatchObject({ state: 'planned', semester: 5 });
    expect(r.earliestSemester).toBe(6);
  });
  it('a prerequisite in progress this semester allows the course from the next one', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110', 'CSE111'], sems: { 4: ['CSE220'] }, current: 4 }), 'CSE221');
    expect(r.nodes.find(n => n.code === 'CSE220').state).toBe('in-progress');
    expect(r.earliestSemester).toBe(5);
  });
  it('a course whose prerequisites are all done can start next semester', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110', 'CSE111'] }), 'CSE230');
    expect(r.order).toEqual([]); expect(r.earliestSemester).toBe(5);
  });
  it('a completed course needs nothing', () => {
    const r = S.prerequisiteChain(pctx({ completed: ['CSE110', 'CSE111'] }), 'CSE111');
    expect(r.state).toBe('done'); expect(r.earliestSemester).toBeNull();
  });
  it('a course with no listed prerequisites says the data cannot tell "none" from "not recorded"', () => {
    const r = S.prerequisiteChain(pctx(), 'CSE110');
    expect(r.noneListed).toBe(true);
    expect(r.explanation.missing.join(' ')).toContain('cannot tell "none" from "not recorded"');
  });
  it('an unknown course is refused with a reason', () => {
    const r = S.prerequisiteChain(pctx(), 'ZZZ999');
    expect(r.ok).toBe(false); expect(r.message).toContain('not in the curriculum data');
  });
  it('a custom course whose prerequisites were never entered is flagged, not guessed', () => {
    const c = pctx({ customs: { MYC: { code: 'MYC', name: 'My course', credits: 3, isCustom: true } } });
    const r = S.prerequisiteChain(c, 'MYC');
    expect(r.ok).toBe(true); expect(r.explanation.missing.join(' ')).toContain('Prerequisites have not been entered for MYC');
  });
  it('data that loops is not followed forever', () => {
    const c = pctx({ customs: { LA: { code: 'LA', name: 'A', credits: 3, prereqs: ['LB'] }, LB: { code: 'LB', name: 'B', credits: 3, prereqs: ['LA'] } } });
    const r = S.prerequisiteChain(c, 'LA');
    expect(r.ok).toBe(true); expect(r.notes.join(' ')).toContain('needing each other');
  });
  it('for every course in the curriculum: every prerequisite is listed, each follows its own prerequisites, and a chain is never longer than the data', () => {
    const c = pctx();
    Object.keys(cur.courses).forEach(code => {
      const r = S.prerequisiteChain(c, code);
      const have = new Set(r.nodes.map(n => n.code));
      r.nodes.forEach(n => n.listed.forEach(p => expect(have.has(p), code + ' -> ' + p).toBe(true)));
      const pos = new Map(r.order.map((n, i) => [n.code, i]));
      r.order.forEach(n => n.listed.forEach(p => { if (pos.has(p)) expect(pos.get(p)).toBeLessThan(pos.get(n.code)); }));
      r.nodes.forEach(n => n.listed.forEach(p => expect(n.earliest).toBeGreaterThan(r.nodes.find(x => x.code === p).earliest)));
      expect(r.nodes.length).toBeLessThanOrEqual(Object.keys(cur.courses).length);
    });
  });
  it('is stated as a lower bound, with the assumptions visible', () => {
    const e = S.prerequisiteChain(pctx(), 'CSE221').explanation;
    expect(e.assumptions.join(' ')).toContain('lower bound, not a promise'); expect(e.assumptions.join(' ')).toContain('strictly earlier semester');
    expect(e.recordsUsed.join(' ')).toContain('curriculum data');
  });
});

/* =================== guidance =================== */
describe('guidance: purposeful, specific, and only when the records point to it', () => {
  const quiet = () => ({ plan: P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE221'] } })), invalid: [], priorProblem: null, ungradedCurrent: [] });
  it('with nothing specific to point to, there are no actions (no filler)', () => {
    const g = S.buildGuidance(Object.assign(quiet(), { plan: Object.assign(quiet().plan, { requirements: { compulsory: { outstanding: 0, outstandingCredits: 0 } } }) }));
    expect(g.all).toEqual([]);
  });
  it('review an incomplete or unusable record', () => {
    const g = S.buildGuidance(Object.assign(quiet(), { invalid: [{ id: 'a', code: 'CSE110' }, { id: 'b', code: 'MAT120' }], priorProblem: 'incomplete' }));
    const a = g.cgpa.find(x => x.id === 'review-invalid');
    expect(a.evidence).toContain('2 courses'); expect(a.evidence).toContain('CSE110, MAT120'); expect(a.kind).toBe('review-record');
    expect(g.cgpa.some(x => x.id === 'review-prior')).toBe(true);
  });
  it('explore grades for this semester\'s ungraded courses, opening the tool on the first one', () => {
    const g = S.buildGuidance(Object.assign(quiet(), { ungradedCurrent: [{ id: 'x1', code: 'CSE250' }, { id: 'x2', code: 'CSE260' }] }));
    const a = g.cgpa[0];
    expect(a.kind).toBe('explore-grades'); expect(a.evidence).toContain('CSE250, CSE260 are in your current semester'); expect(a.preset).toEqual({ kind: 'grade', courseId: 'x1' });
  });
  it('a current-semester course that was never entered in Course History is tried as a proposed course instead', () => {
    const g = S.buildGuidance(Object.assign(quiet(), { ungradedCurrent: [{ id: null, code: 'CSE250', credits: 3 }] }));
    expect(g.cgpa[0].preset).toEqual({ kind: 'proposed', code: 'CSE250', credits: 3 });
  });
  it('examine an arrangement: a prerequisite order error opens a move for that course', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE370'], 6: ['CSE221'] } }));
    const g = S.buildGuidance({ plan, invalid: [], ungradedCurrent: [] });
    const a = g.planner.find(x => x.kind === 'examine-arrangement');
    expect(a.evidence).toBe('CSE370 is planned in Semester 5, but its prerequisite CSE221 is planned in Semester 6.');
    expect(a.preset).toEqual({ type: 'move', id: 'CSE370' }); expect(a.tool).toBe('plan');
  });
  it('a heavy semester opens "leave a course out" for that semester and says it is credits, not difficulty', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE221', 'CSE230', 'CSE250', 'CSE260', 'CSE331'] } }));
    const a = S.buildGuidance({ plan, invalid: [], ungradedCurrent: [] }).planner.find(x => x.id === 'load-5');
    expect(a.evidence).toContain('not a judgement of difficulty'); expect(a.preset).toEqual({ type: 'leave-out', semId: 's5' });
  });
  it('review a prerequisite that is neither completed nor planned', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE422'] } }));
    const a = S.buildGuidance({ plan, invalid: [], ungradedCurrent: [] }).planner.find(x => x.kind === 'review-prerequisite');
    expect(a.evidence).toContain('CSE422 lists CSE221 as a prerequisite'); expect(a.preset).toEqual({ code: 'CSE422' }); expect(a.tool).toBe('prereq');
  });
  it('check outstanding requirements, mentioning that earlier credits may already cover some', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: {} }));
    const a = S.buildGuidance({ plan, invalid: [], ungradedCurrent: [] }).planner.find(x => x.id === 'requirements');
    expect(a.evidence).toMatch(/^\d+ compulsory courses \(\d+ credits\) are not completed and not placed in any semester\./); expect(a.evidence).toContain('before Gradacus');
  });
  it('is ordered by purpose, capped per page, and has no duplicate ids', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE370', 'CSE422', 'CSE230', 'CSE250', 'CSE260'], 6: ['CSE221'], 8: ['CSE331'] } }));
    const g = S.buildGuidance({ plan, invalid: [{ id: 'a', code: 'X' }], priorProblem: 'incomplete', ungradedCurrent: [{ id: 'u', code: 'U1' }] }, { perPage: 3 });
    expect(g.planner.length).toBeLessThanOrEqual(3); expect(g.cgpa.length).toBeLessThanOrEqual(3);
    const rank = { 'review-record': 0, 'explore-grades': 1, 'examine-arrangement': 2, 'review-prerequisite': 3, 'check-requirements': 4 };
    for (let i = 1; i < g.all.length; i++) expect(rank[g.all[i - 1].kind]).toBeLessThanOrEqual(rank[g.all[i].kind]);
    expect(new Set(g.all.map(a => a.id)).size).toBe(g.all.length);
  });
  it('every action has a title, specific evidence and a tool; none is motivational or pressuring', () => {
    const plan = P.buildModel(pctx({ completed: DONE, sems: { 5: ['CSE370', 'CSE422', 'CSE230', 'CSE250', 'CSE260'], 6: ['CSE221'], 8: ['CSE331'] } }));
    const g = S.buildGuidance({ plan, invalid: [{ id: 'a', code: 'X' }], priorProblem: 'incomplete', ungradedCurrent: [{ id: 'u', code: 'U1' }] });
    expect(g.all.length).toBeGreaterThanOrEqual(5);
    const banned = /\b(great|amazing|keep (it )?up|you can|you got|proud|don'?t give up|stay on track|behind|hurry|deadline|urgent|must|should|need to|catch up|falling|failing|struggl\w*|improve\w*|goal|streak)\b/i;
    g.all.forEach(a => {
      expect(a.title.length).toBeGreaterThan(5); expect(a.evidence.length).toBeGreaterThan(20); expect(['goto', 'grades', 'plan', 'prereq']).toContain(a.tool);
      expect(a.title + ' ' + a.evidence, a.id).not.toMatch(banned);
    });
  });
});
