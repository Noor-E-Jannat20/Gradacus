// Cycle 10: the planning view builds from the model only. These check the wording students see.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../plan-core.js';
import '../plan-view.js';

const P = globalThis.GradacusPlanCore, V = globalThis.GradacusPlanView;
const cur = JSON.parse(readFileSync(new URL('./data/curriculum.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');

function model({ program = 'CSE', completed = [], sems = {}, current = 4, prior = 0 } = {}) {
  const info = code => { const c = cur.courses[String(code).toUpperCase()]; return c ? { code: String(code).toUpperCase(), name: c.name, credits: c.credits, lab: !!c.lab, project: !!c.project, prereqs: c.prereqs } : null; };
  const cc = completed.map(code => ({ code, credits: info(code).credits }));
  return P.buildModel({ program, required: cur.programs[program].credits, earned: cc.reduce((s, c) => s + c.credits, 0) + prior, priorCredits: prior, completedCourses: cc,
    currentSemester: current, curriculum: { foundation: cur.foundation, core: cur.pools[program].core, elective: cur.pools[program].elective }, info,
    semesters: Object.keys(sems).map(n => ({ id: 's' + n, number: +n, codes: sems[n] })) });
}

describe('overview', () => {
  const m = model({ completed: ['CSE110'], sems: { 4: ['CSE111'], 5: ['CSE220'] } });
  const out = V.overviewHtml(m, { gradedCount: 1 });
  it('answers the four questions, in order', () => {
    const q = [...out.matchAll(/<h3 id="plQ\d">([^<]+)<\/h3>/g)].map(x => x[1]);
    expect(q).toEqual(['What have I completed?', 'What am I studying now?', 'What remains?', 'What could I plan next?']);
  });
  it('keeps completed, in progress, planned and not-yet-planned as four figures that add up to the requirement', () => {
    expect(out).toContain('Completed'); expect(out).toContain('In progress'); expect(out).toContain('Planned'); expect(out).toContain('Not yet planned');
    const c = m.credits; expect(c.completed + c.inProgress + c.planned + c.unplanned).toBe(c.required);
  });
  it('the credit bar describes itself for assistive technology', () => {
    expect(out).toMatch(/role="img" aria-label="Of 136 required credits: 3 completed, 3 in progress, 3 planned, 127 not yet planned\./);
  });
  it('says a planned course is not counted as completed', () => { expect(out).toContain('Planned courses are never counted as completed.'); });
  it('states the projection without a calendar date', () => {
    expect(out).toContain('Your plan reaches 9 of 136 credits by Semester 5.');
    expect(out).not.toMatch(/20\d\d(?!-)/.test(out) ? /$^/ : /fall|spring|summer/i);
  });
  it('labels the elective figure as derived and points at the data version', () => {
    expect(out).toContain('Derived:');
    expect(V.overviewHtml(m, { dataNote: 'Curriculum data: version 2026-09-28.' })).toContain('version 2026-09-28');
  });
  it('a new student sees guidance, not zeros pretending to be a plan', () => {
    const empty = V.overviewHtml(model({ sems: { 5: [], 6: [] } }), {});
    expect(empty).toContain('No graded courses in your Course History yet.');
    expect(empty).toContain('Nothing is planned yet, so no projection can be made.');
    expect(empty).not.toContain('Plan check');
  });
  it('escapes anything it prints', () => { expect(V.esc('<b onclick="x">')).toBe('&lt;b onclick=&quot;x&quot;&gt;'); });
});

describe('plan check wording', () => {
  it('tells the student what is wrong and what to do', () => {
    const m = model({ completed: ['CSE110'], sems: { 5: ['CSE221', 'CSE220'] } });
    const text = m.issues.map(V.issueText).join(' ');
    expect(text).toContain('CSE221 is planned in Semester 5, but its prerequisite CSE220 is planned in Semester 5. Move one of them.');
  });
  it('an unrecorded prerequisite is a "check", with a reassurance that it may be fine', () => {
    const m = model({ sems: { 5: ['CSE221'] } });
    expect(V.issueText(m.issues.find(i => i.type === 'prereq-unverified'))).toContain('This is fine if you completed it earlier.');
  });
  it('the workload note compares credits only', () => {
    const m = model({ sems: { 5: ['CSE110', 'CSE111', 'ENG101', 'MAT110', 'PHY111'] } });
    const note = V.semesterNoticeHtml(m.semesters[0], m);
    expect(note).toContain('Heavier than an even pace'); expect(note).toContain('says nothing about how hard the courses are');
  });
  it('an earlier semester says it is history', () => {
    const m = model({ completed: ['CSE110'], sems: { 2: ['CSE110', 'CSE111'] } });
    const note = V.semesterNoticeHtml(m.semesters[0], m);
    expect(note).toContain('Changes here do not alter your Course History.'); expect(note).toContain('1 of 2 planned courses has a passing grade');
  });
});

describe('prerequisite wording never overstates the data', () => {
  const row = (code, sems, completed = []) => { const m = model({ completed, sems }); const sem = m.semesters[0]; return V.rowNoteHtml(sem.courses.find(c => c.code === code), sem, []); };
  it('an empty list reads "No prerequisites listed", not "none"', () => {
    const h = row('CSE110', { 5: ['CSE110'] });
    expect(h).toContain('No prerequisites listed'); expect(h).not.toMatch(/No prerequisites[^ ]/);
  });
  it('shows each prerequisite with its state', () => {
    const h = row('CSE221', { 5: ['CSE221'] });
    expect(h).toContain('CSE220 · not recorded');
    expect(row('CSE111', { 5: ['CSE111'] }, ['CSE110'])).toContain('CSE110 · done');
  });
  it('a past semester row offers no Move control', () => {
    const m = model({ sems: { 2: ['CSE110'], 5: [] } });
    expect(V.rowNoteHtml(m.semesters[0].courses[0], m.semesters[0], [{ id: 's5', number: 5 }])).not.toContain('data-move');
  });
  it('a future semester row offers Move to the other open semesters', () => {
    const m = model({ sems: { 5: ['CSE110'], 6: [] } });
    const h = V.rowNoteHtml(m.semesters[0].courses[0], m.semesters[0], [{ id: 's6', number: 6 }]);
    expect(h).toContain('data-move="CSE110"'); expect(h).toContain('Semester 6');
  });
});

describe('wiring and regression guards', () => {
  it('the overview panel exists and the old three-tile summary is gone', () => {
    expect(html).toContain('id="plOverview"');
    ['plannerCompleted', 'plannerPlanned', 'plannerRemaining'].forEach(id => expect(html).not.toContain(`id="${id}"`));
  });
  it('plan-core loads before app.js', () => {
    expect(html.indexOf('plan-core.js')).toBeGreaterThan(-1);
    expect(html.indexOf('plan-view.js')).toBeLessThan(html.indexOf('app.js?v='));
  });
  it('the planner never writes to Course History', () => {
    const planner = app.slice(app.indexOf('/* ---------------- planning model (Cycle 10)'), app.indexOf('document.getElementById(\'plannerProgram\')'));
    expect(planner).not.toMatch(/state\.courses\s*(=[^=]|\.push|\.splice|\.sort)|state\.priorC/);
    expect(planner).not.toMatch(/\.grade\s*=[^=]/);
  });
  it('credit requirements still come from the curriculum program totals', () => {
    expect(app).toContain("state.planner.program === 'CSE' ? 136 : 124");
  });
  it('no streak or difficulty language entered the planning files', () => {
    ['plan-core.js', 'plan-view.js'].forEach(f => {
      const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace('says nothing about how hard the courses are', '');
      expect(t).not.toMatch(/streak/i); expect(t).not.toMatch(/difficult|\beasy\b|\bhard\b/i);
    });
  });
});
