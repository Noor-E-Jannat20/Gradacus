// Cycle 10: planning calculations and validation, run against the REAL curriculum data (src/data/curriculum.json).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../plan-core.js';

const P = globalThis.GradacusPlanCore;
const cur = JSON.parse(readFileSync(new URL('./data/curriculum.json', import.meta.url), 'utf8'));
const pools = prog => ({ foundation: cur.foundation, core: cur.pools[prog].core, elective: cur.pools[prog].elective });

// Build a context the way app.js does. sems: { 4: ['CSE220'], 5: [...] }. completed: codes with a passing grade.
function ctxFor({ program = 'CSE', completed = [], sems = {}, current = 4, earned, prior = 0, customs = {}, options } = {}) {
  const info = code => {
    const k = String(code);
    if (customs[k]) return customs[k];
    const c = cur.courses[String(code).toUpperCase()];
    return c ? { code: String(code).toUpperCase(), name: c.name, credits: c.credits, lab: !!c.lab, project: !!c.project, prereqs: c.prereqs } : null;
  };
  const completedCourses = completed.map(code => ({ code, credits: (info(code) || { credits: 3 }).credits }));
  const sum = completedCourses.reduce((s, c) => s + c.credits, 0);
  return {
    program, required: cur.programs[program].credits, earned: earned != null ? earned : sum + prior, priorCredits: prior,
    completedCourses, currentSemester: current, curriculum: pools(program), info, options,
    semesters: Object.keys(sems).map(n => ({ id: 's' + n, number: +n, codes: sems[n] }))
  };
}

describe('curriculum data the planner relies on', () => {
  it('every prerequisite points at a known course, and no course needs itself', () => {
    Object.entries(cur.courses).forEach(([code, c]) => c.prereqs.forEach(p => { expect(cur.courses[p], `${code} -> ${p}`).toBeTruthy(); expect(p).not.toBe(code); }));
  });
  it('program totals are the credits the app already uses', () => {
    expect(cur.programs.CSE.credits).toBe(136); expect(cur.programs.CS.credits).toBe(124);
  });
});

describe('credits: completed, in progress, planned, projected stay separate', () => {
  it('a planned course is never counted as completed', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 5: ['CSE111'] }, current: 4 }));
    expect(m.credits.completed).toBe(3);
    expect(m.credits.planned).toBe(3);
    expect(m.credits.projected).toBe(6);
  });
  it('current-semester courses are "in progress", future ones are "planned"', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 4: ['CSE111'], 5: ['CSE220'] }, current: 4 }));
    expect(m.credits.inProgress).toBe(3);
    expect(m.credits.planned).toBe(3);
    expect(m.credits.committed).toBe(6);
  });
  it('a course that is already completed is not counted as planned', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110', 'CSE111'], sems: { 5: ['CSE111', 'CSE220'] }, current: 4 }));
    expect(m.credits.planned).toBe(3);
    expect(m.issues.some(i => i.type === 'already-completed' && i.code === 'CSE111')).toBe(true);
  });
  it('courses in earlier semesters are history: not planned, flagged only when no grade is recorded', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110', 'CSE230'], sems: { 2: ['CSE110', 'CSE111'], 5: ['CSE220'] }, current: 4 }));    // CSE220 needs CSE111 and CSE230
    expect(m.credits.planned).toBe(3);
    expect(m.issues.filter(i => i.type === 'past-unrecorded').map(i => i.code)).toEqual(['CSE111']);
    expect(m.issues.some(i => i.type === 'prereq-order' || i.type === 'prereq-unverified')).toBe(false);
  });
  it('remaining = required - completed; not-planned = remaining - committed; never negative', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110', 'CSE111'], sems: { 5: ['CSE220'] }, current: 4 }));
    expect(m.credits.remaining).toBe(130);
    expect(m.credits.unplanned).toBe(127);
    const over = P.buildModel(ctxFor({ earned: 140, current: 4 }));
    expect(over.credits.remaining).toBe(0); expect(over.credits.unplanned).toBe(0);
  });
  it('the same course placed twice is counted once', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: ['CSE110'], 6: ['CSE110'] }, current: 4 }));
    expect(m.credits.planned).toBe(3);
  });
  it('projected can exceed the requirement and says so', () => {
    const m = P.buildModel(ctxFor({ earned: 134, sems: { 5: ['CSE110', 'CSE111'] }, current: 4 }));
    expect(m.credits.surplus).toBe(4); expect(m.graduation.state).toBe('covered');
  });
  it('previously completed credits count as completed without being matched to a course', () => {
    const m = P.buildModel(ctxFor({ prior: 30, completed: ['CSE110'] }));
    expect(m.credits.completed).toBe(33);
    expect(m.requirements.priorUnmatched).toBe(true);
  });
});

describe('prerequisites are read from the curriculum data and never invented', () => {
  it('reports each prerequisite as done / planned / late / missing', () => {
    const c = ctxFor({ completed: ['CSE110'], sems: { 5: ['CSE220'], 6: ['CSE221'] }, current: 4 });
    expect(P.prereqStates(c, 'CSE111', 5).items.map(i => i.state)).toEqual(['done']);
    expect(P.prereqStates(c, 'CSE221', 6).items.map(i => i.state)).toEqual(['planned']);
    expect(P.prereqStates(c, 'CSE221', 5).items.map(i => i.state)).toEqual(['late']);
    const c2 = ctxFor({ completed: ['CSE110'], sems: { 3: ['CSE230'], 5: ['CSE220'] }, current: 2 });          // CSE220 needs CSE111 (not placed) and CSE230 (planned)
    expect(P.prereqStates(c2, 'CSE220', 5).items.map(i => i.state)).toEqual(['missing', 'planned']);
  });
  it('an empty list means "none listed", and a custom course with no list is "not known", not "none"', () => {
    const c = ctxFor({ customs: { CUST_1: { code: 'XYZ1', name: 'Own course', credits: 3, isCustom: true } } });
    expect(P.prereqList(c, 'CSE110')).toEqual({ known: true, codes: [] });
    expect(P.prereqList(c, 'CUST_1')).toEqual({ known: false, codes: [] });
  });
  it('a custom course may carry its own prerequisites', () => {
    const c = ctxFor({ completed: ['CSE110'], customs: { CUST_1: { code: 'XYZ1', name: 'Own', credits: 3, isCustom: true, prereqs: ['CSE110'] } } });
    expect(P.prereqStates(c, 'CUST_1', 5).items[0].state).toBe('done');
  });
});

describe('preventing obvious prerequisite violations', () => {
  const base = { completed: ['CSE110'], sems: { 5: ['CSE220'], 6: [], 7: [] }, current: 4 };
  it('blocks a course in the same semester as its prerequisite', () => {
    const r = P.checkPlacement(ctxFor(base), 'CSE221', 5);
    expect(r.ok).toBe(false); expect(r.blockers[0]).toMatchObject({ type: 'prereq-order', prereq: 'CSE220', prereqSemester: 5 });
  });
  it('blocks a course before its prerequisite', () => {
    const c = ctxFor({ completed: ['CSE110'], sems: { 5: [], 6: ['CSE220'] }, current: 4 });
    expect(P.checkPlacement(c, 'CSE221', 5).ok).toBe(false);
  });
  it('allows a course after its prerequisite', () => {
    expect(P.checkPlacement(ctxFor(base), 'CSE221', 6).ok).toBe(true);
  });
  it('allows a course whose prerequisite is completed', () => {
    expect(P.checkPlacement(ctxFor({ completed: ['CSE110'], sems: { 5: [] }, current: 4 }), 'CSE111', 5).ok).toBe(true);
  });
  it('does NOT block when a prerequisite is simply not recorded: it warns, because earlier study may not be in Gradacus', () => {
    const r = P.checkPlacement(ctxFor({ sems: { 5: [] }, current: 4 }), 'CSE221', 5);
    expect(r.ok).toBe(true); expect(r.warnings.map(w => w.type)).toContain('prereq-unverified');
  });
  it('blocks placing a prerequisite at or after a course that needs it', () => {
    const c = ctxFor({ completed: ['CSE110', 'CSE111'], sems: { 5: [], 6: ['CSE221'], 7: [] }, current: 4 });
    const r = P.checkPlacement(c, 'CSE220', 6);
    expect(r.ok).toBe(false); expect(r.blockers[0]).toMatchObject({ type: 'dependent-order', dependentKey: 'CSE221' });
    expect(P.checkPlacement(c, 'CSE220', 5).ok).toBe(true);
  });
  it('does not check placements in past semesters: those are history', () => {
    const c = ctxFor({ sems: { 2: [] }, current: 4 });
    expect(P.checkPlacement(c, 'CSE221', 2).ok).toBe(true);
  });
  it('messages name the course, the prerequisite and what to do', () => {
    const c = ctxFor(base);
    const msg = P.blockerMessage(c, P.checkPlacement(c, 'CSE221', 5).blockers[0]);
    expect(msg).toContain('CSE221'); expect(msg).toContain('CSE220'); expect(msg).toContain('Semester 5');
  });
});

describe('moving courses between semesters', () => {
  const c0 = () => ctxFor({ completed: ['CSE110'], sems: { 5: ['CSE220'], 6: [], 7: [] }, current: 4 });
  it('moves a course and leaves the original plan object untouched', () => {
    const c = c0(); const before = JSON.stringify(c.semesters);
    const r = P.placeCourse(c, 'CSE220', 's6');
    expect(r.ok).toBe(true);
    expect(r.semesters.find(s => s.id === 's6').codes).toEqual(['CSE220']);
    expect(r.semesters.find(s => s.id === 's5').codes).toEqual([]);
    expect(JSON.stringify(c.semesters)).toBe(before);
  });
  it('refuses a move that breaks a prerequisite and says why', () => {
    const c = ctxFor({ completed: ['CSE110', 'CSE111'], sems: { 5: ['CSE220'], 6: ['CSE221'], 7: [] }, current: 4 });
    const r = P.placeCourse(c, 'CSE221', 's5');
    expect(r.ok).toBe(false); expect(r.reason).toBe('blocked');
    const r2 = P.placeCourse(c, 'CSE220', 's7');
    expect(r2.ok).toBe(false); expect(r2.blockers[0].type).toBe('dependent-order');
  });
  it('refuses a full semester, the same semester, and a missing semester', () => {
    const full = ctxFor({ sems: { 5: ['CSE110', 'ENG101', 'MAT110', 'PHY111', 'HUM103'], 6: ['STA201'] }, current: 4 });
    expect(P.placeCourse(full, 'STA201', 's5').reason).toBe('full');
    expect(P.placeCourse(full, 'STA201', 's6').reason).toBe('same-semester');
    expect(P.placeCourse(full, 'STA201', 'nope').reason).toBe('no-semester');
  });
  it('a move changes the plan only: completed credits are identical before and after', () => {
    const c = c0(); const before = P.buildModel(c).credits.completed;
    const r = P.placeCourse(c, 'CSE220', 's6');
    expect(P.buildModel(P.placeCourse(c, 'CSE220', 's7').ok ? { ...c, semesters: r.semesters } : c).credits.completed).toBe(before);
  });
});

describe('requirements: compulsory, elective and other credits', () => {
  it('foundation + core are the compulsory list; CSE has 112 compulsory credits, leaving 24 derived', () => {
    const m = P.buildModel(ctxFor({}));
    expect(m.requirements.compulsory.total).toBe(112);
    expect(m.requirements.other.required).toBe(24);
    expect(m.requirements.other.derived).toBe(true);
  });
  it('CS: 85 compulsory credits, 39 derived', () => {
    const m = P.buildModel(ctxFor({ program: 'CS' }));
    expect(m.requirements.compulsory.total).toBe(85); expect(m.requirements.other.required).toBe(39);
  });
  it('classifies each compulsory course as completed / in progress / planned / not planned', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 4: ['CSE111'], 5: ['CSE220'] }, current: 4 }));
    const st = code => m.requirements.compulsory.items.find(i => i.code === code).state;
    expect(st('CSE110')).toBe('completed'); expect(st('CSE111')).toBe('in-progress'); expect(st('CSE220')).toBe('planned'); expect(st('CSE221')).toBe('not-planned');
    expect(m.requirements.compulsory.completed + m.requirements.compulsory.inProgress + m.requirements.compulsory.planned + m.requirements.compulsory.outstanding).toBe(m.requirements.compulsory.count);
  });
  it('counts a non-compulsory course as elective/other credit, recorded or planned', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE310'], sems: { 5: ['CSE342'] }, current: 4 }));
    expect(m.requirements.other.recorded).toBe(3); expect(m.requirements.other.planned).toBe(3);
    expect(m.requirements.other.stillNeeded).toBe(18);
  });
  it('surfaces a non-compulsory course that a compulsory course needs first (CS: CSE320 for CSE421)', () => {
    const cs = P.buildModel(ctxFor({ program: 'CS' })).requirements.impliedPrereqs;
    expect(cs.map(i => i.code)).toContain('CSE320');
    expect(cs.find(i => i.code === 'CSE320').neededFor).toBe('CSE421');
    expect(P.buildModel(ctxFor({ program: 'CSE' })).requirements.impliedPrereqs).toEqual([]);
  });
  it('implied prerequisites follow the plan: planned, then completed', () => {
    const planned = P.buildModel(ctxFor({ program: 'CS', sems: { 5: ['CSE320'] }, current: 4 })).requirements.impliedPrereqs.find(i => i.code === 'CSE320');
    expect(planned.state).toBe('planned');
    const done = P.buildModel(ctxFor({ program: 'CS', completed: ['CSE320'] })).requirements.impliedPrereqs.find(i => i.code === 'CSE320');
    expect(done.state).toBe('completed');
  });
  it('compulsory credit sums reconcile with the program total', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 4: ['CSE111'], 5: ['CSE220'] }, current: 4 }));
    const r = m.requirements.compulsory;
    expect(r.completedCredits + r.inProgressCredits + r.plannedCredits + r.outstandingCredits).toBeCloseTo(r.total, 5);
  });
});

describe('workload', () => {
  it('flags a semester only when its credits exceed an even pace by more than one course', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: ['CSE110', 'CSE111', 'ENG101', 'MAT110', 'PHY111'], 6: ['CSE220', 'CSE221', 'HUM103'] }, current: 4 }));
    expect(m.pace.perSemester).toBe(11.3); expect(m.pace.heavyAbove).toBe(14.3);
    expect(m.semesters.find(s => s.number === 5).heavy).toBe(true);     // 15 cr
    expect(m.semesters.find(s => s.number === 6).heavy).toBe(false);    // 9 cr
  });
  it('never flags a past semester, and says nothing about difficulty', () => {
    const m = P.buildModel(ctxFor({ sems: { 2: ['CSE110', 'CSE111', 'ENG101', 'MAT110', 'PHY111'] }, current: 4 }));
    expect(m.semesters[0].heavy).toBe(false);
    expect(JSON.stringify(m)).not.toMatch(/difficult|hard|easy/i);
  });
  it('compares a past semester\'s plan with what the records show', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 2: ['CSE110', 'CSE111'] }, current: 4 }));
    expect(m.semesters[0].record).toMatchObject({ placed: 2, completedCount: 1, unrecordedCount: 1, completedCredits: 3 });
  });
  it('the heaviness margin can be changed', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: ['CSE110', 'CSE111', 'ENG101', 'MAT110'] }, current: 4, options: { heavyMarginCredits: 0 } }));
    expect(m.semesters[0].heavy).toBe(true);    // 12 cr > 11.3
  });
});

describe('incomplete planning information is highlighted, not hidden', () => {
  it('flags a custom course with no name, the placeholder code, or zero credits', () => {
    const customs = { CUST_1: { code: 'CUSTOM', name: '', credits: 3, isCustom: true }, CUST_2: { code: 'ABC1', name: 'Own', credits: 0, isCustom: true } };
    const m = P.buildModel(ctxFor({ sems: { 5: ['CUST_1', 'CUST_2'] }, customs, current: 4 }));
    expect(m.issues.filter(i => i.type === 'custom-incomplete').length).toBe(2);
  });
  it('flags an unknown course code', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: ['ZZZ999'] }, current: 4 }));
    expect(m.issues.some(i => i.type === 'unknown-course')).toBe(true);
  });
  it('flags an empty semester only when a later semester has courses', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: [], 6: ['CSE110'], 7: [] }, current: 4 }));
    expect(m.issues.filter(i => i.type === 'empty-gap').map(i => i.semester)).toEqual([5]);
  });
  it('a brand new plan of empty blocks produces no noise', () => {
    const m = P.buildModel(ctxFor({ sems: { 5: [], 6: [], 7: [], 8: [] }, current: 4 }));
    expect(m.issues).toEqual([]);
  });
  it('lists issues with errors first', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 5: ['CSE221', 'CSE220'] }, current: 4 }));
    expect(m.issues[0].severity).toBe('error');
    expect(m.issueCounts.error).toBeGreaterThan(0);
  });
});

describe('what could I plan next', () => {
  it('suggests only courses whose listed prerequisites are completed or being taken now', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110', 'ENG101', 'MAT110', 'CSE230'], sems: { 4: ['CSE111'], 5: [] }, current: 4 }));
    const codes = m.suggestions.map(s => s.code);
    expect(codes).toContain('CSE220');            // CSE111 is in progress
    expect(codes).toContain('ENG102');            // ENG101 completed
    expect(codes).not.toContain('CSE221');        // CSE220 not yet done or in progress
    expect(codes).not.toContain('CSE110');        // completed
    expect(codes).not.toContain('CSE111');        // already placed
  });
  it('ranks by how many courses a course unlocks (from the data), not by an assumed order', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110', 'CSE111', 'CSE230', 'ENG101', 'MAT110'], sems: { 5: [] }, current: 4 }));
    const u = m.suggestions.map(s => s.unlocks);
    expect(u).toEqual(u.slice().sort((a, b) => b - a));
    expect(m.suggestions[0].code).toBe('CSE220');
    expect(m.suggestions[0].unlocks).toBeGreaterThan(3);
  });
  it('puts compulsory courses first, and targets the first future semester with room', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 4: [], 5: [] }, current: 4 }));
    expect(m.suggestions.every(s => s.kind === 'compulsory')).toBe(true);
    expect(m.suggestions[0].semester).toBe(5); expect(m.suggestions[0].canAdd).toBe(true);
  });
  it('offers no add target when there is no future semester', () => {
    const m = P.buildModel(ctxFor({ completed: ['CSE110'], sems: { 4: [] }, current: 4 }));
    expect(m.suggestions.length).toBeGreaterThan(0); expect(m.suggestions.every(s => s.canAdd === false)).toBe(true);
  });
  it('never suggests a course with unknown prerequisite data', () => {
    const customs = { CUST_9: { code: 'ZZ1', name: 'Own', credits: 3, isCustom: true } };
    const m = P.buildModel(ctxFor({ customs, sems: { 5: [] }, current: 4 }));
    expect(m.suggestions.map(s => s.code)).not.toContain('ZZ1');
  });
  it('respects the suggestion limit', () => {
    expect(P.buildModel(ctxFor({ sems: { 5: [] }, current: 4 })).suggestions.length).toBeLessThanOrEqual(6);
  });
});

describe('degree progression and graduation', () => {
  it('complete when nothing remains', () => { expect(P.buildModel(ctxFor({ earned: 136 })).graduation.state).toBe('complete'); });
  it('no plan when something remains and nothing is planned', () => { expect(P.buildModel(ctxFor({ earned: 30 })).graduation.state).toBe('no-plan'); });
  it('short when the plan does not cover the remainder, with the amount left', () => {
    const g = P.buildModel(ctxFor({ earned: 30, sems: { 5: ['CSE220'] }, current: 4 })).graduation;
    expect(g.state).toBe('short'); expect(g.unplanned).toBe(103); expect(g.lastSemester).toBe(5);
  });
  it('covered, with the last planned semester, when the plan reaches the requirement', () => {
    const g = P.buildModel(ctxFor({ earned: 133, sems: { 5: ['CSE220'], 6: [] }, current: 4 })).graduation;
    expect(g).toMatchObject({ state: 'covered', lastSemester: 5, projected: 136 });
  });
  it('gives no calendar date: the data has none', () => {
    expect(JSON.stringify(P.buildModel(ctxFor({ earned: 133, sems: { 5: ['CSE220'] }, current: 4 })).graduation)).not.toMatch(/20\d\d|spring|fall|summer/i);
  });
});

describe('the module never changes what it is given', () => {
  it('buildModel, checkPlacement and placeCourse leave their input untouched', () => {
    const c = ctxFor({ completed: ['CSE110'], sems: { 4: ['CSE111'], 5: ['CSE220'], 6: [] }, current: 4 });
    const snap = JSON.stringify({ s: c.semesters, d: c.completedCourses, e: c.earned });
    P.buildModel(c); P.checkPlacement(c, 'CSE221', 6); P.placeCourse(c, 'CSE220', 's6'); P.placeCourse(c, 'CSE220', 's5');
    expect(JSON.stringify({ s: c.semesters, d: c.completedCourses, e: c.earned })).toBe(snap);
  });
});
