// Cycle 14: guards for the migration wiring and for the dead-code removal (what went, and what must stay).
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8'), app = readFileSync('app.js', 'utf8'), mig = readFileSync('migration.js', 'utf8');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const migCode = stripComments(mig);

describe('migration wiring', () => {
  it('loads the core before the dialog, and both before app.js', () => {
    const i = n => html.indexOf('src="' + n);
    expect(i('migration-core.js')).toBeGreaterThan(-1); expect(i('migration-core.js')).toBeLessThan(i('migration.js')); expect(i('migration.js')).toBeLessThan(i('app.js'));
  });
  it('the dialog never writes to the device copy; it can only read it or remove it on request', () => {
    expect(migCode).not.toMatch(/setItem\(\s*GUEST_KEY/); expect(migCode).not.toMatch(/setItem\(\s*['"]gradacus-guest-state/);
    expect((migCode.match(/removeItem\(GUEST_KEY\)/g) || []).length).toBe(1);
  });
  it('removal of the device copy is reachable only from the confirmed "remove" action', () => {
    const at = migCode.indexOf('removeItem(GUEST_KEY)'), before = migCode.slice(0, at);
    expect(before.lastIndexOf("act === 'remove'")).toBeGreaterThan(before.lastIndexOf("act === 'remove-ask'"));
  });
  it('the import goes through the normal save path and the existing integrity checks', () => {
    expect(migCode).toContain('saveState()'); expect(migCode).toContain('saveQueue.onSaved'); expect(migCode).toContain('inspectState');
    expect(migCode).not.toMatch(/firebase|firestore|\.collection\(|\.doc\(|fetch\(/i);
  });
  it('a recovery copy is stored before the account state is changed', () => {
    expect(migCode.indexOf('recoveryKey(uid), JSON.stringify')).toBeGreaterThan(-1);
    expect(migCode.indexOf('recoveryKey(uid), JSON.stringify')).toBeLessThan(migCode.indexOf('state.courses = plan.state.courses'));
  });
  it('app.js offers the review only for an account that already had records, and reuses the existing toast otherwise', () => {
    expect(app).toContain("gradacusMigration.offer()"); expect(app).toContain('Voice.SAVE.keptSeparate');
  });
  it('contains no new academic calculation', () => {
    expect(stripComments(readFileSync('migration-core.js', 'utf8'))).not.toMatch(/gradePoint|GRADE_POINTS|\bcgpa\s*=[^=]|computeStats|\*\s*credits/i);
  });
});

describe('dead code that was removed stays removed', () => {
  ['comet-dial.js', 'stroke-text.js', 'src/cgpa.js', 'src/firebase.js', 'src/refresh.js', 'src/state.js', 'src/ui.js', 'src/util/escape.js'].forEach(f =>
    it(`${f} is gone`, () => { expect(existsSync(f)).toBe(false); }));
  it('nothing references the removed widgets or the unreachable renderer', () => {
    ['gsap', 'comet-dial', 'stroke-text', 'dbDial', 'dlViz'].forEach(t => expect(html, t).not.toContain(t));
    expect(app).not.toMatch(/renderViz|dlViz|CometDial|window\.StrokeText\(/);
  });
});

describe('things that look unused but are NOT, and must stay', () => {
  it('rubber-segment.js builds the main navigation', () => {
    expect(existsSync('rubber-segment.js')).toBe(true); expect(html).toContain('rubber-segment.js'); expect(app).toContain('window.RubberSegment(host');
  });
  it('the firebase npm package stays: @firebase/rules-unit-testing needs it as a peer dependency', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')); expect(pkg.dependencies.firebase).toBeTruthy(); expect(pkg.devDependencies['@firebase/rules-unit-testing']).toBeTruthy();
  });
  it('src/compute.js (a second CGPA implementation, used by its tests) is documented, not silently deleted', () => {
    expect(existsSync('src/compute.js')).toBe(true);
  });
});

/* ---------------- curriculum verification (Cycle 14) ---------------- */
const cur = JSON.parse(readFileSync('src/data/curriculum.json', 'utf8'));
describe('curriculum data: verification record', () => {
  const V = cur.verification;
  it('names its version and the scope of what was checked, and says the check is partial', () => {
    expect(cur.version).toBe('2026-12-24'); expect(V.checkedOn).toBe('2026-12-24'); expect(V.scope).toMatch(/^PARTIAL/); expect(V.scope).toMatch(/NOT checked/);
  });
  it('every source has a name, an https URL and a retrieval note', () => {
    expect(V.sources.length).toBeGreaterThanOrEqual(4); V.sources.forEach(s => { expect(s.url).toMatch(/^https:\/\//); expect(s.name.length).toBeGreaterThan(5); expect(s.retrieved.length).toBeGreaterThan(5); });
  });
  it('only known statuses, only real courses, and nothing is claimed confirmed that is marked otherwise', () => {
    const ok = ['confirmed', 'unverified-official-page-silent', 'unverified-official-sources-disagree', 'unverified-soft-prerequisite-semantics'];
    Object.entries(V.prerequisiteStatus).forEach(([code, st]) => { expect(cur.courses[code], code).toBeTruthy(); expect(ok, code).toContain(st); });
    expect(Object.values(V.prerequisiteStatus).filter(s => s === 'confirmed').length).toBe(20);        // 26 compared - 3 soft-prerequisite - 2 silent - 1 disagreeing
    expect(Object.keys(V.prerequisiteStatus).length).toBe(26);
  });
  it('a course flagged "confirmed no prerequisites" has an empty list; unknown is never presented as confirmed absence', () => {
    Object.entries(cur.courses).forEach(([code, c]) => { if (c.prereqsConfirmedNone) { expect(c.prereqs, code).toEqual([]); expect(V.prerequisiteStatus[code], code).toBe('confirmed'); } });
    expect(Object.keys(cur.courses).filter(k => cur.courses[k].prereqsConfirmedNone).sort()).toEqual(['CSE110', 'CSE320']);
    ['CSE230', 'CSE400'].forEach(c => expect(cur.courses[c].prereqsConfirmedNone, c).toBeFalsy());
  });
  it('the corrected prerequisites are exactly the ones the department catalogue states', () => {
    const want = { CSE220: ['CSE111', 'CSE230'], CSE260: ['CSE251'], CSE320: [], CSE330: ['MAT216'], CSE331: ['CSE221'], CSE420: ['CSE321', 'CSE331', 'CSE340'], CSE461: ['CSE260', 'CSE341', 'CSE360'], CSE471: ['CSE370'] };
    Object.entries(want).forEach(([c, p]) => expect(cur.courses[c].prereqs.slice().sort(), c).toEqual(p.slice().sort()));
  });
  it('unverified entries were not altered (soft-prerequisite courses and conflicting sources keep their earlier values)', () => {
    expect(cur.courses.CSE250.prereqs).toEqual(['PHY111']); expect(cur.courses.CSE341.prereqs).toEqual(['CSE260']); expect(cur.courses.CSE421.prereqs).toEqual(['CSE320']); expect(cur.courses.CSE423.prereqs).toEqual(['CSE221']);
  });
  it('no prerequisite cycles', () => {
    const state = {}; const visit = c => { if (state[c] === 2) return; if (state[c] === 1) throw new Error('cycle at ' + c); state[c] = 1; (cur.courses[c].prereqs || []).forEach(visit); state[c] = 2; };
    Object.keys(cur.courses).forEach(visit);
  });
  it('the generated browser data file matches the JSON', () => {
    const js = readFileSync('curriculum-data.js', 'utf8'); expect(JSON.parse(js.slice(js.indexOf('{'), js.lastIndexOf('};') + 1))).toEqual(cur);
  });
});
