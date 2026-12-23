// Guards on how the Insights section is wired into app.js: one calculation, read-only, same CGPA as before.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const app = readFileSync('app.js', 'utf8');
const html = readFileSync('index.html', 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const core = strip(readFileSync('insights-core.js', 'utf8'));
const view = strip(readFileSync('insights-view.js', 'utf8'));
const glue = app.slice(app.indexOf('/* ---------------- Academic Insights (Cycle 11)'), app.indexOf('/* ---------------- Scenario tools (Cycle 12)'));

describe('one CGPA calculation', () => {
  it('computeStats and the Insights history both use tallyCourses', () => {
    expect(app).toMatch(/function computeStats\(\)\{[\s\S]*?tallyCourses\(state\.courses,/);
    expect(glue).toContain('tally: tallyCourses');
  });
  it('the arithmetic (grade points times credits) exists once in app.js and not at all in the new modules', () => {
    expect((app.match(/grade\.point \* credits/g) || []).length).toBe(1);
    expect((app.match(/prior\.cgpa \* prior\.credits/g) || []).length).toBe(1);   // the previous record's starting total, in priorInit only
    expect(core).not.toMatch(/\.point\s*\*|\*\s*[\w.]*(credits|cgpa)|(credits|cgpa)\s*\*/i);
    expect(view).not.toMatch(/\.point\s*\*|qualityPoints|attemptedCredits/);
  });
  it('the grade scale is read from the app, not copied into the modules', () => {
    expect(core).not.toMatch(/'A\+'|"A\+"|3\.7/); expect(view).not.toMatch(/'A\+'|3\.7/);
  });
});

describe('Insights only reads', () => {
  it('the glue never assigns to state', () => {
    expect(glue).not.toMatch(/\bstate\s*(\.[\w.\[\]']+)?\s*=[^=]/);
    expect(glue).not.toMatch(/saveState\(|markDirty|localStorage|writeGuest/);
  });
  it('the modules touch no storage, network or DOM', () => {
    [core, view].forEach(src => { expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|XMLHttpRequest|document\.|window\.(?!GradacusInsights)/); });
  });
  it('compare selections stay in memory (no persisted state)', () => {
    expect(glue).toContain('const insUi = {');
  });
});

describe('placement', () => {
  it('lives inside the CGPA page, after Course History, with no new navigation tab', () => {
    const cg = html.slice(html.indexOf('id="page-cgpa"'));
    expect(cg.indexOf('id="insightsPanel"')).toBeGreaterThan(-1);
    expect(cg.indexOf('id="insightsPanel"')).toBeGreaterThan(cg.indexOf('course-table-panel'));
    expect((html.match(/class="nav-tab[ "]/g) || []).length).toBe(5);
  });
  it('is a native disclosure with a heading, so it can be collapsed and read by assistive technology', () => {
    expect(html).toMatch(/<details class="panel ins-panel" id="insightsPanel" open>\s*<summary class="ins-summary"><h2 id="insTitle">Academic Insights<\/h2>/);
  });
  it('the scripts load before app.js', () => {
    const at = s => html.indexOf(s);
    expect(at('insights-core.js')).toBeLessThan(at('app.js?')); expect(at('insights-view.js')).toBeLessThan(at('app.js?'));
  });
  it('is rebuilt whenever the CGPA or the roadmap is recalculated', () => {
    expect(app).toMatch(/updateDataCheck\(\);\s*insRender\(\);/);
    expect(app).toMatch(/rmRenderDetail\(\);\s*renderPlannerSummary\(\);\s*insRender\(\);/);
  });
});
