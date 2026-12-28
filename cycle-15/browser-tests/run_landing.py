"""Cycle 15: the new landing page and the sign-in dialog, in a real browser (headless Chromium EMULATION, not a device).
   Plain context = no Firebase (guest/landing behaviour); fake-Firebase context (Cycle 9) = sign-in, sign-out and the welcome state.
   Run with the project served on 8767:  python3 cycle-15/browser-tests/run_landing.py [--shots]"""
import json, sys, pathlib
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8767/index.html'
OUT = pathlib.Path(__file__).parent; SHOTS = OUT.parent / 'screenshots'; TAKE = '--shots' in sys.argv
FAKE = (OUT / 'fake-firebase.js').read_text()
results = []
def check(n, c, d=''):
    results.append((n, bool(c), str(d))); print(('PASS  ' if c else 'FAIL  ') + n + ((' -- ' + str(d)) if (d and not c) else ''))

def plain(b, w=1366, h=768):
    c = b.new_context(viewport={'width': w, 'height': h}); c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort()); return c
def faked(b, w=1366, h=768):
    c = b.new_context(viewport={'width': w, 'height': h})
    def route(r):
        u = r.request.url
        if 'gstatic.com/firebasejs' in u: return r.fulfill(body=FAKE if 'app-compat' in u.rsplit('/', 1)[-1] else '', content_type='application/javascript')
        return r.continue_() if u.startswith('http://127.0.0.1') else r.abort()
    c.route('**/*', route); return c
def page(ctx, errs):
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept()); pg.goto(BASE); pg.wait_for_timeout(900); return pg
dlg_open = lambda pg, i='authDialog': pg.evaluate("i => document.getElementById(i).open", i)
active = lambda pg: pg.evaluate("document.activeElement && (document.activeElement.id || document.activeElement.tagName)")
def skip_ob(pg):
    pg.wait_for_timeout(300)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(250)
def box(pg, s): return pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}}", s)

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(); errs = []
        # ------------------------------------------------------------ the page itself
        pg = page(plain(b), errs)
        check('P1 the panel is not open on arrival: no dialog open, no sign-in field on screen', not dlg_open(pg) and not pg.is_visible('#authEmail') and not pg.is_visible('#authSubmit'))
        check('P2 the wordmark is the page heading with the accessible name "Gradacus"', pg.get_attribute('h1.lp-title', 'aria-label') == 'Gradacus' and pg.evaluate("document.querySelectorAll('h1').length") >= 1)
        fonts = pg.evaluate("[...document.fonts].filter(f=>f.family.indexOf('Gradacus')===0).map(f=>f.family+':'+f.status)")
        check('P3 both landing fonts load from the project (Pirata One for the wordmark, Courier Prime for text)', sorted(fonts) == ['Gradacus Courier:loaded', 'Gradacus Pirata:loaded'], fonts)
        check('P4 the wordmark is actually drawn in Pirata One (not a fallback)', 'Gradacus Pirata' in pg.evaluate("getComputedStyle(document.querySelector('.lp-title')).fontFamily"))
        check('P5 the tagline is the one in the supplied design', pg.inner_text('.lp-tagline').replace('\n', ' ').strip() == 'A dedicated academic companion for BRAC University CSE and CS students.')
        check('P6 small buttons: Log In and Sign Up at the top right, above the rule', pg.is_visible('#openLogin') and pg.is_visible('#openSignup') and box(pg, '#openSignup')['b'] < box(pg, '.lp-rule')['t'] and box(pg, '#openSignup')['r'] > 1200)
        check('P7 buttons are drawn at real size: at least 44 px tall at 1366 px', all(box(pg, s)['h'] >= 43.5 for s in ['#openLogin', '#openSignup', '#guestBtn']))
        check('P8 "Continue without an account" and "What Gradacus offers" are present', pg.is_visible('#guestBtn') and pg.is_visible('#openAbout'))
        check('P9 keyboard: the first Tab stop is Log In, then Sign Up, then Continue without an account', (pg.keyboard.press('Tab') or active(pg)) == 'openLogin' and (pg.keyboard.press('Tab') or active(pg)) == 'openSignup' and (pg.keyboard.press('Tab') or active(pg)) == 'guestBtn')
        check('P10 the images are the supplied ones, from files, not inlined', pg.evaluate("[...document.querySelectorAll('#authOverlay img')].every(i=>i.complete&&i.naturalWidth>0&&!i.src.startsWith('data:'))"))
        if TAKE: pg.screenshot(path=str(SHOTS / 'landing-desktop-1366.png'))

        # ------------------------------------------------------------ the dialog
        pg.click('#openLogin'); pg.wait_for_timeout(350)
        check('D1 Log In opens the panel as a modal dialog', dlg_open(pg) and pg.evaluate("document.getElementById('authDialog').matches(':modal')"))
        check('D2 it is the log-in form, named and described', pg.inner_text('#authHeading').strip() == 'Welcome back.' and pg.inner_text('#authSubmit').strip() == 'Log In' and pg.get_attribute('#authDialog', 'aria-labelledby') == 'authHeading')
        check('D3 focus moves to the email field', active(pg) == 'authEmail')
        seq = []
        for _ in range(14): pg.keyboard.press('Tab'); seq.append(pg.evaluate("(()=>{const a=document.activeElement;return a===document.body?'BODY':(document.getElementById('authDialog').contains(a)?'in':'OUT:'+(a.id||a.tagName))})()"))
        check('D4 the page behind cannot be reached: focus only visits the dialog (BODY = the browser handing focus to its own toolbar, once per cycle)', all(x in ('in', 'BODY') for x in seq) and seq.count('in') >= 10, seq)
        check('D5 the service-unavailable message (no Firebase here) is shown in the panel, not lost', 'couldn’t reach the sign-in service' in pg.inner_text('#authError') or "couldn't reach the sign-in service" in pg.inner_text('#authError'), pg.inner_text('#authError'))
        pg.fill('#authPassword', 'hunter22'); pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
        check('D6 Escape closes it, and focus returns to the Log In button', not dlg_open(pg) and active(pg) == 'openLogin')
        check('D7 the typed password is cleared when the panel closes', pg.input_value('#authPassword') == '')
        pg.click('#openSignup'); pg.wait_for_timeout(300)
        check('D8 Sign Up opens the same panel in sign-up mode', dlg_open(pg) and pg.inner_text('#authHeading').strip() == 'Create your academic space.' and pg.inner_text('#authSubmit').strip() == 'Create Account')
        if TAKE: pg.screenshot(path=str(SHOTS / 'dialog-signup-desktop.png'))
        pg.click('#authSwitchBtn'); pg.wait_for_timeout(150)
        check('D9 inside the panel, "Log in" switches mode without closing it', dlg_open(pg) and pg.inner_text('#authSubmit').strip() == 'Log In')
        pg.click('#authClose'); pg.wait_for_timeout(250)
        check('D10 the close button closes it and focus returns to Sign Up', not dlg_open(pg) and active(pg) == 'openSignup')
        pg.click('#openLogin'); pg.wait_for_timeout(250); pg.mouse.click(10, 10); pg.wait_for_timeout(250)
        check('D11 clicking outside the panel closes it', not dlg_open(pg))
        pg.click('#openLogin'); pg.wait_for_timeout(250); pg.click('#authHeading'); pg.wait_for_timeout(150)
        check('D12 clicking inside the panel does not close it', dlg_open(pg))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        pg.click('#openAbout'); pg.wait_for_timeout(300)
        t = pg.inner_text('#aboutDialog')
        check('D13 "What Gradacus offers" keeps all six features, the three steps and the disclaimer', all(x in t for x in ['Dashboard', 'CGPA Calculator', 'Degree Roadmap', 'Deadline Tracker', 'Reference Desk', 'Cross-device Access', 'Your journey, in three steps.', 'not affiliated with or endorsed by BRAC University']))
        check('D14 it carries the brand statement', 'Measure your progress. Chart your course.' in t)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        check('D15 it closes with Escape and focus returns to its button', not dlg_open(pg, 'aboutDialog') and active(pg) == 'openAbout')
        # reduced motion
        pg.emulate_media(reduced_motion='reduce'); pg.click('#openLogin'); pg.wait_for_timeout(100)
        check('D16 with reduced motion requested, the panel appears without animation', pg.evaluate("getComputedStyle(document.getElementById('authDialog')).animationName") == 'none')
        pg.keyboard.press('Escape'); pg.emulate_media(reduced_motion='no-preference')

        # ------------------------------------------------------------ guest
        pg.click('#openLogin'); pg.wait_for_timeout(250); pg.click('#guestBtnDialog'); pg.wait_for_timeout(900); skip_ob(pg)
        check('G1 "Continue without an account" inside the panel enters guest mode and leaves nothing open or inert', not dlg_open(pg) and pg.is_visible('#appRoot') and not pg.is_visible('#authOverlay') and pg.evaluate("!document.querySelector('.rm-modal') && !document.querySelector('dialog[open]')"))
        pg.click('.nav-tabs >> text=CGPA Calculator'); pg.wait_for_timeout(400)
        check('G2 the app is interactive afterwards (clicking a navigation tab shows that page)', pg.is_visible('#page-cgpa') and not pg.is_visible('#page-dashboard'))
        pg.evaluate("leaveGuestForAuth('login')"); pg.wait_for_timeout(500)
        check('G3 a guest who chooses to sign in from inside the app sees the panel already open, in log-in mode', dlg_open(pg) and pg.inner_text('#authHeading').strip() == 'Welcome back.' and pg.is_visible('#authOverlay'))
        pg.keyboard.press('Escape')
        pg.close()
        pg = page(plain(b), errs); pg.click('#guestBtn'); pg.wait_for_timeout(900); skip_ob(pg)
        check('G4 the landing "Continue without an account" button enters the app directly', pg.is_visible('#appRoot') and not pg.is_visible('#authOverlay'))

        # ------------------------------------------------------------ account (fake Firebase)
        ctx = faked(b); pg = page(ctx, errs)
        pg.click('#openSignup'); pg.fill('#authEmail', 'ann@example.com'); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit'); pg.wait_for_timeout(1700); skip_ob(pg)
        check('A1 signing up from the panel closes it, enters the app, and nothing is left inert', not dlg_open(pg) and pg.is_visible('#appRoot') and not pg.is_visible('#authOverlay') and pg.evaluate("!document.querySelector('dialog[open]')"))
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300)
        check('A2 the app responds to clicks (Settings opened)', pg.evaluate("document.getElementById('dlModal').classList.contains('open')"))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
        pg.evaluate("showWelcomePage()"); pg.wait_for_timeout(500)
        check('W1 "Return to Welcome Page" shows the landing page with Continue and Sign Out, not Log In / Sign Up', pg.is_visible('#welcomeContinueBtn') and pg.is_visible('#welcomeSignOutBtn') and not pg.is_visible('#openLogin') and not pg.is_visible('#openSignup') and not pg.is_visible('#guestBtn'))
        check('W2 it says who is signed in', 'ann@example.com' in pg.inner_text('.lp-who'))
        check('W3 focus is on Continue to Gradacus', active(pg) == 'welcomeContinueBtn')
        if TAKE: pg.screenshot(path=str(SHOTS / 'landing-signed-in-1366.png'))
        pg.click('#welcomeContinueBtn'); pg.wait_for_timeout(500)
        check('W4 Continue returns to the app', pg.is_visible('#appRoot') and not pg.is_visible('#authOverlay'))
        pg.evaluate("showWelcomePage()"); pg.wait_for_timeout(400); pg.click('#welcomeSignOutBtn'); pg.wait_for_timeout(1200)
        check('O1 Sign Out returns to the landing page with the sign-in buttons back and no panel open', pg.is_visible('#openLogin') and pg.is_visible('#openSignup') and not dlg_open(pg) and not pg.is_visible('#welcomeContinueBtn'))
        pg.click('#openLogin'); pg.fill('#authEmail', 'ann@example.com'); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit'); pg.wait_for_timeout(1800); skip_ob(pg)
        check('O2 logging back in works from the panel', pg.is_visible('#appRoot') and not dlg_open(pg))
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(900); pg.click('#openLogin'); pg.fill('#authEmail', 'ann@example.com'); pg.fill('#authPassword', 'wrongpw1'); pg.click('#authSubmit'); pg.wait_for_timeout(900)
        check('O3 a wrong password keeps the panel open and shows the message there', dlg_open(pg) and len(pg.inner_text('#authError').strip()) > 5, pg.inner_text('#authError'))
        pg.close(); ctx.close()

        # ------------------------------------------------------------ layout at many sizes
        sizes = [(1366, 768), (1920, 1080), (1440, 900), (1280, 720), (1024, 768), (800, 600), (768, 1024), (1024, 1366), (414, 896), (390, 844), (375, 667), (360, 740), (320, 568), (844, 390), (667, 375)]
        for w, h in sizes:
            ctx = plain(b, w, h); pg = page(ctx, errs)
            g = pg.evaluate("""()=>{const r=s=>{const e=document.querySelector(s).getBoundingClientRect();return {l:e.left,t:e.top,r:e.right,b:e.bottom}};const o=document.getElementById('authOverlay');
              return {nav:r('.lp-nav'),stack:r('.lp-stack'),books:r('.lp-books'),pencil:r('.lp-pencil rect'),tag:r('.lp-tagline'),title:r('.lp-title'),
                      hs:document.documentElement.scrollWidth-innerWidth, ohs:o.scrollWidth-o.clientWidth, sh:o.scrollHeight-o.clientHeight}}""")
            port = w / h < 0.9; N, S, B, P, T = g['nav'], g['stack'], g['books'], g['pencil'], g['tag']; why = []
            if g['hs'] > 0 or g['ohs'] > 0: why.append('horizontal scroll')
            if N['l'] < 0 or N['r'] > w + 1 or N['t'] < -1: why.append('nav outside screen')
            if port and N['l'] - P['r'] < 8: why.append('nav touches pencil')
            if not port:
                if S['b'] > h + 1 or S['r'] > w + 1: why.append('guest stack outside screen')
                if S['r'] > B['l'] + 1 and S['b'] > B['t'] and S['t'] < B['b']: why.append('stack over books')
            else:
                if S['l'] < -1 or S['r'] > w + 1: why.append('stack outside width')
                if S['t'] < B['b'] + 2: why.append('stack over books')
            # reachable: in portrait the page may scroll; scroll to the bottom and require the whole stack on screen
            if port:
                pg.evaluate("document.getElementById('authOverlay').scrollTop = 1e6"); pg.wait_for_timeout(80)
                S2 = box(pg, '.lp-stack')
                if S2['b'] > h + 1 or S2['t'] < 0: why.append('stack not reachable by scrolling')
            if T['r'] > w + 1 and port: why.append('tagline clipped')
            check(f'L1 {w}x{h}: no overflow, nothing clipped or colliding, every action reachable', not why and True, why)
            if TAKE and (w, h) in [(390, 844), (768, 1024), (1920, 1080), (844, 390)]: pg.screenshot(path=str(SHOTS / f'landing-{w}x{h}.png'))
            ctx.close()
        # dialog fits short screens and phones
        for w, h in [(390, 844), (320, 568), (844, 390), (667, 375)]:
            ctx = plain(b, w, h); pg = page(ctx, errs); pg.click('#openSignup'); pg.wait_for_timeout(350)
            d = box(pg, '#authDialog'); close = box(pg, '#authClose')
            ok = d['t'] >= -1 and d['b'] <= h + 1 and d['l'] >= -1 and d['r'] <= w + 1 and close['t'] >= 0 and close['r'] <= w
            pg.evaluate("document.querySelector('#authDialog .lp-dlg').scrollTop = 1e6"); pg.wait_for_timeout(80)
            g = box(pg, '#guestBtnDialog')
            check(f'L2 {w}x{h}: the sign-in panel fits the screen, its close button is reachable, and its last button is reachable by scrolling inside it', ok and g['b'] <= h + 1 and g['t'] >= 0, (d, g))
            if TAKE and (w, h) in [(390, 844), (844, 390)]: pg.screenshot(path=str(SHOTS / f'dialog-signup-{w}x{h}.png'))
            ctx.close()
        check('E1 no page errors anywhere', not errs, errs)
        b.close()
    n = len(results); ok = sum(1 for r in results if r[1])
    print(f'\n{ok}/{n} landing browser checks passed')
    (OUT / 'output-landing.txt').write_text('\n'.join(('PASS  ' if c else 'FAIL  ') + a + ((' -- ' + d) if (d and not c) else '') for a, c, d in results) + f'\n\n{ok}/{n} landing browser checks passed\n')
    sys.exit(0 if ok == n else 1)
main()
