// Cycle 13: dashboard layout preferences (pure logic) and how they are wired into index.html / app.js.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import '../preferences-core.js';

const P = globalThis.GradacusPrefsCore;
const html = readFileSync('index.html', 'utf8');
const app = readFileSync('app.js', 'utf8');
const prefsJs = readFileSync('preferences.js', 'utf8');
const ids = P.SECTION_IDS;

describe('section definitions', () => {
  it('lists seven configurable sections, each with a label, a note and a size', () => {
    expect(ids).toEqual(['standing', 'progress', 'metrics', 'semester', 'deadlines', 'grades', 'quick']);
    P.SECTIONS.forEach(s => { expect(s.label.length).toBeGreaterThan(2); expect(s.note.length).toBeGreaterThan(5); expect(['full', 'half']).toContain(s.size); });
  });
  it('the default order is the order the dashboard has always had', () => { expect(P.DEFAULT_ORDER).toEqual(ids); });
  it('essential and already-governed parts are NOT configurable', () => {
    ['greeting', 'message', 'nudge', 'pace', 'settings', 'account', 'sync', 'security'].forEach(x => expect(ids).not.toContain(x));
  });
  it('every arrangement is a permutation of all sections', () => {
    P.ARRANGEMENTS.forEach(a => expect(a.order.slice().sort()).toEqual(ids.slice().sort()));
    expect(P.ARRANGEMENTS[0].order).toEqual(P.DEFAULT_ORDER);
  });
});

describe('sanitizeDashboard (storage is untrusted)', () => {
  it('returns null for anything that is not an object', () => {
    [null, undefined, 4, 'x', [], true].forEach(v => expect(P.sanitizeDashboard(v)).toBeNull());
  });
  it('the default arrangement is stored as nothing at all', () => {
    expect(P.sanitizeDashboard({ order: ids, hidden: [] })).toBeNull();
    expect(P.sanitizeDashboard({})).toBeNull();
  });
  it('drops unknown ids and duplicates, then appends missing sections in default order', () => {
    expect(P.sanitizeDashboard({ order: ['grades', 'bogus', 'grades', 'deadlines', 7, null] }).order)
      .toEqual(['grades', 'deadlines', 'standing', 'progress', 'metrics', 'semester', 'quick']);
  });
  it('a partial order from another version still yields every section exactly once', () => {
    const o = P.sanitizeDashboard({ order: ['quick'] }).order;
    expect(o.slice().sort()).toEqual(ids.slice().sort()); expect(o[0]).toBe('quick');
  });
  it('hidden keeps only known ids, de-duplicated, in default order', () => {
    expect(P.sanitizeDashboard({ hidden: ['grades', 'x', 'progress', 'grades'] })).toEqual({ hidden: ['progress', 'grades'] });
  });
  it('hiding every section is invalid: the hidden list is ignored', () => {
    expect(P.sanitizeDashboard({ hidden: ids })).toBeNull();
    expect(P.sanitizeDashboard({ order: ['quick'], hidden: ids })).toEqual({ order: ['quick', 'standing', 'progress', 'metrics', 'semester', 'deadlines', 'grades'] });
  });
  it('wrong types for order / hidden are ignored', () => {
    expect(P.sanitizeDashboard({ order: 'grades', hidden: { a: 1 } })).toBeNull();
  });
  it('does not mutate its input and returns fresh arrays', () => {
    const raw = { order: ['grades'], hidden: ['quick'] }, copy = JSON.parse(JSON.stringify(raw));
    const out = P.sanitizeDashboard(raw); expect(raw).toEqual(copy); out.hidden.push('x'); expect(raw.hidden).toEqual(['quick']);
  });
});

describe('sanitize / resolve / withPref keep working with the dashboard key', () => {
  it('sanitize keeps a valid dashboard beside the other preferences, and drops a broken one', () => {
    expect(P.sanitize({ density: 'compact', dashboard: { hidden: ['grades'] } })).toEqual({ density: 'compact', dashboard: { hidden: ['grades'] } });
    expect(P.sanitize({ density: 'compact', dashboard: 'nope' })).toEqual({ density: 'compact' });
  });
  it('resolve() still returns only the scalar preferences (the dashboard has its own resolver)', () => {
    expect(P.resolve({ dashboard: { hidden: ['grades'] } })).toEqual(P.DEFAULTS);
    expect(P.KEYS).not.toContain('dashboard');
  });
  it('changing another preference never loses the dashboard layout', () => {
    const a = { dashboard: { hidden: ['grades'] } };
    expect(P.withPref(a, 'density', 'compact')).toEqual({ density: 'compact', dashboard: { hidden: ['grades'] } });
    expect(P.withPref(P.withPref(a, 'density', 'compact'), 'density', 'comfortable')).toEqual(a);
  });
  it('an unknown key still cannot be stored', () => { expect(P.withPref({}, 'dashboard', { hidden: ['grades'] })).toEqual({}); });
});

describe('resolveDashboard', () => {
  it('defaults: all sections, in order, none hidden', () => {
    [undefined, null, {}, { density: 'compact' }].forEach(v => expect(P.resolveDashboard(v)).toEqual({ order: ids, hidden: [], visible: ids }));
  });
  it('visible follows the stored order and omits hidden sections', () => {
    const r = P.resolveDashboard({ dashboard: { order: ['deadlines', 'grades'], hidden: ['standing', 'grades'] } });
    expect(r.visible).toEqual(['deadlines', 'progress', 'metrics', 'semester', 'quick']);
    expect(r.hidden).toEqual(['standing', 'grades']);
  });
});

describe('moveSection', () => {
  it('moves a section one place and keeps every section exactly once', () => {
    const n = P.moveSection({}, 'deadlines', -1);
    expect(n.dashboard.order).toEqual(['standing', 'progress', 'metrics', 'deadlines', 'semester', 'grades', 'quick']);
    const m = P.moveSection(n, 'standing', 1);
    expect(P.resolveDashboard(m).order.slice().sort()).toEqual(ids.slice().sort());
    expect(P.resolveDashboard(m).order[1]).toBe('standing');
  });
  it('moving back restores the default and stores nothing', () => {
    expect(P.moveSection(P.moveSection({}, 'deadlines', -1), 'deadlines', 1)).toEqual({});
  });
  it('the first cannot move up and the last cannot move down (no change)', () => {
    expect(P.moveSection({}, 'standing', -1)).toEqual({}); expect(P.moveSection({}, 'quick', 1)).toEqual({});
  });
  it('unknown ids and invalid directions change nothing', () => {
    expect(P.moveSection({}, 'nope', 1)).toEqual({}); expect(P.moveSection({}, 'grades', 0)).toEqual({}); expect(P.moveSection({}, 'grades', 2)).toEqual({});
  });
  it('keeps other preferences and hidden sections', () => {
    const base = { motion: 'reduced', dashboard: { hidden: ['quick'] } };
    const n = P.moveSection(base, 'grades', -1);
    expect(n.motion).toBe('reduced'); expect(n.dashboard.hidden).toEqual(['quick']);
  });
  it('does not mutate its input', () => {
    const base = { dashboard: { order: ['grades'] } }, copy = JSON.parse(JSON.stringify(base));
    P.moveSection(base, 'quick', -1); expect(base).toEqual(copy);
  });
});

describe('setSectionVisible', () => {
  it('hides and shows a section', () => {
    const h = P.setSectionVisible({}, 'grades', false);
    expect(h).toEqual({ dashboard: { hidden: ['grades'] } });
    expect(P.setSectionVisible(h, 'grades', true)).toEqual({});
  });
  it('is a no-op when the section is already in that state', () => {
    expect(P.setSectionVisible({}, 'grades', true)).toEqual({});
    const h = { dashboard: { hidden: ['grades'] } }; expect(P.setSectionVisible(h, 'grades', false)).toEqual(h);
  });
  it('can hide six sections but never the last visible one', () => {
    let p = {};
    ids.slice(0, 6).forEach(id => { p = P.setSectionVisible(p, id, false); });
    expect(P.resolveDashboard(p).visible).toEqual(['quick']);
    expect(P.setSectionVisible(p, 'quick', false)).toEqual(p);
    expect(P.resolveDashboard(P.setSectionVisible(p, 'quick', false)).visible).toEqual(['quick']);
  });
  it('unknown id changes nothing', () => { expect(P.setSectionVisible({}, 'pace', false)).toEqual({}); expect(P.setSectionVisible({}, 'nudge', false)).toEqual({}); });
  it('hiding does not lose the order', () => {
    const p = P.setSectionVisible(P.moveSection({}, 'grades', -1), 'quick', false);
    expect(p.dashboard.order[4]).toBe('grades'); expect(p.dashboard.hidden).toEqual(['quick']);
  });
});

describe('arrangements', () => {
  it('applying one sets the order and keeps the hidden sections', () => {
    const p = P.applyArrangement({ dashboard: { hidden: ['quick'] } }, 'planning');
    expect(P.resolveDashboard(p).order).toEqual(P.ARRANGEMENTS[2].order); expect(p.dashboard.hidden).toEqual(['quick']);
  });
  it('balanced clears a custom order', () => { expect(P.applyArrangement(P.moveSection({}, 'grades', -1), 'balanced')).toEqual({}); });
  it('unknown arrangement changes nothing', () => { expect(P.applyArrangement({}, 'chaos')).toEqual({}); });
  it('arrangementOf recognises presets and custom orders; hiding does not make an order custom', () => {
    expect(P.arrangementOf({})).toBe('balanced');
    expect(P.arrangementOf(P.applyArrangement({}, 'results'))).toBe('results');
    expect(P.arrangementOf(P.applyArrangement({}, 'planning'))).toBe('planning');
    expect(P.arrangementOf(P.moveSection({}, 'grades', -1))).toBe('custom');
    expect(P.arrangementOf(P.setSectionVisible({}, 'grades', false))).toBe('balanced');
  });
});

describe('reset', () => {
  it('resetDashboard removes only the layout', () => {
    const p = { density: 'compact', dashboard: { order: ['grades'], hidden: ['quick'] } };
    expect(P.resetDashboard(p)).toEqual({ density: 'compact' });
    expect(P.isDefaultDashboard(P.resetDashboard(p))).toBe(true); expect(P.isDefaultDashboard(p)).toBe(false);
  });
  it('is safe on empty input', () => { expect(P.resetDashboard(undefined)).toEqual({}); expect(P.isDefaultDashboard(undefined)).toBe(true); });
});

describe('layoutRows: responsive pairing with no half-empty rows', () => {
  const rows = p => P.layoutRows(p).rows.map(r => r.ids.join('+'));
  it('default: three full rows, then two pairs (as the dashboard has always looked)', () => {
    expect(rows({})).toEqual(['standing', 'progress', 'metrics', 'semester+deadlines', 'grades+quick']);
  });
  it('a half section left alone is widened to a full row', () => {
    const l = P.layoutRows(P.setSectionVisible({}, 'deadlines', false));
    expect(l.rows.map(r => r.ids.join('+'))).toEqual(['standing', 'progress', 'metrics', 'semester+grades', 'quick']);
    expect(l.span.quick).toBe('full'); expect(l.span.semester).toBe('half'); expect(l.span.grades).toBe('half');
  });
  it('pairs form across a hidden section between them', () => {
    expect(rows(P.setSectionVisible({}, 'deadlines', false))).toContain('semester+grades');   // neighbours once the one between them is hidden
    expect(rows({ dashboard: { order: ['semester', 'standing', 'deadlines', 'progress', 'metrics', 'grades', 'quick'] } }))
      .toEqual(['semester', 'standing', 'deadlines', 'progress', 'metrics', 'grades+quick']);
  });
  it('arrangements produce tidy rows', () => {
    expect(rows(P.applyArrangement({}, 'results'))).toEqual(['standing', 'progress', 'metrics', 'grades+semester', 'deadlines+quick']);
    expect(rows(P.applyArrangement({}, 'planning'))).toEqual(['deadlines+semester', 'standing', 'progress', 'metrics', 'grades+quick']);
  });
  it('every visible section appears exactly once and no pair holds a full section, for every one of 2^7 hide sets x 3 arrangements', () => {
    for (let mask = 0; mask < 128; mask++) {
      const hidden = ids.filter((_, i) => mask & (1 << i));
      if (hidden.length === ids.length) continue;
      P.ARRANGEMENTS.forEach(a => {
        const prefs = P.withDashboard({}, { order: a.order, hidden });
        const l = P.layoutRows(prefs), flat = l.rows.flatMap(r => r.ids);
        expect(flat.slice().sort()).toEqual(P.resolveDashboard(prefs).visible.slice().sort());
        l.rows.forEach(r => {
          if (r.span === 'pair') { expect(r.ids.length).toBe(2); r.ids.forEach(id => expect(P.SECTIONS.find(s => s.id === id).size).toBe('half')); }
          else expect(r.ids.length).toBe(1);
        });
        flat.forEach(id => expect(['full', 'half']).toContain(l.span[id]));
      });
    }
  });
  it('is deterministic', () => { expect(P.layoutRows({ dashboard: { hidden: ['grades'] } })).toEqual(P.layoutRows({ dashboard: { hidden: ['grades'] } })); });
});

describe('wiring: index.html', () => {
  const box = html.slice(html.indexOf('id="dbSections"'), html.indexOf('id="dbPace"'));
  it('every configurable section exists exactly once, inside #dbSections', () => {
    ids.forEach(id => { expect((box.match(new RegExp('data-dsec="' + id + '"', 'g')) || []).length, id).toBe(1); expect((html.match(new RegExp('data-dsec="' + id + '"', 'g')) || []).length, id).toBe(1); });
    expect((html.match(/data-dsec=/g) || []).length).toBe(ids.length);
  });
  it('the fixed parts are outside the configurable container', () => {
    ['id="dbMessage"', 'id="dbNudge"', 'id="dbHeadTitle"', 'id="dbPace"'].forEach(x => { expect(box).not.toContain(x); expect(html).toContain(x); });
  });
  it('the old paired wrappers are gone (no second layout system)', () => {
    expect(html).not.toContain('db-grid editorial-columns'); expect(html).not.toContain('editorial-bottom-columns');
  });
  it('the ids the dashboard renderer fills still exist once', () => {
    ['dbCgpa', 'dbCgpaNote', 'dbCgpaTrend', 'dbPct', 'dbProgressFill', 'dbProgram', 'dbCredits', 'dbTiles', 'dbSemester', 'dbDeadlines', 'dbGrades', 'dbActions', 'dbYou'].forEach(i =>
      expect((html.match(new RegExp('id="' + i + '"', 'g')) || []).length, i).toBe(1));
  });
  it('has the "Customise this page" entry point', () => { expect(html).toContain('data-customise'); });
});

describe('wiring: one preference system', () => {
  it('the dashboard layout is stored in state.prefs (no new storage key or collection)', () => {
    const code = prefsJs.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|collection\(|fetch\(/);
    expect(code).toContain('state.prefs');
  });
  it('app.js sends settings clicks to the preference module, and does not duplicate the logic', () => {
    expect(app).toContain('G.handleClick(t)');
    expect(app).not.toMatch(/moveSection|setSectionVisible|layoutRows/);
  });
  it('the display name is not duplicated: Settings points to the profile editor', () => {
    expect(prefsJs).toContain('openProfile'); expect(prefsJs).not.toMatch(/preferredName\s*=/);
  });
  it('no new colour, font or theme controls', () => {
    const settings = prefsJs.slice(prefsJs.indexOf('function dashboardGroupHtml'));
    expect(settings).not.toMatch(/type=\\?"color|font-family|--sb|--parch|theme/i);
  });
  it('the layout controls expose accessible names and a live region outside the redrawn group', () => {
    expect(prefsJs).toContain('aria-label="Move ${esc(sec.label)} up'); expect(prefsJs).toContain('aria-label="Move ${esc(sec.label)} down'); expect(prefsJs).toContain('aria-live="polite"');
    expect(prefsJs.indexOf('id="px-dash-live"')).toBeGreaterThan(prefsJs.indexOf('${dashboardGroupHtml()}'));
  });
});
