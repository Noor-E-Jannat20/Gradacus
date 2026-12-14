import { describe, it, expect } from 'vitest';
import '../focus-restore.js';

const F = globalThis.GradacusFocus;

describe('focus-restore: selectors that find a control again after a re-render', () => {
  it('an id wins and is escaped', () => {
    expect(F.buildSelector({ tag: 'BUTTON', id: 'dlAddBtn' })).toBe('#dlAddBtn');
    expect(F.buildSelector({ tag: 'BUTTON', id: 'a.b' })).toBe('#a\\.b');
  });
  it('without an id, up to two stable attributes inside the nearest identified container', () => {
    expect(F.buildSelector({ tag: 'BUTTON', attrs: { 'data-dash': 'profile', 'aria-label': 'x', 'data-id': '7' }, scopeId: 'dbActions' }))
      .toBe('#dbActions button[data-id="7"][data-dash="profile"]');
  });
  it('quotes in attribute values cannot break out of the selector', () => {
    expect(F.buildSelector({ tag: 'a', attrs: { 'aria-label': 'say "hi"\\' } })).toBe('a[aria-label="say \\"hi\\"\\\\"]');
  });
  it('returns an empty selector when nothing stable identifies the element', () => {
    expect(F.buildSelector({ tag: 'div', attrs: { class: 'x' } })).toBe('');
    expect(F.buildSelector(null)).toBe('');
    expect(F.buildSelector({ tag: '<bad>', attrs: { name: 'n' } })).toBe('[name="n"]');
  });
  it('exposes a focusable selector that excludes disabled controls and includes textareas and links', () => {
    expect(F.FOCUSABLE).toContain('textarea:not([disabled])');
    expect(F.FOCUSABLE).toContain('a[href]');
    expect(F.FOCUSABLE).toContain('button:not([disabled])');
  });
});
