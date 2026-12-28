// Cycle 15: the landing page and the sign-in dialog. Static checks on the files; behaviour is covered by cycle-15/browser-tests/run_landing.py.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync('index.html', 'utf8'), css = readFileSync('landing.css', 'utf8'), js = readFileSync('landing.js', 'utf8');
const app = readFileSync('app.js', 'utf8'), styles = readFileSync('styles.css', 'utf8');
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const count = id => (html.match(new RegExp('\\bid="' + id + '"', 'g')) || []).length;

describe('ids the sign-in logic in app.js depends on', () => {
  ['authOverlay', 'authDialog', 'authHeading', 'authSub', 'authEmail', 'authPassword', 'authSubmit', 'authError', 'authForgot', 'authForgotBtn', 'authSwitchText', 'authSwitchBtn',
   'guestBtn', 'welcomeResume', 'welcomeEmail', 'welcomeContinueBtn', 'welcomeSignOutBtn'].forEach(id =>
    it(`#${id} exists exactly once`, () => { expect(count(id)).toBe(1); }));
  it('every id in index.html is unique', () => {
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]); const dup = ids.filter((x, i) => ids.indexOf(x) !== i); expect(dup).toEqual([]);
  });
  it('app.js still references each of the auth ids it needs (so a rename in one place is caught)', () => {
    ['authEmail', 'authPassword', 'authSubmit', 'authError', 'authForgotBtn', 'authSwitchBtn', 'guestBtn', 'welcomeContinueBtn', 'welcomeSignOutBtn', 'welcomeResume'].forEach(id => expect(app, id).toContain(id));
  });
});

describe('the page', () => {
  it('has the wordmark as the page heading with an accessible name, the supplied tagline, and the supplied images', () => {
    expect(html).toContain('<h1 class="lp-title" aria-label="Gradacus">');
    expect(html).toMatch(/A dedicated academic<br>companion for BRAC<br>University CSE and<br>CS students\./);
    ['landing/background.webp', 'landing/books.webp', 'landing/signature.png'].forEach(f => { expect(existsSync(f), f).toBe(true); });
    expect(html).toContain('src="landing/books.webp"'); expect(css).toContain('url(landing/background.webp)');
  });
  it('the title is spelled with eight letter spans (G R A D A C U S) and the cream A sits over the pencil', () => {
    const t = html.match(/<h1 class="lp-title"[^>]*>([\s\S]*?)<\/h1>/)[1];
    expect([...t.matchAll(/<span[^>]*>([A-Z])<\/span>/g)].map(m => m[1]).join('')).toBe('GRADACUS'); expect(t).toContain('class="pen"');
  });
  it('the panel is not part of the page: the sign-in form lives inside a <dialog>, nothing in the stage', () => {
    const stage = html.slice(html.indexOf('id="lpStage"'), html.indexOf('</main>', html.indexOf('id="lpStage"')));
    ['authEmail', 'authPassword', 'authSubmit'].forEach(id => expect(stage, id).not.toContain('id="' + id + '"'));
    const dlg = html.slice(html.indexOf('<dialog class="lp-dialog" id="authDialog"'), html.indexOf('</dialog>'));
    ['authEmail', 'authPassword', 'authSubmit', 'authError'].forEach(id => expect(dlg, id).toContain('id="' + id + '"'));
  });
  it('the buttons that open it are real, typed buttons announcing a dialog', () => {
    ['openLogin', 'openSignup', 'openAbout'].forEach(id => expect(html).toMatch(new RegExp('<button type="button"[^>]*id="' + id + '"[^>]*aria-haspopup="dialog"')));
    expect(html).toMatch(/<button type="button"[^>]*id="guestBtn"/);
  });
  it('both dialogs are named by a heading that exists, and have a labelled close button', () => {
    [['authDialog', 'authHeading'], ['aboutDialog', 'aboutTitle']].forEach(([d, h]) => { expect(html).toMatch(new RegExp('id="' + d + '"[^>]*aria-labelledby="' + h + '"')); expect(count(h)).toBe(1); });
    expect((html.match(/class="lp-close"[^>]*aria-label="Close"/g) || []).length).toBe(2);
  });
  it('the fields have labels and the right autocomplete hints', () => {
    expect(html).toContain('<label for="authEmail">'); expect(html).toContain('<label for="authPassword">');
    expect(html).toMatch(/id="authEmail"[^>]*autocomplete="email"/); expect(html).toMatch(/id="authPassword"[^>]*autocomplete="current-password"/);
  });
  it('keeps all six features, the three steps, the disclaimer and the brand statement (once on the landing screen)', () => {
    ['Dashboard', 'CGPA Calculator', 'Degree Roadmap', 'Deadline Tracker', 'Reference Desk', 'Cross-device Access'].forEach(f => expect(html, f).toContain('<dt>' + f));
    expect(html).toContain('Your journey, in three steps.'); expect(html).toContain('not affiliated with or endorsed by BRAC University');
    expect((html.match(/Measure your progress\. Chart your course\./g) || []).length).toBe(1);
  });
  it('the old landing page is gone from the markup and from styles.css', () => {
    ['landing-features', 'landing-tagline', 'auth-card', 'landingStroke', 'signupNudge', 'scroll-hint'].forEach(x => expect(html, x).not.toContain(x));
    expect(styles).not.toMatch(/#authOverlay|\.landing-|\.auth-card|\.lf-card/);
  });
});

describe('landing.css and landing.js', () => {
  it('load after styles.css and app.js respectively', () => {
    expect(html.indexOf('href="landing.css')).toBeGreaterThan(html.indexOf('href="styles.css')); expect(html.indexOf('src="landing.js')).toBeGreaterThan(html.indexOf('src="app.js'));
  });
  it('use files, not inlined data, and every font file referenced exists', () => {
    expect(css).not.toMatch(/url\(\s*['"]?data:/); [...css.matchAll(/url\((landing\/[^)]+)\)/g)].forEach(m => expect(existsSync(m[1]), m[1]).toBe(true));
    expect(css).toContain("font-family:'Gradacus Pirata'"); expect(css).toContain("font-family:'Gradacus Courier'");
  });
  it('has no colour outside the supplied palette (plus the two message colours and the scrim)', () => {
    const allowed = ['#fef7e4', '#5d0000', '#764628', '#634832', '#fffbe9', '#000', '#8a1c1c', '#2f5d2a', '#7a6552', '#f6ead8'];
    const found = [...stripComments(css).matchAll(/#[0-9a-fA-F]{3,6}\b/g)].map(m => m[0].toLowerCase());
    expect(found.filter(c => !allowed.includes(c))).toEqual([]);
  });
  it('the text and control colours have at least 4.5:1 contrast (WCAG AA) on the colours they sit on', () => {
    const lum = h => { h = h.replace('#', ''); const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
    const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
    const pairs = { 'wordmark: maroon on paper': ['#5d0000', '#fef7e4'], 'tagline: black on paper': ['#000000', '#fef7e4'], 'note text: graphite on paper': ['#634832', '#fef7e4'],
      'solid button: cream on maroon': ['#fffbe9', '#5d0000'], 'solid button hover: cream on brown': ['#fffbe9', '#764628'], 'outline button: maroon on paper': ['#5d0000', '#fef7e4'],
      'outline button hover: maroon on cream': ['#5d0000', '#fffbe9'], 'input text: black on cream': ['#000000', '#fffbe9'], 'placeholder on cream': ['#7a6552', '#fffbe9'],
      'error on paper': ['#8a1c1c', '#fef7e4'], 'success on paper': ['#2f5d2a', '#fef7e4'], 'dialog text: graphite on paper': ['#634832', '#fef7e4'] };
    Object.entries(pairs).forEach(([n, [f, b]]) => expect(cr(f, b), n).toBeGreaterThanOrEqual(4.5));
    expect(cr('#5d0000', '#fef7e4'), 'focus ring maroon on paper (needs 3:1)').toBeGreaterThanOrEqual(3);
  });
  it('uses the native dialog (focus trap, Escape, inert background) and closes it whenever the landing page is hidden', () => {
    const code = stripComments(js); expect(code).toContain('showModal()'); expect(code).toContain('MutationObserver'); expect(code).toMatch(/style\.display === 'none'/);
  });
  it('clears the password when the panel closes and never touches storage, the network or Firebase', () => {
    const code = stripComments(js); expect(code).toMatch(/'close'[\s\S]{0,80}authPassword[\s\S]{0,30}value = ''/);
    expect(code).not.toMatch(/localStorage|sessionStorage|indexedDB|fetch\(|firebase|\.auth\(\)/i);
  });
  it('respects reduced motion (the system setting and the app\'s own preference)', () => {
    expect(css).toContain('prefers-reduced-motion:no-preference'); expect(css).toContain('html:not([data-motion="reduced"])');
  });
  it('app.js opens the panel for a guest who chooses to sign in from inside the app, and nothing else in app.js was needed', () => {
    expect(app).toMatch(/setAuthMode\(mode\);\s*\n\s*if \(window\.gradacusLanding\) window\.gradacusLanding\.openAuth\(mode\)/);
  });
  it('the pre-cache includes the new image types, so the landing page works offline for returning visitors', () => {
    expect(readFileSync('vite.config.js', 'utf8')).toMatch(/globPatterns:[^\]]*webp[^\]]*png/);
  });
});
