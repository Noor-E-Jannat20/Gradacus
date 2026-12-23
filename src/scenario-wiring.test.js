// Guards on how the scenario tools are wired into app.js: hypothetical only, never saved, one calculation.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const app = readFileSync('app.js', 'utf8');
const html = readFileSync('index.html', 'utf8');
const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const core = strip(readFileSync('scenario-core.js', 'utf8'));
const view = strip(readFileSync('scenario-view.js', 'utf8'));
const glueRaw = app.slice(app.indexOf('/* ---------------- Scenario tools (Cycle 12)'), app.indexOf('/* ---------------- end of scenario tools'));
const glue = strip(glueRaw);

describe('scenarios can never reach saved records', () => {
  it('the glue is found and is substantial', () => { expect(glue.length).toBeGreaterThan(4000); });
  it('never saves, writes storage, or touches the network', () => {
    expect(glue).not.toMatch(/saveState\(|markDirty|writeGuest|localStorage|sessionStorage|fetch\(|XMLHttpRequest|firebase|db\.collection|Persist\./);
  });
  it('never assigns to state or to any record or plan inside it', () => {
    expect(glue).not.toMatch(/\bstate\s*(\.[\w.\[\]']+)?\s*=[^=]/);
    // a record field may be assigned only on the scenario's own form objects, never on a record
    const recv = [...glue.matchAll(/([\w.\]\[]+)\.(grade|credits|included|replaced|codes|code|id)\s*=[^=]/g)].map(m => m[1]);
    recv.forEach(r => expect(['f', 'scG.form', 'scP.form'], 'assignment to ' + r).toContain(r));
    expect(glue).not.toMatch(/state\.(courses|planner)\.(push|splice|sort|reverse|pop|shift|unshift)\(/);
  });
  it('the earlier panel that swapped a grade into the live record is gone', () => {
    expect(app).not.toContain('fillWhatIf'); expect(app).not.toContain('runWhatIf'); expect(app).not.toMatch(/target\.grade\s*=/);
    expect(html).not.toContain('wiBtn'); expect(html).not.toContain('whatif-panel');
  });
  it('scenario state is two in-memory objects, reset whenever the records object is replaced', () => {
    expect(glueRaw).toMatch(/const scG = \{ entries: \[\]/); expect(glueRaw).toMatch(/const scP = \{ edits: \[\]/);
    expect(glueRaw).toMatch(/function scSync\(\)\{\s*if \(scStateRef === state\) return;/);
  });
  it('the only writes in the glue go to its own scenario objects and to the page', () => {
    const writes = glue.match(/[\w.]+\.(push|splice)\(/g) || [];
    writes.forEach(w => expect(w).toMatch(/^(scG\.entries|scP\.edits|entries|list|planned|seen|out|acts)\.(push|splice)/));
  });
});

describe('the modules are pure', () => {
  it.each([['core', core], ['view', view]])('%s touches no storage, network or DOM', (_, src) => {
    expect(src).not.toMatch(/localStorage|sessionStorage|indexedDB|fetch\(|XMLHttpRequest|WebSocket|navigator\.|document\.|window\.(?!Gradacus)/);
  });
  it('the core has no CGPA arithmetic of its own and no copy of the grade scale', () => {
    expect(core).not.toMatch(/\.point\s*\*|\*\s*[\w.]*credits|credits\s*\*/i);
    expect(core).not.toMatch(/'A\+'|"A\+"|3\.7\b/);
    expect(core).toContain('ctx.tally('); expect(core).toContain('ctx.priorInit(');
  });
  it('the glue hands the core the app\'s own arithmetic', () => {
    expect(glue).toContain('tally: tallyCourses'); expect(glue).toContain('priorInit,');
    expect((app.match(/grade\.point \* credits/g) || []).length).toBe(1);
  });
  it('plan scenarios use the roadmap\'s own placement check, not a second one', () => {
    expect(core).toContain('PC.placeCourse('); expect(core).toContain('PC.buildModel(');
    expect(core).not.toMatch(/prereqList\([^)]*\)\.codes\.some\(.*semester/);
  });
  it('no external service, no AI dependency', () => {
    [core, view, glue].forEach(s => expect(s).not.toMatch(/https?:\/\/|api\.anthropic|openai|XMLHttpRequest|import\(/i));
  });
});

describe('placement and structure', () => {
  const cg = html.slice(html.indexOf('id="page-cgpa"'), html.indexOf('id="page-planner"'));
  const pl = html.slice(html.indexOf('id="page-planner"'), html.indexOf('id="page-deadlines"'));
  it('the Scenario Explorer is on the CGPA page below Course History and above Insights', () => {
    expect(cg.indexOf('id="scGradePanel"')).toBeGreaterThan(-1);
    expect(cg.indexOf('id="scGradePanel"')).toBeLessThan(cg.indexOf('id="insightsPanel"'));
    expect(cg.indexOf('id="scGradePanel"')).toBeGreaterThan(cg.indexOf('course-table-panel'));
  });
  it('Plan Scenarios is on the Degree Roadmap page', () => { expect(pl).toContain('id="scPlanPanel"'); });
  it('both panels are labelled as hypothetical and not saved in their header', () => {
    expect(html).toMatch(/id="scGradeTitle">Scenario Explorer<\/h2><span class="sc-chip">Hypothetical &middot; not saved/);
    expect(html).toMatch(/id="scPlanTitle">Plan Scenarios<\/h2><span class="sc-chip">Hypothetical &middot; not saved/);
  });
  it('no new navigation tab', () => { expect((html.match(/class="nav-tab[ "]/g) || []).length).toBe(5); });
  it('scripts load before app.js, view after core', () => {
    const at = s => html.indexOf(s);
    expect(at('scenario-core.js')).toBeLessThan(at('scenario-view.js')); expect(at('scenario-view.js')).toBeLessThan(at('app.js?'));
    expect(at('plan-core.js')).toBeLessThan(at('scenario-core.js'));
  });
  it('is refreshed when records or the roadmap change', () => {
    expect(app).toMatch(/insRender\(\);\s*scRenderAll\(\);/);
    expect((app.match(/scRenderAll\(\);/g) || []).length).toBe(2);   // computeAndDisplay and renderPlanner; the tab-open hook passes it by reference
  });
});

describe('a message is never removed from under a button while it is being pressed', () => {
  it('error lines are removed on a select change or on typing, never on the blur-time change of a text field', () => {
    expect(glueRaw).toContain("if (g.tagName === 'SELECT'){ const er = document.querySelector('#scGForm .sc-error'); if (er) er.remove(); }");
    expect(glueRaw).toContain('typing: safe to remove');
  });
});
