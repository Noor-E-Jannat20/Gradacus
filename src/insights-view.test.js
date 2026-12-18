import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import '../integrity-core.js';
import '../insights-core.js';
import '../insights-view.js';

const I = globalThis.GradacusInsights, V = globalThis.GradacusInsightsView, Int = globalThis.GradacusIntegrity;
const POINTS = { 'A+': 4, A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2, F: 0 };
const point = l => (l in POINTS ? POINTS[l] : null);
function tally(rows, init) {
  let qp = init ? init.qualityPoints : 0, at = init ? init.attemptedCredits : 0, ea = init ? init.earnedCredits : 0;
  rows.forEach(c => { const s = Int.courseStatus(c); if (!s.counts) return; const p = point(c.grade); if (p === null) return; qp += p * s.credits; at += s.credits; if (p > 0) ea += s.credits; });
  return { qualityPoints: qp, attemptedCredits: at, earnedCredits: ea };
}
function priorInit(p) { return { qualityPoints: p.usable ? p.cgpa * p.credits : 0, attemptedCredits: p.usable ? p.credits : 0, earnedCredits: p.usable ? p.credits : 0 }; }
let n = 0;
const row = (code, grade, o = {}) => Object.assign({ id: 'r' + (++n), code, credits: 3, grade, included: true, replaced: false, repeatOf: null }, o);
const sem = (number, codes) => ({ id: 's' + number, number, courses: codes.map(c => ({ key: c, code: c, credits: 3 })) });
function model(o, ui) {
  const prior = Int.effectivePrior({ priorCgpa: o.priorCgpa || '', priorCredits: o.priorCredits || '' });
  const courses = o.courses || [];
  const t = tally(courses, priorInit(prior));
  const h = I.buildHistory({ courses, semesters: o.semesters || [], prior, priorInit, status: Int.courseStatus, point, tally, scaleOrder: Object.keys(POINTS),
    overall: { cgpa: t.attemptedCredits ? t.qualityPoints / t.attemptedCredits : null, earnedCredits: t.earnedCredits } });
  const periods = I.periodsAvailable(h), d = I.defaultPair(h);
  const u = ui || (d ? { a: d.a, b: d.b } : { a: null, b: null });
  return { history: h, observations: I.buildObservations(h), periods, ui: u, compare: u.a ? I.compare(h, u.a, u.b) : null };
}
const full = () => model({
  priorCgpa: '3.00', priorCredits: '30',
  courses: [row('A1', 'A'), row('A2', 'B'), row('B1', 'B+'), row('B2', 'C'), row('C1', 'A-'), row('C2', ''), row('Z9', 'B')],
  semesters: [sem(1, ['A1', 'A2']), sem(2, ['B1', 'B2']), sem(3, ['C1', 'C2']), sem(4, ['P1'])]
});

describe('empty and thin states', () => {
  it('no records: one friendly message, nothing else', () => {
    const html = V.render(model({}));
    expect(html).toContain('Nothing to look back on yet');
    expect(html).not.toContain('<table');
    expect(html).not.toContain('<svg');
  });
  it('grades but no roadmap semester: explains why there is no history and keeps the CGPA', () => {
    const html = V.render(model({ courses: [row('A1', 'A'), row('A2', 'B')], semesters: [] }));
    expect(html).toContain('not yet tied to a semester');
    expect(html).toContain('Course History does not store when a course was taken');
    expect(html).toContain('<b>3.50</b>');
  });
  it('one semester: table yes, chart replaced by an explanation of what it needs', () => {
    const html = V.render(model({ courses: [row('A1', 'A'), row('A2', 'B')], semesters: [sem(1, ['A1', 'A2'])] }));
    expect(html).toContain('<table');
    expect(html).not.toContain('<svg class="ins-svg"');
    expect(html).toContain('appears once there are two points to connect');
    expect(html).toContain('Comparing needs two periods');
  });
});

describe('the table matches the model', () => {
  const m = full(), html = V.historyTable(m.history);
  it('shows the previous record, each recorded semester, the unplaced row and the overall row', () => {
    expect(html).toContain('Previous record');
    ['Semester 1', 'Semester 2', 'Semester 3'].forEach(l => expect(html).toContain(l));
    expect(html).toContain('Not in a roadmap semester');
    expect(html).toContain('All records today');
  });
  it('does not list a semester with no grades as history', () => {
    expect(html).not.toContain('Semester 4');
  });
  it('flags the semester with missing grades in words', () => {
    expect(html).toContain('Some grades missing');
  });
  it('prints exactly the figures the model holds', () => {
    m.history.history.forEach(s => {
      expect(html).toContain(I.fmt2(s.cumulative.cgpa));
      expect(html).toContain(I.fmt2(s.gpa));
    });
    expect(html).toContain(I.fmt2(m.history.totals.cgpa));
  });
  it('has row and column headers and a caption for screen readers', () => {
    expect(html).toContain('<caption class="sr-only">');
    expect((html.match(/scope="row"/g) || []).length).toBeGreaterThanOrEqual(5);
    expect((html.match(/scope="col"/g) || []).length).toBe(6);
  });
  it('labels every data cell so it can be stacked on a narrow screen', () => {
    const tds = html.match(/<td[^>]*>/g) || [];
    expect(tds.length).toBeGreaterThan(10);
    tds.forEach(t => expect(t).toContain('data-label='));
  });
});

describe('the CGPA chart', () => {
  const m = full(), svg = V.progressionChart(m.history);
  it('is an image with a title and a full text description of every value', () => {
    expect(svg).toContain('role="img"');
    expect(svg).toContain('<title id="insChartT">');
    const desc = /<desc id="insChartD">([^<]*)<\/desc>/.exec(svg)[1];
    m.history.progression.forEach(p => { expect(desc).toContain(I.fmt2(p.cgpa)); expect(desc).toContain(p.label); });
    expect(desc).toContain('some grades missing');
  });
  it('labels both axes and every tick, and says when the scale does not start at zero', () => {
    expect(svg).toContain('CGPA (4.0 scale)');
    expect(svg).toContain('Semester (Prev = previous record you entered)');
    expect(svg).toMatch(/>3\.0<\/text>/);
    expect(svg).toContain('not from zero');
  });
  it('separates the two series by line style and marker shape, not by colour alone, and explains each in words', () => {
    expect(svg).toContain('ins-line-cgpa'); expect(svg).toContain('ins-line-gpa');
    expect(svg).toContain('<circle'); expect(svg).toContain('<rect class="ins-mk ins-mk-gpa');
    expect(svg).toContain('Solid line, circle'); expect(svg).toContain('Dashed line, square');
  });
  it('marks a semester with missing grades with an open marker, an asterisk and a legend entry', () => {
    expect(svg).toContain('ins-hollow'); expect(svg).toMatch(/S3\*/); expect(svg).toContain('Open marker, * after the label');
  });
  it('draws no semester-GPA line from a single point', () => {
    const one = model({ priorCgpa: '3', priorCredits: '30', courses: [row('A1', 'A'), row('A2', 'B')], semesters: [sem(1, ['A1', 'A2'])] });
    expect(V.progressionChart(one.history)).not.toContain('<polyline class="ins-line ins-line-gpa"');
  });
  it('keeps every plotted value inside the vertical range', () => {
    [[3.2, 3.9], [0.4, 1.1], [2.0, 2.0], [3.9, 4.0], [0, 0.2]].forEach(([a, b]) => {
      const s = V.yScale([a, b]);
      expect(s.lo).toBeLessThanOrEqual(a); expect(s.hi).toBeGreaterThanOrEqual(b);
      expect(s.lo).toBeGreaterThanOrEqual(0); expect(s.hi).toBeLessThanOrEqual(4); expect(s.hi - s.lo).toBeGreaterThanOrEqual(1);
    });
  });
  it('plots higher values higher up the chart (y grows downwards in SVG)', () => {
    const cys = [...svg.matchAll(/<circle class="ins-mk ins-mk-cgpa[^"]*" cx="[\d.]+" cy="([\d.]+)"/g)].map(x => +x[1]);
    const vals = m.history.progression.map(p => p.cgpa);
    for (let i = 1; i < vals.length; i++) expect(Math.sign(cys[i - 1] - cys[i])).toBe(Math.sign(vals[i] - vals[i - 1]));
  });
});

describe('credits, distribution and comparison blocks', () => {
  const m = full();
  it('credit bars say what each bar is in words, show the number, and keep planned semesters apart from records', () => {
    const html = V.creditBars(m.history);
    expect(html).toContain('Earned'); expect(html).toContain('Roadmap');
    expect(html).toContain('Solid bar'); expect(html).toContain('Hatched bar with outline');
    expect(html).toContain('Planned, not a record');
    expect(html).toContain('Semester 4');
  });
  it('the distribution table counts each grade per semester and its totals add up', () => {
    const html = V.distribution(m.history);
    expect(html).toContain('Number of graded courses with each grade, by semester');
    const totals = [...html.matchAll(/class="ins-strong" data-label="Total">(\d+)</g)].map(x => +x[1]);
    expect(totals.reduce((a, b) => a + b, 0)).toBe(m.history.totals.counted);
  });
  it('the comparison offers only the student\'s own periods and describes direction in words as well as arrows', () => {
    const html = V.compareBlock(m.history, m.compare, m.ui, m.periods);
    expect(html).toContain('for="insCmpA"'); expect(html).toContain('for="insCmpB"');
    expect(html).toContain('Previous record you entered');
    expect(html).toMatch(/(higher|lower) by|the same/);
    expect(html).toContain('aria-hidden="true">\u25b2</span>'.replace('\u25b2', html.includes('\u25b2') ? '\u25b2' : '\u25bc'));
    expect(html.toLowerCase()).not.toMatch(/other students|classmates|peers|rank|percentile/);
  });
  it('an invalid pairing shows its reason and keeps the selectors', () => {
    const c = I.compare(m.history, 's:1', 's:1');
    const html = V.compareBlock(m.history, c, { a: 's:1', b: 's:1' }, m.periods);
    expect(html).toContain('Choose two different periods.'); expect(html).toContain('id="insCmpA"');
  });
});

describe('observations in the page', () => {
  const m = full();
  it('each one shows its period, its basis and its caveat', () => {
    const html = V.observations(m.observations);
    expect((html.match(/Period: /g) || []).length).toBe(m.observations.length);
    expect(html).toContain('From: ');
    expect(html).toContain('ins-obs-caveat');
  });
});

describe('the page and the CGPA tab print the same digits', () => {
  it('the view uses toFixed(2) like the CGPA display', () => {
    const src = require('node:fs').readFileSync('insights-view.js', 'utf8');
    expect(src).toContain('const f2 = n => n.toFixed(2);');
  });
});

describe('safety', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const m = model({ courses: [row(evil, 'A'), row('B"1', 'B'), row('C&1', 'C'), row('D1', 'A')], semesters: [sem(1, [evil, 'B"1']), sem(2, ['C&1', 'D1'])], priorCgpa: '3', priorCredits: '30' });
  it('course codes are escaped everywhere they can appear', () => {
    const html = V.render(m);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('B&quot;1'); expect(html).toContain('C&amp;1');
  });
  it('escape handles null and numbers', () => { expect(V.esc(null)).toBe(''); expect(V.esc(3)).toBe('3'); });
  it('the method text states what the figures are built from and does not predict', () => {
    expect(V.METHOD).toContain('Same rules as your CGPA'); expect(V.METHOD).toContain('rebuilt from today');
    expect(V.METHOD.toLowerCase()).not.toMatch(/predict(?!s)|forecast|will reach/);
  });
  it('recorded changes say plainly that edits are not logged', () => {
    expect(V.changes(m.history)).toContain('keeps no edit history');
  });
});
