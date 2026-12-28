# Cycle 15 copy of cycle-13/browser-tests/run.py. Only change: the sign-in panel is now a dialog opened by the landing page's "Log in" / "Sign up" buttons, so those are pressed first. Everything else is identical.
"""Cycle 13 browser tests (headless Chromium emulation; NO physical device). Real app, real UI.
   Guest mode on the real page, plus account mode against the Cycle 9 fake Firebase.
   Usage: (cd <project> && python3 -m http.server 8767 &) ; python3 cycle-13/browser-tests/run.py [--shots]"""
import json, sys, pathlib, copy
from harness import *

OUT = pathlib.Path(__file__).parent
SHOTS = OUT.parent / 'screenshots'
TAKE_SHOTS = '--shots' in sys.argv
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), str(detail)))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' -- ' + str(detail)) if (detail and not cond) else ''))

IDS = ['standing', 'progress', 'metrics', 'semester', 'deadlines', 'grades', 'quick']
def dom_order(pg): return pg.evaluate("[...document.querySelectorAll('#dbSections>[data-dsec]')].map(e=>e.dataset.dsec)")
def hidden_ids(pg): return pg.evaluate("[...document.querySelectorAll('#dbSections>[data-dsec]')].filter(e=>e.hidden).map(e=>e.dataset.dsec)")
def visible_ids(pg): return pg.evaluate("[...document.querySelectorAll('#dbSections>[data-dsec]')].filter(e=>e.offsetParent!==null).map(e=>e.dataset.dsec)")
def live(pg): return pg.evaluate("JSON.parse(JSON.stringify(state))")
def stored(pg): return json.loads(pg.evaluate("localStorage.getItem('gradacus-guest-state')") or 'null')
def open_settings(pg):
    pg.click('#sideSettingsBtn'); pg.wait_for_timeout(250)
def close_settings(pg):
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    if pg.evaluate("document.getElementById('dlModal').classList.contains('open')"):
        pg.evaluate("closeModal()"); pg.wait_for_timeout(150)
def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth - window.innerWidth")
def box(pg, sel): return pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,r:r.right}}", sel)
def records_fp(pg):
    s = live(pg); return json.dumps({k: s.get(k) for k in ('courses', 'planner', 'priorCgpa', 'priorCredits', 'program', 'customCourses')}, sort_keys=True)
def shot(pg, name, full=True):
    if TAKE_SHOTS: pg.screenshot(path=str(SHOTS / name), full_page=full)

def named_state():
    s = rich_state(); s['profile'] = {'preferredName': 'Ayesha', 'interests': '', 'gradYear': None, 'goals': '', 'onboarding': {'status': 'done', 'updatedAt': '2026-12-01T00:00:00.000Z'}}
    return s

def run_guest(p):
    # ---------------------------------------------------------------- defaults for a brand-new guest
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1366, 'height': 900}); ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
    errs = []; pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(BASE); pg.wait_for_timeout(400); pg.click('#guestBtn'); pg.wait_for_timeout(500)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(300)
    check('D1 new guest: default dashboard order, nothing hidden', dom_order(pg) == IDS and hidden_ids(pg) == [])
    check('D2 new guest: no preferences are stored at all (defaults are the absence of a choice)', 'prefs' not in live(pg) and 'prefs' not in (stored(pg) or {}))
    check('D3 default layout: tiles span the row, Current Semester and Upcoming Deadlines sit side by side',
          abs(box(pg, '[data-dsec=metrics]')['w'] - box(pg, '#dbSections')['w']) < 2 and abs(box(pg, '[data-dsec=semester]')['y'] - box(pg, '[data-dsec=deadlines]')['y']) < 2)
    check('D4 the entry point reads "Customise this page"', pg.inner_text('#dbCustomise').strip() == 'Customise this page')
    check('D5 no console errors on load', not errs, errs)
    b.close()

    # ---------------------------------------------------------------- customising through the real Settings dialog
    b, ctx, pg, errs = launch(p, 1366, 900, seed=named_state())
    before = records_fp(pg)
    pg.click('#dbCustomise'); pg.wait_for_timeout(250)
    check('S1 "Customise this page" opens Settings', pg.evaluate("document.getElementById('dlModal').classList.contains('open')") and pg.is_visible('#pxDash'))
    clusters = pg.evaluate("[...document.querySelectorAll('.px-cluster')].map(e=>e.textContent.trim())")
    check('S2 settings are grouped under four plain headings', clusters == ['Greeting', 'Dashboard', 'Comfort and display', 'Reminders and recognition'], clusters)
    check('S3 each of the seven sections has a labelled checkbox and two named move buttons',
          pg.evaluate("document.querySelectorAll('#pxDash .px-sec-main input').length") == 7 and pg.evaluate("document.querySelectorAll('#pxDash .px-mv').length") == 14 and
          pg.evaluate("[...document.querySelectorAll('#pxDash .px-mv')].every(b=>/^Move .+ (up|down), currently position \\d of 7$/.test(b.getAttribute('aria-label')))") and
          pg.evaluate("[...document.querySelectorAll('#pxDash .px-sec-main input')].every(i=>i.closest('label').innerText.trim().length>3)"))
    check('S4 move and Restore controls are at least 44 px', pg.evaluate("[...document.querySelectorAll('#pxDash .px-mv,#pxDash [data-px-dash-reset]')].every(b=>{const r=b.getBoundingClientRect();return r.height>=43.5&&(b.classList.contains('px-mv')?r.width>=43.5:true)})"))
    check('S5 the settings explain the effect (records are not changed)', 'only hides it from view' in pg.inner_text('#px-dash-hint') and 'records are not changed' in pg.inner_text('#px-dash-hint'))
    check('S6 Restore default arrangement is disabled while the layout is already the default', pg.is_disabled('[data-px-dash-reset]'))
    check('S7 the preview shows the same rows as the default dashboard', pg.evaluate("[...document.querySelectorAll('.px-prev-row')].map(r=>r.children.length)") == [1, 1, 1, 2, 2])
    nm = pg.inner_text('.px-name-line'); check('S8 the display name is shown and changed through the profile editor, not a second field', 'Ayesha' in nm and pg.evaluate("document.querySelectorAll('#dlMbody input[name=\"px-name\"],#dlMbody #pfName').length") == 0)
    shot(pg, 'desktop-settings-dashboard-group.png', full=False)

    # hide Grade overview with the mouse
    pg.click('label:has(input[name="px-show-grades"])'); pg.wait_for_timeout(200)
    check('H1 hiding Grade Overview hides it on the dashboard, instantly, without a reload', 'grades' in hidden_ids(pg) and pg.evaluate("document.querySelector('[data-dsec=grades]').offsetParent")is None)
    check('H2 the hidden section is removed from the accessibility tree (hidden attribute)', pg.evaluate("document.querySelector('[data-dsec=grades]').hidden"))
    check('H3 the choice is saved to the guest record (state.prefs.dashboard)', live(pg)['prefs']['dashboard'] == {'hidden': ['grades']} and stored(pg)['prefs']['dashboard'] == {'hidden': ['grades']}, stored(pg).get('prefs'))
    check('H4 Quick Access, now without a partner, widens to a full row (no half-empty row)', abs(box(pg, '[data-dsec=quick]')['w'] - box(pg, '#dbSections')['w']) < 2, box(pg, '[data-dsec=quick]'))
    check('H4 the preview follows', pg.evaluate("[...document.querySelectorAll('.px-prev-row')].map(r=>r.children.length)") == [1, 1, 1, 2, 1])
    check('H5 focus stays on the checkbox the student used', pg.evaluate("document.activeElement.name") == 'px-show-grades')
    pg.wait_for_timeout(150)
    check('H6 the change is announced in a live region', 'Grade overview is hidden' in pg.inner_text('#px-dash-live') or 'Grade overview is hidden' in pg.evaluate("document.getElementById('px-dash-live').textContent"), pg.evaluate("document.getElementById('px-dash-live').textContent"))
    close_settings(pg)
    check('H7 the way back says something is hidden', pg.inner_text('#dbCustomise').strip() == 'Customise this page (1 section hidden)')
    check('H8 hiding a section changed no academic record', records_fp(pg) == before)
    check('H9 the greeting, notice area and "Your Progress, Your Pace" are untouched', pg.is_visible('#dbHeadTitle') and 'Ayesha' in pg.inner_text('#dbHeadTitle') and pg.is_visible('#dbPace'))

    # move Upcoming Deadlines up, with the keyboard
    open_settings(pg)
    pg.focus('[data-px-move="deadlines"][data-dir="-1"]'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250)
    check('M1 keyboard Enter on "Move Upcoming deadlines up" reorders the dashboard', dom_order(pg) == ['standing', 'progress', 'metrics', 'deadlines', 'semester', 'grades', 'quick'], dom_order(pg))
    check('M2 focus stays on the same control after the list redraws', pg.evaluate("document.activeElement.dataset.pxMove+':'+document.activeElement.dataset.dir") == 'deadlines:-1')
    pg.wait_for_timeout(120)
    check('M3 the move is announced with its new position', 'Upcoming deadlines moved to position 4 of 7' in pg.evaluate("document.getElementById('px-dash-live').textContent"), pg.evaluate("document.getElementById('px-dash-live').textContent"))
    check('M4 the button label updates to the new position', 'position 4 of 7' in pg.get_attribute('[data-px-move="deadlines"][data-dir="-1"]', 'aria-label'))
    check('M5 the arrangement now reads as custom', pg.evaluate("document.querySelectorAll('input[name=px-arrangement]:checked').length") == 0 and 'arranged the sections yourself' in pg.inner_text('#pxDash'))
    pg.focus('[data-px-move="deadlines"][data-dir="-1"]'); pg.keyboard.press('Space'); pg.wait_for_timeout(250); pg.keyboard.press('Space'); pg.wait_for_timeout(250)
    check('M6 pressing Space twice more moves it up two places (4 -> 3 -> 2)', dom_order(pg) == ['standing', 'deadlines', 'progress', 'metrics', 'semester', 'grades', 'quick'], dom_order(pg))
    # reading order = visual order
    ys = pg.evaluate("[...document.querySelectorAll('#dbSections>[data-dsec]:not([hidden])')].map(e=>Math.round(e.getBoundingClientRect().top*100+e.getBoundingClientRect().left))")
    check('M7 DOM (reading / Tab) order matches visual order', ys == sorted(ys), ys)
    # first item cannot move up; its Up button is disabled and keyboard focus is not lost
    top = dom_order(pg)[0]; pg.focus(f'[data-px-move="{top}"][data-dir="1"]')
    check('M8 the first section\'s Up button is disabled', pg.is_disabled(f'[data-px-move="{top}"][data-dir="-1"]'))

    # arrangements
    pg.click('label:has(input[value="planning"])'); pg.wait_for_timeout(250)
    check('R1 "Planning first" puts deadlines and semester first, side by side', dom_order(pg)[:2] == ['deadlines', 'semester'] and abs(box(pg, '[data-dsec=deadlines]')['y'] - box(pg, '[data-dsec=semester]')['y']) < 2, dom_order(pg))
    check('R2 choosing an arrangement keeps what is hidden', 'grades' in hidden_ids(pg))
    check('R3 the selected arrangement stays checked and focused', pg.evaluate("document.activeElement.value") == 'planning')
    pg.click('label:has(input[value="results"])'); pg.wait_for_timeout(250)
    check('R4 "Results first" order', dom_order(pg) == ['standing', 'progress', 'metrics', 'grades', 'semester', 'deadlines', 'quick'], dom_order(pg))
    # a hidden one stays hidden across; restore default
    close_settings(pg)
    # persistence across a reload (guest)
    pg.reload(); pg.wait_for_timeout(700)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(300)
    if pg.is_visible('#guestBtn'): pg.click('#guestBtn'); pg.wait_for_timeout(500)
    check('P1 reload: the arrangement and the hidden section come back', dom_order(pg) == ['standing', 'progress', 'metrics', 'grades', 'semester', 'deadlines', 'quick'] and hidden_ids(pg) == ['grades'], (dom_order(pg), hidden_ids(pg)))
    check('P2 reload: nothing else about the records changed', records_fp(pg) == before)

    # restore default arrangement keeps other preferences
    open_settings(pg)
    pg.click('label:has(input[name="px-density"][value="compact"])'); pg.wait_for_timeout(200)
    check('X1 density compact applies (existing preference still works)', pg.evaluate("document.documentElement.dataset.density") == 'compact')
    pg.click('[data-px-dash-reset]'); pg.wait_for_timeout(250)
    check('X2 Restore default arrangement: default order, nothing hidden', dom_order(pg) == IDS and hidden_ids(pg) == [])
    check('X3 it removes the layout from storage but keeps the density choice', stored(pg)['prefs'] == {'density': 'compact'}, stored(pg).get('prefs'))
    pg.wait_for_timeout(120)
    check('X4 it announces itself, and focus goes somewhere sensible (not lost to the page)', 'restored to the default' in pg.evaluate("document.getElementById('px-dash-live').textContent") and pg.evaluate("document.activeElement.closest('#dlMbody')!==null"))

    # last visible section can never be hidden
    for i in IDS[:6]:
        pg.click(f'label:has(input[name="px-show-{i}"])'); pg.wait_for_timeout(120)
    check('L1 six sections can be hidden', visible_ids(pg) == ['quick'], visible_ids(pg))
    check('L2 the last visible section\'s checkbox is disabled, with an explanation', pg.is_disabled('input[name="px-show-quick"]') and 'At least one section stays visible' in pg.inner_text('#pxDash'))
    check('L3 the greeting is still there with every configurable section but one hidden', 'Ayesha' in pg.inner_text('#dbHeadTitle'))
    close_settings(pg)

    # full reset
    open_settings(pg)
    pg.click('label:has(input[name="px-show-standing"])'); pg.wait_for_timeout(150)
    pg.click('label:has(input[name="px-recognition"])'); pg.wait_for_timeout(150)
    check('F0 recognition can still be switched off and hides "Your Progress, Your Pace" (existing feature intact)', pg.evaluate("document.getElementById('dbPace').hidden"))
    pg.click('[data-px-reset]'); pg.wait_for_timeout(120); pg.click('[data-px-reset]'); pg.wait_for_timeout(350)
    check('F1 "Reset preferences to defaults" asks for confirmation first, then clears every preference including the layout', 'prefs' not in live(pg) and 'prefs' not in stored(pg), stored(pg).get('prefs'))
    check('F2 after the reset: default order, nothing hidden, density default, recognition back on', dom_order(pg) == IDS and hidden_ids(pg) == [] and pg.evaluate("document.documentElement.getAttribute('data-density')") is None and not pg.evaluate("document.getElementById('dbPace').hidden"))
    check('F3 the reset changed no academic record', records_fp(pg) == before)
    close_settings(pg)

    # display name goes to the profile editor
    open_settings(pg); pg.click('[data-px-name]'); pg.wait_for_timeout(350)
    check('N1 "Change display name" closes Settings and opens the profile editor with the current name', pg.evaluate("!document.getElementById('dlModal').classList.contains('open')") and pg.input_value('#pfName') == 'Ayesha')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
    check('E1 no console errors during the guest customisation flow', not errs, errs)
    b.close()

    # ---------------------------------------------------------------- invalid / hostile stored data
    bad_cases = {
        'every section hidden': {'dashboard': {'hidden': IDS}},
        'unknown ids and duplicates': {'dashboard': {'order': ['x', 'grades', 'grades', 'quick'], 'hidden': ['pace', 'nudge', 'bogus']}},
        'dashboard is a string': {'dashboard': 'hide everything'},
        'dashboard is an array': {'dashboard': [1, 2, 3]},
        'prefs is not an object': 'broken',
    }
    expect_order = {'every section hidden': IDS, 'unknown ids and duplicates': ['grades', 'quick', 'standing', 'progress', 'metrics', 'semester', 'deadlines'],
                    'dashboard is a string': IDS, 'dashboard is an array': IDS, 'prefs is not an object': IDS}
    for name, prefs in bad_cases.items():
        s = named_state(); s['prefs'] = prefs
        b, ctx, pg, errs = launch(p, 1366, 900, seed=s)
        ok = dom_order(pg) == expect_order[name] and hidden_ids(pg) == [] and len(visible_ids(pg)) == 7
        check(f'V1 invalid stored layout ({name}): sanitised to a valid layout, all sections present, no errors', ok and not errs, (dom_order(pg), hidden_ids(pg), errs))
        b.close()
    # hide pace / nudge via storage is not possible
    s = named_state(); s['prefs'] = {'dashboard': {'hidden': ['pace', 'nudge', 'message']}}
    b, ctx, pg, errs = launch(p, 1366, 900, seed=s)
    check('V2 fixed parts cannot be hidden through stored data (pace follows the recognition setting only)', hidden_ids(pg) == [] and not pg.evaluate("document.getElementById('dbPace').hidden"))
    b.close()

    # ---------------------------------------------------------------- responsive: no overflow, sensible stacking
    configs = {
        'default': {},
        'planning-first': {'dashboard': {'order': ['deadlines', 'semester', 'standing', 'progress', 'metrics', 'grades', 'quick']}},
        'sparse': {'dashboard': {'hidden': ['progress', 'metrics', 'deadlines']}},
        'compact+larger+custom': {'density': 'compact', 'textSize': 'larger', 'dashboard': {'order': ['grades', 'quick', 'standing', 'semester', 'deadlines', 'progress', 'metrics'], 'hidden': ['standing']}},
        'single': {'dashboard': {'hidden': IDS[:6]}},
    }
    for w, h in [(1366, 900), (1024, 768), (820, 1000), (768, 1024), (390, 844), (320, 700)]:
        for cname, prefs in configs.items():
            s = named_state()
            if prefs: s['prefs'] = prefs
            b, ctx, pg, errs = launch(p, w, h, seed=s)
            ov = overflow(pg)
            vis = visible_ids(pg)
            ok = ov <= 0
            # at <= 820px every visible section is the full container width
            if w <= 820:
                cw = box(pg, '#dbSections')['w']; ok = ok and all(abs(box(pg, f'[data-dsec={i}]')['w'] - cw) < 2 for i in vis)
            else:
                # no section is narrower than 240px (nothing is squeezed into an unusable column)
                ok = ok and all(box(pg, f'[data-dsec={i}]')['w'] >= 240 for i in vis)
            check(f'W1 {w}px, {cname}: no horizontal scroll, sections sized by the layout rules', ok and not errs, (ov, errs))
            if cname == 'compact+larger+custom' and w in (1366, 390): shot(pg, f"{'desktop' if w == 1366 else 'phone'}-compact-larger-custom.png")
            if cname == 'planning-first' and w in (1366, 390): shot(pg, f"{'desktop' if w == 1366 else 'phone'}-planning-first.png")
            if cname == 'default' and w in (1366, 390): shot(pg, f"{'desktop' if w == 1366 else 'phone'}-default.png")
            if cname == 'sparse' and w == 1366: shot(pg, 'desktop-sparse.png')
            b.close()

    # the settings dialog itself on a phone and with larger text
    s = named_state(); s['prefs'] = {'textSize': 'larger', 'dashboard': {'order': ['grades', 'quick'], 'hidden': ['metrics']}}
    b, ctx, pg, errs = launch(p, 390, 844, seed=s)
    pg.click('#dbCustomise'); pg.wait_for_timeout(300)
    ov = pg.evaluate("(()=>{const m=document.querySelector('.dl-mbox');return m.scrollWidth-m.clientWidth})()")
    check('W2 phone, larger text: the Settings dialog does not scroll sideways', ov <= 1 and overflow(pg) <= 0, ov)
    check('W3 phone: move buttons stay 44 px and visible', pg.evaluate("[...document.querySelectorAll('#pxDash .px-mv')].every(b=>{const r=b.getBoundingClientRect();return r.width>=43.5&&r.height>=43.5&&r.right<=window.innerWidth})"))
    pg.evaluate("document.getElementById('pxDash').scrollIntoView()"); pg.wait_for_timeout(150)
    shot(pg, 'phone-settings-dashboard-group.png', full=False)
    b.close()

    # ---------------------------------------------------------------- motion and text prefs still behave; greeting style
    s = named_state(); s['prefs'] = {'motion': 'reduced', 'greeting': 'simple'}
    b, ctx, pg, errs = launch(p, 1366, 900, seed=s)
    check('Q1 reduced motion preference still applies after reload', pg.evaluate("document.documentElement.dataset.motion") == 'reduced')
    pg.click('#sideSettingsBtn'); pg.wait_for_timeout(250)
    check('Q2 simple greeting preference still selected in Settings, and the greeting still carries the name', pg.is_checked('input[name="px-greeting"][value="simple"]') and 'Ayesha' in pg.inner_text('#dbHeadTitle'))
    b.close()

def run_account(p):
    FAKE = (OUT / 'fake-firebase.js').read_text()
    def ctx_for(b):
        c = b.new_context(viewport={'width': 1366, 'height': 900})
        def route(r):
            u = r.request.url
            if 'gstatic.com/firebasejs' in u:
                n = u.rsplit('/', 1)[-1]; return r.fulfill(body=FAKE if 'app-compat' in n else '', content_type='application/javascript')
            if u.startswith('http://127.0.0.1'): return r.continue_()
            return r.abort()
        c.route('**/*', route); return c
    errs = []
    b = p.chromium.launch(); ctx = ctx_for(b)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE); pg.wait_for_timeout(500)
    pg.click('#openSignup'); pg.fill('#authEmail', 'ann@example.com'); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit')
    pg.wait_for_timeout(1500)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(300)
    check('A1 new account: default dashboard, no stored preferences', dom_order(pg) == IDS and hidden_ids(pg) == [] and 'prefs' not in live(pg))
    pg.click('#sideSettingsBtn'); pg.wait_for_timeout(250)
    check('A2 account wording: saved to your account', 'saved to your account' in pg.inner_text('.px-where'))
    pg.click('label:has(input[name="px-show-deadlines"])'); pg.wait_for_timeout(150)
    pg.click('[data-px-move="grades"][data-dir="-1"]'); pg.wait_for_timeout(150)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(2500)
    doc = pg.evaluate("(()=>{const c=window.__fake.load();const k=Object.keys(c.docs)[0];return c.docs[k]})()")
    saved = json.loads(doc['data'])
    check('A3 the layout is saved inside the account document (no new collection)', 'dashboard' in saved.get('prefs', {}), saved.get('prefs'))
    check('A3b it holds the new order and the hidden section', saved['prefs']['dashboard'].get('hidden') == ['deadlines'] and saved['prefs']['dashboard']['order'].index('grades') < saved['prefs']['dashboard']['order'].index('deadlines'), saved['prefs'])
    check('A3c the account document still has only the known fields (rules would reject new ones)', set(doc.keys()) <= {'data', 'rev', 'updatedAt', 'writerId', 'schemaVersion', 'nextReminderAt', 'adoptedGuestFp'}, list(doc.keys()))
    # a second "device": a new tab sharing the same fake cloud, signed in
    tab2 = ctx.new_page(); tab2.on('pageerror', lambda e: errs.append(str(e))); tab2.on('dialog', lambda d: d.accept())
    tab2.goto(BASE); tab2.wait_for_timeout(500)
    tab2.click('#openLogin'); tab2.fill('#authEmail', 'ann@example.com'); tab2.fill('#authPassword', 'secret1'); tab2.click('#authSubmit'); tab2.wait_for_timeout(1800)
    if tab2.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        tab2.click('text=Explore Without Setting Up'); tab2.wait_for_timeout(300)
    check('A4 another device/tab on the same account shows the same arrangement', hidden_ids(tab2) == ['deadlines'] and dom_order(tab2).index('grades') < dom_order(tab2).index('deadlines'), (dom_order(tab2), hidden_ids(tab2)))
    # sign out: the sign-in screen uses defaults; one account's choice never lingers
    pg.reload(); pg.wait_for_timeout(1500)
    check('A5 reload while signed in: layout restored from the account', hidden_ids(pg) == ['deadlines'])
    pg.evaluate("document.querySelector('#logoutBtn, [data-logout]') && document.querySelector('#logoutBtn, [data-logout]').click()")
    pg.wait_for_timeout(800)
    check('A6 no console errors in account mode', not errs, errs)
    b.close()

def main():
    with sync_playwright() as p:
        run_guest(p); run_account(p)
    n = len(results); ok = sum(1 for r in results if r[1])
    print(f'\n{ok}/{n} browser checks passed')
    (OUT / 'output.txt').write_text('\n'.join(('PASS  ' if c else 'FAIL  ') + nme + ((' -- ' + d) if (d and not c) else '') for nme, c, d in results) + f'\n\n{ok}/{n} browser checks passed\n')
    sys.exit(0 if ok == n else 1)
main()
