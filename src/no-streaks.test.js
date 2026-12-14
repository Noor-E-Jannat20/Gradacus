import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Cycle 7: completion streaks were removed. Nothing the student sees, and no code that computes one, may return.
const FILES = ['index.html', 'app.js', 'styles.css', 'dashboard.js', 'dashboard-core.js', 'progress.js', 'progress-core.js', 'brand-voice.js', 'onboarding.js', 'preferences.js'];

describe('no completion streaks', () => {
  it.each(FILES)('%s has no streak wording or streak markup', f => {
    const text = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const hits = text.split('\n').filter(l => /streak|consecutive days|vz-fire|longest run/i.test(l));
    // progress-core.js states the principle ("There are no streaks"); that one line is allowed.
    const real = hits.filter(l => !/There are no streaks/.test(l));
    expect(real).toEqual([]);
  });
});
