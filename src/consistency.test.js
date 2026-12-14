// Cycle 8: interface-consistency rules. These read the shipped files, like brand-voice.test.js and no-streaks.test.js.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = read('index.html'), css = read('styles.css'), app = read('app.js');
const pages = [...html.matchAll(/<div id="(page-[a-z]+)" class="page-section/g)].map(m => m[1]);
const tabs = [...html.matchAll(/class="nav-tab[^"]*" data-page="(page-[a-z]+)"/g)].map(m => m[1]);

describe('navigation', () => {
  it('has exactly one sidebar tab per page, and every tab points at a real page', () => {
    expect(pages.length).toBe(5);
    expect(tabs.slice().sort()).toEqual(pages.slice().sort());
    expect(new Set(tabs).size).toBe(tabs.length);
  });
  it('every [data-goto] shortcut points at a real page', () => {
    const targets = [...html.matchAll(/data-goto="([^"]+)"/g), ...read('dashboard.js').matchAll(/goto: '([^']+)'/g), ...read('dashboard-core.js').matchAll(/goto: '([^']+)'/g)].map(m => m[1]);
    expect(targets.length).toBeGreaterThan(3);
    targets.forEach(t => expect(pages).toContain(t));
  });
  it('the dashboard quick actions do not repeat a sidebar destination as a bare shortcut', () => {
    const block = html.slice(html.indexOf('id="dbActions"'), html.indexOf('</div>', html.indexOf('id="dbActions"')));
    expect(block).not.toContain('page-links');
  });
  it('shortcut labels name their destination', () => {
    expect(html).not.toMatch(/>View all →</);
    expect(html).toContain('View Roadmap →');
    expect(html).toContain('View Deadlines →');
  });
  it('Settings has one page-level opener on the Deadline Tracker, hidden wherever the sidebar Settings is visible', () => {
    expect((html.match(/id="dlSetBtn"/g) || []).length).toBe(1);
    expect(css).toMatch(/\.dl-settings-btn\{display:none\}/);
    expect(css).toMatch(/@media \(max-width:820px\)\{ \.dl-settings-btn\{display:inline-flex\} \}/);
  });
  it('the roadmap has a single "Add Semester" control', () => {
    expect(app).not.toContain('rm-add-card" data-add-semester');
    expect(html).toContain('id="rmAddSemester"');
  });
});

describe('component consistency', () => {
  it('card titles share one style in the final CSS layer', () => {
    const layer = css.slice(css.indexOf('Cycle 8 — interface consistency layer'));
    expect(layer).toMatch(/\.panel h2,[^{]*\.links-group\{\s*font:700 \.95rem\/1\.2 var\(--serif\)!important/);
  });
  it('index.html has no leftover decorative dot spans and no inline-styled footer or button row', () => {
    expect(html).not.toContain('class="dot"');
    expect(html).not.toMatch(/<footer style=/);
    expect(html).not.toContain('style="display:flex; gap:10px; margin-top:14px;"');
  });
  it('page footers carry one verification line; CGPA notes live on the CGPA page', () => {
    const foot = html.slice(html.indexOf('<footer class="app-foot">'), html.indexOf('</footer>'));
    expect(foot).not.toContain('Undo Repeat');
    const cgpa = html.slice(html.indexOf('id="page-cgpa"'), html.indexOf('id="page-planner"'));
    expect(cgpa).toContain('Undo Repeat');
  });
  it('the CGPA summary comes before the course history, and the redundant ring is gone', () => {
    const cgpa = html.slice(html.indexOf('id="page-cgpa"'), html.indexOf('id="page-planner"'));
    expect(cgpa.indexOf('id="statCgpaMirror"')).toBeGreaterThan(-1);
    expect(cgpa.indexOf('id="statCgpaMirror"')).toBeLessThan(cgpa.indexOf('id="courseTable"'));
    expect(cgpa).not.toContain('id="cgpaRing"');
  });
  it('every page head sits outside the panels, as a sibling', () => {
    pages.slice(1).forEach(id => {
      const seg = html.slice(html.indexOf(`id="${id}"`));
      const head = seg.indexOf('editorial-pagehead'), panel = seg.indexOf('class="panel');
      expect(head).toBeGreaterThan(-1);
      if (panel > -1) expect(head).toBeLessThan(panel);
    });
  });
  it('confirmation toasts are complete sentences', () => {
    const msgs = [...app.matchAll(/showToast\((['`])([^'`]*)\1\)/g)].map(m => m[2]).filter(t => !t.includes('${'));
    msgs.forEach(t => expect(t).toMatch(/[.!?]$/));
  });
  it('the busy button state and the toast layering are defined once, in the final layer', () => {
    expect(css).toContain('.btn[aria-busy="true"]');
    expect(app).toContain("submitBtn.setAttribute('aria-busy', 'true')");
    expect(css).toMatch(/\.toast\{bottom:calc\(84px/);
  });
});

describe('regression safeguards', () => {
  it('still has no streak markup and the Progress card hook', () => {
    expect(html.toLowerCase()).not.toContain('streak');
    expect(html).toContain('id="dbPace"');
  });
  it('keeps the parchment tokens', () => {
    ['--sb:#6b4430', '--parch:#efe3d2', '--card-2:#f2e8d9'].forEach(t => expect(css).toContain(t));
  });
});
