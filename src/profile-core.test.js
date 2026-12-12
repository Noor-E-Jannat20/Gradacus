import { describe, it, expect } from 'vitest';
import '../profile-core.js';

const C = globalThis.GradacusProfileCore;

describe('validateEssentials', () => {
  it('accepts a complete set and tidies the name', () => {
    const r = C.validateEssentials({ name: '  Rafi   Ahmed ', program: '136', semester: '5' });
    expect(r.ok).toBe(true);
    expect(r.values).toEqual({ name: 'Rafi Ahmed', program: '136', semester: 5 });
  });
  it('accepts a degree given as CSE / CS', () => {
    expect(C.validateEssentials({ name: 'A', program: 'cs', semester: 1 }).values.program).toBe('124');
  });
  it('reports each missing essential', () => {
    const r = C.validateEssentials({ name: '   ', program: '', semester: '' });
    expect(r.ok).toBe(false);
    expect(Object.keys(r.errors).sort()).toEqual(['name', 'program', 'semester']);
  });
  it.each(['0', '21', '-1', '3.5', 'abc', '1e1', ' '])('rejects semester %s', s => {
    expect(C.validateEssentials({ name: 'A', program: '136', semester: s }).errors.semester).toBeTruthy();
  });
  it('limits the name length and strips control characters', () => {
    const r = C.validateEssentials({ name: 'x'.repeat(100) + '\u0007', program: '136', semester: 2 });
    expect(Array.from(r.values.name).length).toBe(40);
    expect(r.values.name).not.toMatch(/[\u0000-\u001f]/);
  });
});

describe('validateOptional', () => {
  it('lets everything stay empty', () => {
    const r = C.validateOptional({}, 2026);
    expect(r.ok).toBe(true);
    expect(r.values).toEqual({ gradYear: null, interests: '', goals: '' });
  });
  it('accepts a year in range and rejects others', () => {
    expect(C.validateOptional({ gradYear: '2029' }, 2026).values.gradYear).toBe(2029);
    expect(C.validateOptional({ gradYear: '2025' }, 2026).errors.gradYear).toBeTruthy();
    expect(C.validateOptional({ gradYear: '2037' }, 2026).errors.gradYear).toBeTruthy();
    expect(C.validateOptional({ gradYear: 'soon' }, 2026).errors.gradYear).toBeTruthy();
  });
  it('trims and caps interests and goals, keeping line breaks in goals', () => {
    const r = C.validateOptional({ interests: '  AI,   robotics ', goals: 'Line one\r\n\r\n\r\n\r\nLine two' + 'z'.repeat(400) }, 2026);
    expect(r.values.interests).toBe('AI, robotics');
    expect(r.values.goals.startsWith('Line one\n\nLine two')).toBe(true);
    expect(Array.from(r.values.goals).length).toBe(280);
  });
});

describe('sanitizeProfile', () => {
  it('returns null when there is no usable profile', () => {
    [undefined, null, 'x', 5, [], true].forEach(v => expect(C.sanitizeProfile(v)).toBeNull());
  });
  it('treats a named profile with no status as complete and an unnamed one as dismissed', () => {
    expect(C.sanitizeProfile({ preferredName: 'Rafi' }).onboarding.status).toBe('done');
    expect(C.sanitizeProfile({}).onboarding.status).toBe('dismissed');
  });
  it('ignores unknown statuses and nonsense values', () => {
    const p = C.sanitizeProfile({ preferredName: 'A', gradYear: 'x', onboarding: { status: 'weird' } });
    expect(p.onboarding.status).toBe('done');
    expect(p.gradYear).toBeNull();
  });
  it('keeps a valid saved profile intact', () => {
    const p = C.sanitizeProfile({ preferredName: 'Rafi', interests: 'AI', gradYear: 2029, goals: 'Pass', onboarding: { status: 'skipped', updatedAt: 'now' } });
    expect(p).toEqual({ preferredName: 'Rafi', interests: 'AI', gradYear: 2029, goals: 'Pass', onboarding: { status: 'skipped', updatedAt: 'now' } });
  });
});

describe('entryAction (who sees onboarding)', () => {
  it('welcomes brand-new users with no profile', () => {
    expect(C.entryAction({ profile: undefined, isNew: true })).toBe('welcome');
  });
  it('never forces existing users: only a dismissible invitation', () => {
    expect(C.entryAction({ profile: undefined, isNew: false })).toBe('nudge');
  });
  it('resumes a welcome that was never completed', () => {
    expect(C.entryAction({ profile: C.newProfile('pending'), isNew: false })).toBe('welcome');
  });
  it.each(['done', 'skipped', 'dismissed'])('does not repeat onboarding once %s', st => {
    expect(C.entryAction({ profile: C.newProfile(st), isNew: true })).toBe('none');
    expect(C.entryAction({ profile: C.newProfile(st), isNew: false })).toBe('none');
  });
});

describe('hasRealRecords', () => {
  it('ignores default course lists with blank grades', () => {
    expect(C.hasRealRecords({ courses: [{ code: 'CSE110', grade: '' }], planner: { semesters: [{ codes: [] }] } })).toBe(false);
  });
  it('sees grades, prior records, deadlines and planned courses', () => {
    expect(C.hasRealRecords({ courses: [{ grade: 'A' }] })).toBe(true);
    expect(C.hasRealRecords({ courses: [], priorCgpa: '3.2' })).toBe(true);
    expect(C.hasRealRecords({ courses: [], deadlines: { items: [{}] } })).toBe(true);
    expect(C.hasRealRecords({ courses: [], planner: { semesters: [{ codes: ['CSE110'] }] } })).toBe(true);
  });
});

describe('display helpers', () => {
  it('forms a natural possessive heading', () => {
    expect(C.possessiveTitle('Rafi')).toBe('Rafi\u2019s academic compass.');
    expect(C.possessiveTitle('Chris')).toBe('Chris\u2019 academic compass.');
    expect(C.possessiveTitle('')).toBe('Your academic compass.');
  });
  it('takes the first letter, including non-Latin names', () => {
    expect(C.initial(' rafi')).toBe('R');
    expect(C.initial('\u0986\u09B0\u09BF\u09AB')).toBe('\u0986');
    expect(C.initial('')).toBe('');
  });
  it('splits interests, removing duplicates', () => {
    expect(C.interestList('AI, robotics; ai ,  web')).toEqual(['AI', 'robotics', 'web']);
  });
  it('builds the context line only from what is known', () => {
    expect(C.contextParts({ program: '136', showProgram: true, semester: 5, gradYear: 2029 })).toEqual(['CSE', 'Semester 5', 'Graduating 2029']);
    expect(C.contextParts({ program: '124', showProgram: true })).toEqual(['CS']);
    expect(C.contextParts({ semester: null, gradYear: null })).toEqual([]);
  });
});
