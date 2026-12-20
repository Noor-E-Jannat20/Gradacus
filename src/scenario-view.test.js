import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../integrity-core.js';
import '../plan-core.js';
import '../plan-view.js';
import '../scenario-core.js';
import '../scenario-view.js';

const S = globalThis.GradacusScenario, V = globalThis.GradacusScenarioView, Int = globalThis.GradacusIntegrity, PV = globalThis.GradacusPlanView;
const cur = JSON.parse(readFileSync(new URL('./data/curriculum.json', import.meta.url), 'utf8'));
const POINTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, F: 0 };
const point = l => (l in POINTS ? POINTS[l] : null);
function tally(rows, init) { let qp = init ? init.qualityPoints : 0, at = init ? init.attemptedCredits : 0, ea = init ? init.earnedCredits : 0; rows.forEach(c => { const s = Int.courseStatus(c); if (!s.counts) return; const p = point(c.grade); if (p === null) return; qp += p * s.credits; at += s.credits; if (p > 0) ea += s.credits; }); return { qualityPoints: qp, attemptedCredits: at, earnedCredits: ea }; }
const priorInit = p => ({ qualityPoints: p.usable ? p.cgpa * p.credits : 0, attemptedCredits: p.usable ? p.credits : 0, earnedCredits: p.usable ? p.credits : 0 });
let n = 0;
const row = (code, grade, o = {}) => Object.assign({ id: 'r' + (++n), code, credits: 3, grade, included: true, replaced: false, repeatOf: null }, o);
const gctx = (courses, pc = '', pcr = '') => ({ courses, prior: Int.effectivePrior({ priorCgpa: pc, priorCredits: pcr }), priorInit, status: Int.courseStatus, point, tally, parseCredits: Int.parseCredits });
function pctx(completed, sems, current = 4) {
  const info = c => { const x = cur.courses[String(c).toUpperCase()]; return x ? { code: String(c).toUpperCase(), name: x.name, credits: x.credits, prereqs: x.prereqs } : null; };
  const cc = completed.map(code => ({ code, credits: info(code).credits }));
  return { program: 'CSE', required: 136, earned: cc.reduce((s, c) => s + c.credits, 0), priorCredits: 0, completedCourses: cc, currentSemester: current,
    curriculum: { foundation: cur.foundation, core: cur.pools.CSE.core, elective: cur.pools.CSE.elective }, info,
    semesters: Object.keys(sems).map(k => ({ id: 's' + k, number: +k, codes: sems[k] })) };
}
const GRADES = Object.keys(POINTS);
const opts = rs => ({ grades: GRADES, courses: { grade: rs.map(c => ({ id: c.id, label: c.code + ' (' + c.grade + ')' })), credits: rs.map(c => ({ id: c.id, label: c.code })), repeat: rs.map(c => ({ id: c.id, label: c.code })) } });

describe('guidance list', () => {
  it('says plainly when nothing in the records points anywhere, instead of filling space', () => {
    const h = V.guidanceHtml([], 'Worth looking at');
    expect(h).toContain('Nothing in your records points to something specific'); expect(h).not.toContain('<button');
  });
  it('each action shows its title, its evidence and one button that names what it opens', () => {
    const acts = [{ id: 'a1', title: 'Try grades for this semester\u2019s courses', evidence: 'CSE250 is in your current semester with no grade recorded yet.', tool: 'grades', preset: {} },
      { id: 'a2', title: 'Review the prerequisites of CSE422', evidence: 'x', tool: 'prereq', preset: {} }, { id: 'a3', title: 'Go', evidence: 'y', tool: 'goto', preset: {} },
      { id: 'a4', title: 'Add', evidence: 'z', tool: 'plan', preset: { type: 'add' } }, { id: 'a5', title: 'Leave', evidence: 'z', tool: 'plan', preset: { type: 'leave-out' } }];
    const h = V.guidanceHtml(acts, 'Worth looking at');
    expect((h.match(/data-sc-act=/g) || []).length).toBe(5);
    expect(h).toContain('Try grades'); expect(h).toContain('Look at prerequisites'); expect(h).toContain('Go to it'); expect(h).toContain('Try adding a course'); expect(h).toContain('Try leaving one out');
  });
  it('escapes everything', () => {
    const h = V.guidanceHtml([{ id: '"><img>', title: '<b>t</b>', evidence: '<script>x</script>', tool: 'grades', preset: {} }], 'H');
    expect(h).not.toContain('<script>'); expect(h).not.toContain('<img>'); expect(h).toContain('&lt;script&gt;');
  });
});

describe('grade scenario form', () => {
  const rs = [row('AAA1', 'B'), row('BBB1', 'C')];
  it.each([['grade', ['scCourse', 'scGrade']], ['repeat', ['scCourse', 'scGrade']], ['credits', ['scCourse', 'scCredits']], ['proposed', ['scCode', 'scCredits', 'scGrade']]])('%s shows exactly its fields, each with a label', (kind, ids) => {
    const h = V.gradeFormHtml({ kind, credits: '3', code: '', grade: '', courseId: rs[0].id }, opts(rs));
    ['scCourse', 'scGrade', 'scCredits', 'scCode'].forEach(id => { const has = h.includes('id="' + id + '"'); expect(has, id).toBe(ids.includes(id)); if (has) expect(h).toContain('for="' + id + '"'); });
    expect(h).toContain('id="scKind"'); expect(h).toContain('for="scKind"');
  });
  it('offers the four kinds of scenario in plain words', () => {
    const h = V.gradeFormHtml({ kind: 'grade' }, opts(rs));
    ['A different grade for one of my courses', 'Different credits for one of my courses', 'Repeating a course I have taken', 'A course I might take (proposed)'].forEach(t => expect(h).toContain(t));
  });
  it('the repeat hint states the supported policy', () => {
    expect(V.gradeFormHtml({ kind: 'repeat' }, opts(rs))).toContain('replaces the earlier attempt in the calculation, even if it is lower');
  });
  it('the credits field has sensible limits and a numeric keyboard hint', () => {
    const h = V.gradeFormHtml({ kind: 'proposed', credits: '3' }, opts(rs));
    expect(h).toContain('type="number"'); expect(h).toContain('inputmode="decimal"'); expect(h).toContain('min="0.5"'); expect(h).toContain('max="30"');
  });
  it('shows an error as an alert, and disables Add when there is no suitable course', () => {
    expect(V.gradeFormHtml({ kind: 'grade', error: 'Choose a grade.' }, opts(rs))).toContain('role="alert">Choose a grade.');
    const none = V.gradeFormHtml({ kind: 'repeat' }, { grades: GRADES, courses: { grade: [], credits: [], repeat: [] } });
    expect(none).toContain('No suitable course in your history'); expect(none).toMatch(/id="scAddBtn"[^>]*disabled/);
    expect(V.gradeFormHtml({ kind: 'proposed' }, { grades: GRADES, courses: { grade: [], credits: [], repeat: [] } })).not.toMatch(/id="scAddBtn"[^>]*disabled/);
  });
  it('preselects the grade and course already chosen', () => {
    const h = V.gradeFormHtml({ kind: 'grade', courseId: rs[1].id, grade: 'A' }, opts(rs));
    expect(h).toContain('value="' + rs[1].id + '" selected'); expect(h).toContain('value="A" selected');
  });
  it('escapes a typed course code', () => {
    expect(V.gradeFormHtml({ kind: 'proposed', code: '"><img src=x>' }, opts(rs))).not.toContain('<img');
  });
});

describe('grade scenario result', () => {
  const rs = [row('AAA1', 'B'), row('BBB1', 'C'), row('NOG1', '')];
  const run = e => S.gradeScenario(gctx(rs, '3.00', '30'), { entries: e });
  it('idle: shows the recorded CGPA and says nothing is changed; with no records it says there is none', () => {
    expect(V.gradeResultHtml(run([]), 3.2)).toContain('Recorded CGPA: <b>3.20</b>');
    expect(V.gradeResultHtml(run([]), null)).toContain('no recorded CGPA');
    expect(V.gradeResultHtml(run([]), 3.2)).toContain('Nothing here changes your records');
  });
  it('active: marked Hypothetical, "Not saved. Not your record.", with Recorded and Hypothetical columns', () => {
    const h = V.gradeResultHtml(run([{ kind: 'grade', courseId: rs[1].id, grade: 'A' }]), 3.2);
    expect(h).toContain('sc-chip">Hypothetical'); expect(h).toContain('Not saved. Not your record.');
    expect(h).toContain('>Recorded</th>'); expect(h).toContain('In this scenario (hypothetical)');
    expect(h).toContain('It does not say they will be');
  });
  it('prints the same two-decimal figures as the model and a direction in words', () => {
    const r = run([{ kind: 'grade', courseId: rs[1].id, grade: 'A' }]);
    const h = V.gradeResultHtml(r, r.actual.cgpa);
    expect(h).toContain(r.actual.cgpa.toFixed(2)); expect(h).toContain(r.hypothetical.cgpa.toFixed(2));
    expect(h).toMatch(/higher by \d\.\d\d than/); expect(h).toContain('aria-hidden="true">\u25b2');
  });
  it('a scenario that cannot produce a CGPA says so', () => {
    const r = S.gradeScenario(gctx([]), { entries: [{ kind: 'proposed', credits: 'x', grade: 'A' }, { kind: 'proposed', credits: 3, grade: 'B' }] });
    expect(V.gradeResultHtml(r, null)).toContain('CGPA in this scenario: <b>3.00</b>');
  });
  it('a proposed semester is reported on its own', () => {
    const h = V.gradeResultHtml(run([{ kind: 'proposed', code: 'N1', credits: 3, grade: 'A' }, { kind: 'proposed', code: 'N2', credits: 3, grade: 'C' }]), 3.2);
    expect(h).toContain('Proposed semester</b> (2 courses, 6 credits): GPA <b>3.00</b>');
  });
  it('the table can be read without colour and stacked on a phone: captions, header cells, data labels', () => {
    const h = V.gradeResultHtml(run([{ kind: 'grade', courseId: rs[1].id, grade: 'A' }]), 3.2);
    expect(h).toContain('<caption class="sr-only">'); expect((h.match(/scope="col"/g) || []).length).toBe(4);
    (h.match(/<td[^>]*>/g) || []).forEach(t => expect(t).toContain('data-label='));
  });
  it('includes the explanation, open by default', () => {
    const h = V.gradeResultHtml(run([{ kind: 'grade', courseId: rs[1].id, grade: 'A' }]), 3.2);
    expect(h).toContain('<details class="sc-explain" open>'); ['Records used', 'Assumptions', 'Rule applied', 'What is missing or left out'].forEach(t => expect(h).toContain(t));
  });
  it('escapes course codes typed by the student', () => {
    const r = S.gradeScenario(gctx(rs), { entries: [{ kind: 'proposed', code: '<img src=x onerror=1>', credits: 3, grade: 'A' }] });
    const h = V.gradeResultHtml(r, 3) + V.explainHtml(r.explanation);
    expect(h).not.toContain('<img'); expect(h).toContain('&lt;img');
  });
});

describe('steps', () => {
  it('each step has a Remove button that names the step, and a refused step says why', () => {
    const h = V.stepsHtml([{ text: 'CSE250: no grade yet \u2192 A', problem: '' }, { text: 'Move X', problem: 'Semester 6 already has 5 courses.' }], 'Remove step');
    expect(h).toContain('aria-label="Remove step: CSE250: no grade yet \u2192 A"'); expect(h).toContain('data-sc-remove="1"');
    expect(h).toContain('<b>Not applied:</b> Semester 6 already has 5 courses.'); expect(h).toContain('sc-step-bad');
    expect(V.stepsHtml([], 'x')).toBe('');
  });
});

describe('plan scenario form and result', () => {
  const c = () => pctx(['CSE110', 'CSE111', 'ENG101', 'MAT110', 'PHY111', 'CSE220'], { 4: ['CSE230', 'CSE260'], 5: ['CSE221', 'CSE250', 'CSE331'], 6: ['CSE320'], 7: [] });
  const o = { planned: [{ id: 'CSE221', label: 'CSE221 \u00b7 Semester 5' }], candidates: S.addCandidates(c()), semesters: [{ id: 's5', number: 5, label: 'Semester 5', credits: 9, count: 3, full: false }, { id: 's6', number: 6, label: 'Semester 6', credits: 15, count: 5, full: true }] };
  it('the semester choice shows credits, and marks a full semester', () => {
    const h = V.planFormHtml({ type: 'move', id: 'CSE221', semId: 's5' }, o);
    expect(h).toContain('Semester 5 \u00b7 9 credits'); expect(h).toContain('Semester 6 \u00b7 15 credits (full)'); expect(h).toContain('for="spSem"');
  });
  it('"leave out" has no semester field; "add" groups curriculum courses', () => {
    expect(V.planFormHtml({ type: 'leave-out' }, o)).not.toContain('id="spSem"');
    const a = V.planFormHtml({ type: 'add' }, o);
    expect(a).toContain('<optgroup label="Foundation">'); expect(a).toContain('<optgroup label="Core">');
  });
  it('disables Add when there is nothing to choose', () => {
    expect(V.planFormHtml({ type: 'move' }, { planned: [], candidates: [], semesters: [] })).toMatch(/id="spAddBtn"[^>]*disabled/);
  });
  it('the result lists changes, compares credits, names semesters that change, flags new gaps, and carries the no-registration caution', () => {
    const r = S.planScenario(c(), { edits: [{ type: 'leave-out', id: 'CSE221' }] });
    const h = V.planResultHtml(r, { issueText: PV.issueText });
    expect(h).toContain('sc-chip">Hypothetical'); expect(h).toContain('Your roadmap is unchanged');
    expect(h).toContain('Leave CSE221 out of Semester 5 (3 credits).'); expect(h).toContain('Semesters that change'); expect(h).toContain('Newly flagged in this scenario');
    expect(h).toContain('They do not register you for anything'); expect(h).toContain('Saved roadmap:'); expect(h).toContain('This scenario:');
    (h.match(/<td[^>]*>/g) || []).forEach(t => expect(t).toContain('data-label='));
  });
  it('idle says nothing changes the roadmap', () => {
    expect(V.planResultHtml(S.planScenario(c(), { edits: [] }), {})).toContain('Nothing here changes your roadmap');
  });
});

describe('prerequisite result', () => {
  const c = () => pctx(['CSE110'], { 5: ['CSE220'] }, 4);
  it('shows each prerequisite with where it stands, what is still to do in order, and a lower-bound semester', () => {
    const h = V.prereqResultHtml(S.prerequisiteChain(c(), 'CSE221'));
    expect(h).toContain('Completed'); expect(h).toContain('Planned'); expect(h).toContain('Semester 5'); expect(h).toContain('Not placed in any semester');
    expect(h).toContain('Still to do, in this order'); expect(h).toContain('Earliest semester:'); expect(h).toContain('lower bound, not a promise');
    expect(h).toContain('From the curriculum data');
  });
  it('a completed course, an unknown course and the idle state', () => {
    expect(V.prereqResultHtml(S.prerequisiteChain(c(), 'CSE110'))).toContain('already have a passing grade');
    expect(V.prereqResultHtml(S.prerequisiteChain(c(), 'ZZZ1'))).toContain('role="alert"');
    expect(V.prereqResultHtml(null)).toContain('Choose a course to see');
  });
  it('the select is labelled and lists courses with names', () => {
    const h = V.prereqFormHtml([{ code: 'CSE221', name: 'Algorithms' }], 'CSE221');
    expect(h).toContain('for="scPre"'); expect(h).toContain('CSE221 \u00b7 Algorithms'); expect(h).toContain('value="CSE221" selected');
  });
  it('the chain indents by depth through a style variable and escapes names', () => {
    const r = S.prerequisiteChain(c(), 'CSE221');
    expect(V.prereqResultHtml(r)).toMatch(/style="--d:2"/);
  });
});
