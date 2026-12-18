// Cycle 11 refactor guard: computeStats now delegates to tallyCourses()/priorInit(). The Cycle 10 text of the function is
// kept in src/fixtures/computeStats.cycle10.js; both are run on thousands of random records and must agree exactly.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../integrity-core.js';

const app = readFileSync('app.js', 'utf8');
const oldSrc = readFileSync('src/fixtures/computeStats.cycle10.js', 'utf8');
const grab = (src, name) => { const i = src.indexOf('function ' + name + '('); let d = 0; for (let k = src.indexOf('{', i); k < src.length; k++) { if (src[k] === '{') d++; if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } };
const SCALE = app.slice(app.indexOf('const GRADE_SCALE = ['), app.indexOf('];', app.indexOf('const GRADE_SCALE = [')) + 2);
const common = SCALE + '\n' + grab(app, 'gradeFromLetter') + '\n';
const newSrc = grab(app, 'tallyCourses') + '\n' + grab(app, 'priorInit') + '\n' + grab(app, 'computeStats');

function make(src) {
  const ctx = { Integrity: globalThis.GradacusIntegrity, state: null };
  vm.createContext(ctx);
  vm.runInContext(common + src + '\nthis.computeStats = computeStats;', ctx);
  return st => { ctx.state = st; return ctx.computeStats(); };
}
const oldF = make(oldSrc), newF = make(newSrc);

describe('computeStats: Cycle 10 versus now', () => {
  it('the new source really contains the delegating version', () => {
    expect(newSrc).toContain('tallyCourses(state.courses, priorInit(prior))');
    expect(oldSrc).not.toContain('tallyCourses');
  });
  it('returns identical results (exactly, not approximately) on 5000 random record sets', () => {
    let seed = 99; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const letters = ['', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'Z', 'P', undefined];
    const credits = [3, 3, 3, 4, 1.5, 0.5, 0, -1, 'x', '', '3', ' 2 ', 45, null, undefined];
    for (let n = 0; n < 5000; n++) {
      const st = {
        priorCgpa: rnd() < 0.5 ? '' : [(rnd() * 4).toFixed(2), '9', 'x', '4', '0'][Math.floor(rnd() * 5)],
        priorCredits: rnd() < 0.5 ? '' : [String(Math.floor(rnd() * 120)), '0', '-4', '999', 'y'][Math.floor(rnd() * 5)],
        courses: Array.from({ length: Math.floor(rnd() * 30) }, () => ({
          id: 'c' + rnd(), code: 'X' + Math.floor(rnd() * 99), credits: credits[Math.floor(rnd() * credits.length)],
          grade: letters[Math.floor(rnd() * letters.length)], included: rnd() > 0.15, replaced: rnd() < 0.1
        }))
      };
      expect(newF(st)).toEqual(oldF(st));
    }
  });
  it('and on the empty record', () => {
    expect(newF({ priorCgpa: '', priorCredits: '', courses: [] })).toEqual({ cgpa: null, earnedCredits: 0, tableActiveCredits: 0 });
  });
});
