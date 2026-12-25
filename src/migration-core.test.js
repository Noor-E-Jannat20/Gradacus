// Cycle 14: guest-to-account import (pure logic). Course history only; identical codes only; nothing changes unless selected.
import { describe, it, expect } from 'vitest';
import '../migration-core.js';
const M = globalThis.GradacusMigration;

const row = (id, code, grade, credits = 3, extra = {}) => Object.assign({ id, code, credits, grade, included: true, replaced: false, repeatOf: null }, extra);
const acct = () => ({ courses: [row('a1', 'CSE110', 'A'), row('a2', 'MAT110', 'B'), row('a3', 'ENG101', 'B+')], priorCgpa: '3.1', priorCredits: '30', planner: { semesters: [{ codes: ['CSE110'] }] } });
const dev = () => ({ courses: [row('d1', 'cse 110', 'A'), row('d2', 'MAT110', 'A-'), row('d3', 'PHY111', 'B'), row('d4', 'CSE220', 'C+')], priorCgpa: '2.9', priorCredits: '12', deadlines: { items: [{ id: 'x' }] }, profile: { preferredName: 'A' }, prefs: { density: 'compact' } });
const ids = () => { let n = 0; return () => 'new-' + (++n); };

describe('normCode', () => {
  it('ignores case, outer and inner spaces only', () => {
    expect(M.normCode(' cse 110 ')).toBe('CSE110'); expect(M.normCode('CSE110')).toBe('CSE110'); expect(M.normCode(null)).toBe('');
  });
  it('never treats different codes as the same course (no equivalence guessing)', () => {
    expect(M.normCode('CSE110')).not.toBe(M.normCode('CSE111')); expect(M.normCode('CSE-110')).not.toBe(M.normCode('CSE110'));
  });
});

describe('analyse', () => {
  const a = M.analyse(acct(), dev()), by = c => a.courses.find(x => x.code === c);
  it('classifies new / same / different by exact code', () => {
    expect(by('PHY111').status).toBe('new'); expect(by('CSE220').status).toBe('new');
    expect(by('CSE110').status).toBe('same');           // "cse 110" with the same grade and credits
    expect(by('MAT110').status).toBe('different');      // B vs A-
    expect(a.counts).toEqual({ new: 2, same: 1, different: 1 });
  });
  it('account-only courses are not listed (the device copy cannot remove anything)', () => { expect(a.courses.find(c => c.code === 'ENG101')).toBeUndefined(); });
  it('summaries are counts and entered values, never a calculated CGPA', () => {
    expect(a.account).toEqual({ courseRecords: 3, courseCodes: 3, plannedSemesters: 1, deadlines: 0, priorCgpa: '3.1', priorCredits: '30' });
    expect(a.device.courseRecords).toBe(4); expect(a.device.deadlines).toBe(1);
  });
  it('reports what this import does not move', () => { expect(a.notMerged).toEqual(['deadlines', 'prior', 'profile', 'preferences']); });
  it('a retake pair is compared as a whole (count and flags matter, ids do not)', () => {
    const A = { courses: [row('1', 'X1', 'D'), row('2', 'X1', 'B', 3, { repeatOf: '1' })] };
    const same = { courses: [row('p', 'X1', 'D'), row('q', 'X1', 'B', 3, { repeatOf: 'p' })] };
    const fewer = { courses: [row('p', 'X1', 'B')] };
    expect(M.analyse(A, same).courses[0].status).toBe('same'); expect(M.analyse(A, fewer).courses[0].status).toBe('different');
  });
  it('credits and flags make rows different', () => {
    expect(M.analyse({ courses: [row('1', 'Y', 'A', 3)] }, { courses: [row('2', 'Y', 'A', 4)] }).courses[0].status).toBe('different');
    expect(M.analyse({ courses: [row('1', 'Y', 'A')] }, { courses: [row('2', 'Y', 'A', 3, { included: false })] }).courses[0].status).toBe('different');
  });
  it('is safe on empty or malformed input', () => {
    expect(M.analyse(null, null).courses).toEqual([]); expect(M.analyse({}, { courses: 'x' }).counts).toEqual({ new: 0, same: 0, different: 0 });
    expect(M.analyse({}, { courses: [null, 4, { code: '' }, row('1', 'Z', 'A')] }).courses.map(c => c.code)).toEqual(['Z']);
  });
});

describe('buildImport: nothing changes unless selected', () => {
  it('with no selection the account is returned unchanged and the inputs are not touched', () => {
    const A = acct(), D = dev(), a0 = JSON.stringify(A), d0 = JSON.stringify(D);
    const r = M.buildImport(A, D, {}, ids());
    expect(r.state).toEqual(A); expect(r.changes).toEqual([]); expect(JSON.stringify(A)).toBe(a0); expect(JSON.stringify(D)).toBe(d0);
  });
  it('imports selected new courses, leaves the account\'s other records exactly as they were', () => {
    const r = M.buildImport(acct(), dev(), { PHY111: 'import' }, ids());
    expect(r.state.courses.map(c => c.code)).toEqual(['CSE110', 'MAT110', 'ENG101', 'PHY111']);
    expect(r.state.courses.slice(0, 3)).toEqual(acct().courses);
    expect(r.changes).toEqual([{ code: 'PHY111', kind: 'add', added: [{ credits: 3, grade: 'B' }], removed: [] }]);
  });
  it('"import" is refused for a code the account already has; "replace" is refused for a new or same code', () => {
    const r = M.buildImport(acct(), dev(), { MAT110: 'import', CSE110: 'replace', PHY111: 'replace', BOGUS: 'import' }, ids());
    expect(r.state.courses).toEqual(acct().courses); expect(r.changes).toEqual([]);
  });
  it('a different course is replaced only on an explicit "replace", and the change records what was removed', () => {
    const r = M.buildImport(acct(), dev(), { MAT110: 'replace' }, ids());
    expect(r.state.courses.filter(c => c.code === 'MAT110').map(c => c.grade)).toEqual(['A-']);
    expect(r.changes[0]).toEqual({ code: 'MAT110', kind: 'replace', added: [{ credits: 3, grade: 'A-' }], removed: [{ credits: 3, grade: 'B' }] });
    expect(r.state.courses.find(c => c.code === 'ENG101')).toEqual(acct().courses[2]);
  });
  it('unknown choice values do nothing', () => { expect(M.buildImport(acct(), dev(), { PHY111: 'overwrite', CSE220: true }, ids()).changes).toEqual([]); });
  it('academic inputs outside the course list are never touched (prior values, planner, deadlines, profile)', () => {
    const r = M.buildImport(acct(), dev(), { PHY111: 'import', MAT110: 'replace' }, ids());
    expect(r.state.priorCgpa).toBe('3.1'); expect(r.state.priorCredits).toBe('30'); expect(r.state.planner).toEqual(acct().planner);
    expect(r.state.deadlines).toBeUndefined(); expect(r.state.profile).toBeUndefined();
  });
  it('defaultSelection adds what is new and never selects a replacement', () => {
    expect(M.defaultSelection(M.analyse(acct(), dev()))).toEqual({ PHY111: 'import', CSE220: 'import' });
  });
});

describe('ids and retakes', () => {
  it('an incoming id that already exists in the account gets a new id, and its retake link follows', () => {
    const A = { courses: [row('r1', 'AAA1', 'A')] };
    const D = { courses: [row('r1', 'BBB2', 'D'), row('r2', 'BBB2', 'B', 3, { repeatOf: 'r1' })] };
    const out = M.buildImport(A, D, { BBB2: 'import' }, ids()).state.courses;
    const idset = out.map(c => c.id); expect(new Set(idset).size).toBe(idset.length);
    const original = out.find(c => c.code === 'BBB2' && c.grade === 'D'), retake = out.find(c => c.grade === 'B');
    expect(retake.repeatOf).toBe(original.id); expect(original.id).not.toBe('r1');
    expect(out.find(c => c.code === 'AAA1').id).toBe('r1');
  });
  it('a retake pointing at a row outside its own code becomes a plain record rather than a dangling link', () => {
    const D = { courses: [row('d9', 'CCC3', 'B', 3, { repeatOf: 'zzz' })] };
    expect(M.buildImport({ courses: [] }, D, { CCC3: 'import' }, ids()).state.courses[0].repeatOf).toBeNull();
  });
  it('replacing is blocked when another account course is a retake of a row that would be removed', () => {
    const A = { courses: [row('o1', 'OLD1', 'F'), row('n1', 'NEW1', 'B', 3, { repeatOf: 'o1' })] };
    const D = { courses: [row('d1', 'OLD1', 'A')] };
    const an = M.analyse(A, D).courses[0];
    expect(an.status).toBe('different'); expect(an.canReplace).toBe(false); expect(an.replaceBlocker).toBe('linked-to-another-course');
    expect(M.buildImport(A, D, { OLD1: 'replace' }, ids()).changes).toEqual([]);
  });
});

describe('custom courses', () => {
  it('a device custom course is carried only for an imported code, and never over an account definition', () => {
    const D = { courses: [row('d1', 'MYC1', 'A')], customCourses: { MYC1: { isCustom: true, code: 'MYC1', name: 'Device' }, OTHER: { name: 'x' } } };
    expect(M.buildImport({ courses: [] }, D, { MYC1: 'import' }, ids()).state.customCourses).toEqual({ MYC1: D.customCourses.MYC1 });
    const A = { courses: [], customCourses: { MYC1: { name: 'Account' } } };
    expect(M.buildImport(A, D, { MYC1: 'import' }, ids()).state.customCourses.MYC1.name).toBe('Account');
  });
});

describe('idempotence and interruption', () => {
  it('applying an import a second time changes nothing', () => {
    const sel = { PHY111: 'import', CSE220: 'import', MAT110: 'replace' };
    const once = M.buildImport(acct(), dev(), sel, ids());
    const twice = M.buildImport(once.state, dev(), sel, ids());
    expect(twice.changes).toEqual([]); expect(twice.state).toEqual(once.state);
  });
  it('after an import every device course reads "same" (so a repeated or restored import is a no-op)', () => {
    const once = M.buildImport(acct(), dev(), { PHY111: 'import', CSE220: 'import', MAT110: 'replace' }, ids());
    expect(M.analyse(once.state, dev()).counts).toEqual({ new: 0, same: 4, different: 0 });
  });
  it('a half-finished import (only some codes applied) can be completed later without duplicating', () => {
    const part = M.buildImport(acct(), dev(), { PHY111: 'import' }, ids());
    const rest = M.buildImport(part.state, dev(), M.defaultSelection(M.analyse(part.state, dev())), ids());
    expect(rest.state.courses.filter(c => c.code === 'PHY111').length).toBe(1);
    expect(rest.state.courses.filter(c => c.code === 'CSE220').length).toBe(1);
  });
});

describe('recoveryRecord', () => {
  it('holds the account records exactly as they were', () => {
    const r = M.recoveryRecord(acct(), '2026-12-24T00:00:00.000Z'); expect(r.v).toBe(1); expect(JSON.parse(r.json)).toEqual(acct());
  });
});
