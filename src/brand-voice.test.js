import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../brand-voice.js';

const V = globalThis.GradacusVoice;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(resolve(root, f), 'utf8');
const html = read('index.html');
const decode = s => s.replace(/&rsquo;/g, '’').replace(/&amp;/g, '&');

describe('brand statements', () => {
  it('match the brief exactly', () => {
    expect(V.PHILOSOPHY.primary).toBe('Measure your progress. Chart your course.');
    expect(V.PHILOSOPHY.secondary).toBe('Your journey. Your pace. Your Gradacus.');
  });
  it('are used sparingly: the primary once (landing), the secondary once (first welcome), nowhere else in the markup or scripts', () => {
    const count = (text, needle) => text.split(needle).length - 1;
    const files = ['index.html', 'app.js', 'onboarding.js', 'dashboard.js', 'dashboard-core.js', 'profile-core.js'];
    files.forEach(f => {
      expect(count(read(f), V.PHILOSOPHY.primary), f).toBe(f === 'index.html' ? 1 : 0);
      expect(count(read(f), V.PHILOSOPHY.secondary), f).toBe(0);   // onboarding.js reads it from the module
    });
    expect(read('onboarding.js')).toContain('Voice.PHILOSOPHY.secondary');
  });
});

describe('section introductions', () => {
  it('match the brief', () => {
    expect(V.SECTIONS.dashboard).toEqual({ heading: 'A moment to take stock.', description: 'See where you stand and what deserves your attention.' });
    expect(V.SECTIONS.cgpa).toEqual({ heading: 'Know your bearings.', description: 'Understand your academic standing with clarity.' });
    expect(V.SECTIONS.roadmap).toEqual({ heading: 'The road ahead.', description: 'Plan your semesters with a clearer sense of direction.' });
    expect(V.SECTIONS.deadlines).toEqual({ heading: 'Make room for what matters.', description: 'Keep important dates within sight.' });
    expect(V.SECTIONS.reference).toEqual({ heading: 'Find your academic bearings.', description: 'Official resources to help inform your academic decisions.' });
  });
  it.each(['cgpa', 'roadmap', 'deadlines', 'reference'])('index.html page header for %s uses exactly this heading and description', k => {
    const { heading, description } = V.SECTIONS[k];
    expect(decode(html)).toContain('<h2>' + heading + '</h2><p>' + description + '</p>');
  });
  it('the dashboard heading and description are in the hero markup (dashboard.js also sets them from the same module)', () => {
    expect(decode(html)).toContain('<span>' + V.SECTIONS.dashboard.heading + '</span>');
    expect(decode(html)).toContain('id="dbDesc">' + V.SECTIONS.dashboard.description + '</p>');
  });
  it('navigation names are unchanged', () => {
    ['Dashboard', 'CGPA Calculator', 'Degree Roadmap', 'Deadline Tracker', 'Reference Desk'].forEach(n => expect(html).toContain('<span>' + n + '</span>'));
  });
});

describe('empty states', () => {
  it('match the brief where the feature exists', () => {
    expect(V.EMPTY.deadlines.title).toBe('Your schedule is clear.');
    expect(V.EMPTY.deadlines.text).toBe('Enjoy the breathing room. You can add your next academic deadline whenever you’re ready.');
    expect(V.EMPTY.courses.title).toBe('Let’s build your course history.');
  });
  it('never mentions a gradesheet or any import that the app does not have', () => {
    const all = JSON.stringify([V.EMPTY, V.AUTH, V.SAVE, V.SECTIONS]);
    expect(all).not.toMatch(/gradesheet|grade sheet|upload|\bimport(s|ed|ing)?\b/i);
    expect(read('app.js') + read('index.html') + read('onboarding.js')).not.toMatch(/import a gradesheet|import your gradesheet/i);
  });
  it('joinEmpty joins title and text, and is empty-safe', () => {
    expect(V.joinEmpty(V.EMPTY.deadlines)).toBe('Your schedule is clear. Enjoy the breathing room. You can add your next academic deadline whenever you’re ready.');
    expect(V.joinEmpty(undefined)).toBe('');
  });
});

describe('notification and completion wording', () => {
  it('upcoming deadline: course and type are used when known', () => {
    expect(V.approachingTitle('CSE422', 'Assignment')).toBe('Your CSE422 assignment is approaching.');
    expect(V.approachingTitle('CSE110', 'Lab report')).toBe('Your CSE110 lab report is approaching.');
  });
  it('upcoming deadline: nothing is invented when course or type is missing', () => {
    expect(V.approachingTitle('', 'Exam')).toBe('Your exam is approaching.');
    expect(V.approachingTitle(null, 'Other')).toBe('Your deadline is approaching.');
    expect(V.approachingTitle(undefined, undefined)).toBe('Your deadline is approaching.');
  });
  it('overdue wording is calm and matches the brief', () => {
    expect(V.OVERDUE.title).toBe('This deadline has passed.');
    expect(V.OVERDUE.text).toBe('You can still update its status or review your schedule.');
    expect(JSON.stringify(V.OVERDUE)).not.toMatch(/late|fail|miss|behind|!|should|must/i);
  });
  it('completed task names the real task', () => {
    expect(V.completedToast('Assignment 2')).toBe('Your Assignment 2 has been marked complete. One less thing to worry about.');
    expect(V.completedToast('  ')).toBe('Your deadline has been marked complete. One less thing to worry about.');
    expect(V.reopenedToast('Quiz 1')).toBe('Your Quiz 1 is open again.');
  });
  it('no notification text shames or pressures', () => {
    const texts = [V.approachingTitle('CSE1', 'Quiz'), V.OVERDUE.title, V.OVERDUE.text, V.completedToast('x'), V.EMPTY.notifications];
    texts.forEach(t => expect(t).not.toMatch(/!|you haven|you have not|forgot|neglect|falling behind|don't miss|hurry|last chance/i));
  });
});

describe('cgpaImprovement ("Your hard work is showing.")', () => {
  const ok = { priorCgpa: '3.20', priorCredits: '60', cgpa: 3.31, countedCredits: 12 };
  it('shows only when the recorded numbers confirm an increase', () => {
    const r = V.cgpaImprovement(ok);
    expect(r.title).toBe('Your hard work is showing.');
    expect(r.text).toBe('Up 0.11 from the previous CGPA you entered (3.20).');
    expect(r.delta).toBe(0.11);
  });
  it('never for equal, lower or sub-cent differences', () => {
    expect(V.cgpaImprovement({ ...ok, cgpa: 3.20 })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, cgpa: 3.10 })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, cgpa: 3.2049 })).toBeNull();       // rounds to 3.20 = not higher as displayed
    expect(V.cgpaImprovement({ ...ok, cgpa: 3.2051 })).not.toBeNull();   // rounds to 3.21
  });
  it('never without a usable previous CGPA and credits (the student must have recorded a baseline)', () => {
    expect(V.cgpaImprovement({ ...ok, priorCgpa: '' })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, priorCredits: '' })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, priorCredits: '0' })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, priorCgpa: 'abc' })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, priorCgpa: null })).toBeNull();
  });
  it('never when no graded course in the table is counted (the increase would not come from recorded results)', () => {
    expect(V.cgpaImprovement({ ...ok, countedCredits: 0 })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, countedCredits: undefined })).toBeNull();
  });
  it('never with a missing or invalid current CGPA, and tolerates garbage', () => {
    expect(V.cgpaImprovement({ ...ok, cgpa: null })).toBeNull();
    expect(V.cgpaImprovement({ ...ok, cgpa: NaN })).toBeNull();
    expect(() => V.cgpaImprovement(undefined)).not.toThrow();
    expect(V.cgpaImprovement(undefined)).toBeNull();
  });
});

describe('sign-in messages', () => {
  it('every known code has a message that says what to do or what happened, with no blame and no exclamation marks', () => {
    Object.keys(V.AUTH_ERRORS).forEach(code => {
      const m = V.authError(code);
      expect(m.length, code).toBeGreaterThan(20);
      expect(m, code).not.toMatch(/!|invalid password|you (entered|typed) (a )?wrong|your fault/i);
    });
  });
  it('an unknown code keeps its technical code and is never the vague "Something went wrong"', () => {
    expect(V.authError('auth/brand-new-code')).toBe('We couldn’t complete that request (auth/brand-new-code). Please try again in a moment.');
    expect(V.authError(undefined)).toBe('We couldn’t complete that request. Please try again in a moment.');
    expect(V.authError('auth/brand-new-code')).not.toMatch(/something went wrong/i);
  });
  it('password reset does not promise that an account exists', () => {
    expect(V.AUTH.resetSent).toMatch(/^If an account exists/);
  });
});

describe('saving messages (trust)', () => {
  it('the cloud failure message makes no claim about what the server holds', () => {
    expect(V.SAVE.cloudFailed).toBe('We couldn’t save your latest changes. Check your connection and try again.');
    expect(V.SAVE.cloudFailed).not.toMatch(/unchanged|not been changed|intact|safe/i);
  });
  it('the guest failure message may say the old records are unchanged (browser storage rejects a failed write as a whole)', () => {
    expect(V.SAVE.guestFailed).toMatch(/previously saved records are unchanged/);
  });
  it('the load-failure banner claim matches the code: app.js blocks every save until a load succeeds', () => {
    expect(V.SAVE.loadFailedBanner).toMatch(/existing records have not been changed/);
    const app = read('app.js');
    expect(app).toMatch(/if \(!currentUser \|\| !stateLoaded\) return;/);                 // cloud saves are gated on stateLoaded
    const banner = decode(html).match(/<div class="load-banner"[^>]*>\s*<span>([\s\S]*?)<\/span>/)[1].replace(/<\/?b>/g, '');
    expect(banner).toBe(V.SAVE.loadFailedBanner);                                              // the banner in index.html is this exact text (minus its <b>)
  });
});

describe('technical controls keep plain names', () => {
  it('Sign Out, Log In and the other direct labels are still direct', () => {
    const app = read('app.js'), h = decode(html);
    expect(app).toContain("mi('signout', 'out', 'Sign Out')");
    expect(h).toContain('id="welcomeSignOutBtn" type="button">Sign Out<');
    expect(h).toContain('id="authSubmit">Log In<');
    expect(h).toContain('id="dlAddBtn">+ New Deadline<');
    expect(read('onboarding.js')).toContain('data-pf="save">Save changes<');
    expect(app + h + read('onboarding.js')).not.toMatch(/Leave Your Expedition|Erase This Moment|Preserve Your Journey|Measure Your Destiny/);
  });
});

describe('academic precision', () => {
  it('nothing implies the app decides graduation eligibility', () => {
    const copy = read('app.js') + html + read('onboarding.js') + read('dashboard-core.js');
    expect(copy).not.toMatch(/Path to Graduation|eligible to graduate|eligibility|you will graduate|ready to graduate|🎓/);
  });
  it('estimates are labelled as estimates', () => {
    expect(decode(html)).toContain('Estimated Courses Remaining <small>(estimate, at 3 credits each)</small>');
    expect(read('app.js')).toContain('Estimated from ${earned} credits earned');
  });
});

describe('Cycle 7: completion toast knows when nothing is left', () => {
  const V = globalThis.GradacusVoice || globalThis.GradacusBrandVoice;
  it('keeps the usual line while other deadlines are open, and changes it at zero', () => {
    expect(V.completedToast('Lab 3', 2)).toBe('Your Lab 3 has been marked complete. One less thing to worry about.');
    expect(V.completedToast('Lab 3')).toBe('Your Lab 3 has been marked complete. One less thing to worry about.');
    expect(V.completedToast('Lab 3', 0)).toBe('Your Lab 3 has been marked complete. That was the last open deadline.');
  });
});
