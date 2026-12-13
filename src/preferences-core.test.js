import { describe, it, expect } from 'vitest';
import '../preferences-core.js';

const P = globalThis.GradacusPrefsCore;

describe('defaults and validation', () => {
  it('has a default for every option, and every default is a valid option', () => {
    P.KEYS.forEach(k => expect(P.isValid(k, P.DEFAULTS[k]), k).toBe(true));
  });
  it('the defaults keep today\'s look (warm, comfortable, standard, 12-hour, Dec 13 style)', () => {
    expect(P.DEFAULTS).toMatchObject({ greeting: 'warm', density: 'comfortable', motion: 'standard', textSize: 'standard', dateFormat: 'mdy', timeFormat: '12h', inAppDays: 7, recognition: 'on' });
  });
  it('sanitize keeps only known keys with valid, non-default values', () => {
    expect(P.sanitize({ greeting: 'simple', density: 'compact', bogus: 1, motion: 'sideways', textSize: 'standard' })).toEqual({ greeting: 'simple', density: 'compact' });
  });
  it('sanitize survives junk', () => {
    [null, undefined, 5, 'x', [], [1, 2]].forEach(v => expect(P.sanitize(v)).toEqual({}));
  });
  it('accepts inAppDays as a numeric string (older/edited data) but not arbitrary numbers', () => {
    expect(P.sanitize({ inAppDays: '14' })).toEqual({ inAppDays: 14 });
    expect(P.sanitize({ inAppDays: 5 })).toEqual({});
  });
  it('resolve fills in defaults', () => {
    expect(P.resolve({ textSize: 'larger' })).toEqual({ ...P.DEFAULTS, textSize: 'larger' });
    expect(P.resolve(undefined)).toEqual(P.DEFAULTS);
  });
});

describe('withPref (sparse storage, pure)', () => {
  it('stores a changed value and drops a value that returns to the default', () => {
    const a = P.withPref(undefined, 'density', 'compact');
    expect(a).toEqual({ density: 'compact' });
    expect(P.withPref(a, 'density', 'comfortable')).toEqual({});
  });
  it('ignores invalid keys and values without touching the rest', () => {
    const a = { motion: 'reduced' };
    expect(P.withPref(a, 'nope', 'x')).toEqual({ motion: 'reduced' });
    expect(P.withPref(a, 'motion', 'turbo')).toEqual({ motion: 'reduced' });
  });
  it('does not mutate its input', () => {
    const a = Object.freeze({ motion: 'reduced' });
    expect(() => P.withPref(a, 'greeting', 'simple')).not.toThrow();
    expect(a).toEqual({ motion: 'reduced' });
  });
});

describe('date display (display only)', () => {
  const now = new Date(2026, 11, 13, 10, 0);
  const d = new Date(2026, 11, 3, 21, 5);
  const other = new Date(2025, 0, 9, 9, 7);
  it('mdy: year only when it is not the current year (as before)', () => {
    expect(P.formatDate(d, 'mdy', { now })).toBe('Dec 3');
    expect(P.formatDate(other, 'mdy', { now })).toBe('Jan 9, 2025');
  });
  it('dmy: day first', () => {
    expect(P.formatDate(d, 'dmy', { now })).toBe('3 Dec');
    expect(P.formatDate(other, 'dmy', { now })).toBe('9 Jan 2025');
  });
  it('iso: always with the year, zero-padded', () => {
    expect(P.formatDate(d, 'iso', { now })).toBe('2026-12-03');
    expect(P.formatDate(other, 'iso', { now, year: 'never' })).toBe('2025-01-09');
  });
  it('weekday forms', () => {
    expect(P.formatDate(d, 'mdy', { now, weekday: 'long', month: 'short', year: 'never' })).toBe('Thursday, Dec 3');
    expect(P.formatDate(d, 'dmy', { now, weekday: 'short', month: 'short' })).toBe('Thu, 3 Dec');
    expect(P.formatDate(d, 'mdy', { now, weekday: 'long', month: 'long', year: 'never' })).toBe('Thursday, December 3');
  });
  it('an unknown format falls back to the default; an invalid date gives an empty string', () => {
    expect(P.formatDate(d, 'zzz', { now })).toBe('Dec 3');
    expect(P.formatDate(new Date('nope'), 'mdy')).toBe('');
    expect(P.formatDate(null, 'mdy')).toBe('');
  });
  it('formatting never changes the date it is given', () => {
    const x = new Date(2026, 11, 3, 21, 5), t = x.getTime();
    ['mdy', 'dmy', 'iso'].forEach(f => P.formatDate(x, f));
    ['12h', '24h'].forEach(f => P.formatTime(x, f));
    expect(x.getTime()).toBe(t);
  });
});

describe('time display', () => {
  const nb = '\u00a0';
  it.each([
    [[0, 0], '12:00' + nb + 'AM', '00:00'], [[0, 5], '12:05' + nb + 'AM', '00:05'], [[9, 5], '9:05' + nb + 'AM', '09:05'],
    [[12, 0], '12:00' + nb + 'PM', '12:00'], [[13, 30], '1:30' + nb + 'PM', '13:30'], [[23, 59], '11:59' + nb + 'PM', '23:59']
  ])('%j', ([h, m], t12, t24) => {
    const d = new Date(2026, 5, 1, h, m);
    expect(P.formatTime(d, '12h')).toBe(t12);
    expect(P.formatTime(d, '24h')).toBe(t24);
  });
  it('defaults to 12-hour for an unknown value', () => {
    expect(P.formatTime(new Date(2026, 5, 1, 15, 4), undefined)).toBe('3:04\u00a0PM');
  });
});
