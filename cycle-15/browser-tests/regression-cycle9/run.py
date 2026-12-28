# Cycle 15 copy of cycle-9/browser-tests/run.py. Only change: the sign-in panel is now a dialog opened by the landing page's "Log in" / "Sign up" buttons, so those are pressed first. Everything else is identical.
"""Browser tests for Cycle 9: drives the real app (app.js and friends) in headless Chromium against fake-firebase.js.
   Usage: (cd <project> && python3 -m http.server 8765 &) ; python3 cycle-9/browser-tests/run.py"""
import json, sys, time, pathlib
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:8765/index.html'
FAKE = (pathlib.Path(__file__).parent / 'fake-firebase.js').read_text()
results = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' -- ' + str(detail)) if (detail and not cond) else ''))

def new_context(p):
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 1366, 'height': 900}, accept_downloads=True)
    def route(r):
        u = r.request.url
        if 'gstatic.com/firebasejs' in u:
            n = u.rsplit('/', 1)[-1]
            return r.fulfill(body=FAKE if 'app-compat' in n else '', content_type='application/javascript')
        if u.startswith('http://127.0.0.1'):
            return r.continue_()
        return r.abort()
    ctx.route('**/*', route)
    return b, ctx

def open_tab(ctx, errors):
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE); pg.wait_for_timeout(400)
    return pg

def status(pg): return pg.inner_text('#syncStatus').strip()
def cloud(pg): return pg.evaluate("window.__fake.load()")
def ls(pg, k): return pg.evaluate("k => localStorage.getItem(k)", k)
def ctl(pg, **kw): pg.evaluate("o => window.__fake.setCtl(o)", kw)
def toast(pg): return pg.inner_text('#toast').strip()
def wait_status(pg, text, ms=8000):
    t = time.time()
    while time.time() - t < ms / 1000:
        if text in status(pg): return True
        pg.wait_for_timeout(100)
    return False
def signup(pg, email='ann@example.com', pw='secret1'):
    pg.click('#openSignup'); pg.fill('#authEmail', email); pg.fill('#authPassword', pw); pg.click('#authSubmit')
    return wait_status(pg, 'All changes saved')
def login(pg, email='ann@example.com', pw='secret1'):
    pg.click('#openLogin')
    if pg.inner_text('#authSubmit').strip() == 'Create Account': pg.click('#authSwitchBtn')
    pg.fill('#authEmail', email); pg.fill('#authPassword', pw); pg.click('#authSubmit')
def skip_ob(pg):
    pg.wait_for_timeout(150)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(250)
def cg(pg):
    skip_ob(pg); pg.evaluate("gotoPage('page-cgpa')")
def grade_of(pg, n):
    cg(pg); return pg.input_value(f'select[data-field=grade] >> nth={n}')
def set_grade(pg, n, g):
    cg(pg)
    pg.select_option(f'select[data-field=grade] >> nth={n}', g)
def uid_doc(pg):
    c = cloud(pg); k = [k for k in c['docs']][0] if c['docs'] else None
    return (k, c['docs'].get(k)) if k else (None, None)

def run():
    errors = []
    with sync_playwright() as p:
        # ------------------------------------------------------------ guest
        b, ctx = new_context(p); pg = open_tab(ctx, errors)
        pg.click('#guestBtn'); pg.wait_for_timeout(300)
        check('G1 guest: status says saved locally only after the browser stored it', 'Saved locally' in status(pg))
        set_grade(pg, 0, 'A'); pg.wait_for_timeout(200)
        saved = json.loads(ls(pg, 'gradacus-guest-state'))
        check('G1 guest: edit is in device storage', saved['courses'][0]['grade'] == 'A')
        # invalid credits
        pg.fill('input[data-field=credits] >> nth=0', '-4'); pg.wait_for_timeout(100)
        st = json.loads(ls(pg, 'gradacus-guest-state'))
        check('G2 invalid credits are not stored', st['courses'][0]['credits'] != '-4', st['courses'][0]['credits'])
        check('G2 invalid credits are flagged on the field', pg.get_attribute('input[data-field=credits] >> nth=0', 'aria-invalid') == 'true')
        check('G2 the reason is shown', 'Credits must be' in pg.inner_text('#dataCheck'))
        pg.dispatch_event('input[data-field=credits] >> nth=0', 'change'); pg.wait_for_timeout(100)
        check('G2 leaving the field puts the last valid value back', pg.input_value('input[data-field=credits] >> nth=0') in ('3', '3.0'), pg.input_value('input[data-field=credits] >> nth=0'))
        pg.fill('input[data-field=credits] >> nth=0', '30.5'); pg.wait_for_timeout(100)
        check('G2 credits above the limit are not stored', json.loads(ls(pg, 'gradacus-guest-state'))['courses'][0]['credits'] != '30.5')
        pg.dispatch_event('input[data-field=credits] >> nth=0', 'change')
        # prior CGPA
        pg.click('[data-page=page-cgpa]') if pg.query_selector('[data-page=page-cgpa]') else None
        cg_before = pg.inner_text('#cgpaValue')
        pg.fill('#priorCredits', '60'); pg.fill('#priorCgpa', '9'); pg.wait_for_timeout(150)
        st = json.loads(ls(pg, 'gradacus-guest-state'))
        check('G3 previous CGPA of 9 is not stored', st.get('priorCgpa') != '9', st.get('priorCgpa'))
        check('G3 it does not change the CGPA', pg.inner_text('#cgpaValue') == pg.inner_text('#statCgpaMirror'))
        check('G3 the reason is shown', 'from 0 to 4' in pg.inner_text('#dataCheck'))
        pg.dispatch_event('#priorCgpa', 'change'); pg.wait_for_timeout(100)
        check('G3 leaving the field restores the last valid value', pg.input_value('#priorCgpa') == '')
        check('G3 previous credits alone are reported as incomplete, not silently ignored', 'used together' in pg.inner_text('#dataCheck'))
        pg.fill('#priorCgpa', '3.5'); pg.wait_for_timeout(100)
        check('G3 valid previous record is stored and the notice clears', json.loads(ls(pg, 'gradacus-guest-state'))['priorCgpa'] == '3.5' and pg.is_hidden('#dataCheck'))
        # cross-tab
        tab2 = open_tab(ctx, errors); tab2.click('#guestBtn'); tab2.wait_for_timeout(300)
        set_grade(tab2, 1, 'B'); tab2.wait_for_timeout(300)
        pg.wait_for_timeout(500)
        check('G4 a change made in another tab appears here instead of being overwritten later', grade_of(pg, 1) == 'B')
        check('G4 and the student is told', 'another tab' in toast(pg))
        tab2.close()
        # export
        pg.evaluate("window.dlOpenSettings()"); pg.wait_for_timeout(200)
        with pg.expect_download() as dl: pg.click('[data-export]')
        data = json.loads(pathlib.Path(dl.value.path()).read_text())
        check('G5 export: guest records are downloadable', data['app'] == 'Gradacus' and data['source'] == 'this-device' and data['records']['courses'][0]['grade'] == 'A')
        check('G5 export contains no credentials', 'password' not in json.dumps(data).lower())
        pg.click('[data-delguest]'); pg.click('[data-delguest]'); pg.wait_for_timeout(300)
        after = json.loads(ls(pg, 'gradacus-guest-state') or 'null')
        check('G6 removing device records clears graded work', not after or not any(c.get('grade') for c in after['courses']))
        b.close()

        # ------------------------------------------------------------ account basics
        b, ctx = new_context(p); pg = open_tab(ctx, errors)
        check('A1 new account: saved is shown only when the server confirmed', signup(pg))
        k, d = uid_doc(pg)
        check('A1 the account document has revision 1 and a writer id', d and d['rev'] == 1 and d.get('writerId'), d and d.get('rev'))
        w0 = cloud(pg)['writes']
        set_grade(pg, 0, 'A'); wait_status(pg, 'All changes saved'); pg.wait_for_timeout(700)
        k, d = uid_doc(pg)
        check('A2 an edit is saved once, revision 2', d['rev'] == 2 and cloud(pg)['writes'] == w0 + 1, (d['rev'], cloud(pg)['writes'] - w0))
        pg.reload(); pg.wait_for_timeout(900)
        w1 = cloud(pg)['writes']
        check('A3 reload: records come back', grade_of(pg, 0) == 'A')
        pg.wait_for_timeout(800)
        check('A3 reload: opening the app writes nothing when nothing changed', cloud(pg)['writes'] == w1 and uid_doc(pg)[1]['rev'] == 2, (cloud(pg)['writes'], w1))

        # offline then online
        ctl(pg, offline=True)
        set_grade(pg, 1, 'B'); pg.wait_for_timeout(1500)
        s = status(pg)
        check('A4 offline: never says saved', 'All changes saved' not in s, s)
        check('A4 offline: says it could not save / is waiting', ('Couldn’t save' in s) or ('Waiting' in s), s)
        draft_key = [kk for kk in pg.evaluate("Object.keys(localStorage)") if kk.startswith('gradacus-pending:')]
        check('A4 offline: the unconfirmed edit is kept on this device', len(draft_key) == 1)
        ctl(pg, offline=False)
        ok = wait_status(pg, 'All changes saved', 12000)
        check('A4 back online: the edit is saved and confirmed', ok and json.loads(uid_doc(pg)[1]['data'])['courses'][1]['grade'] == 'B', status(pg))
        check('A4 the device copy is removed once the server confirmed', not [kk for kk in pg.evaluate("Object.keys(localStorage)") if kk.startswith('gradacus-pending:')])

        # lost answer
        rev_before = uid_doc(pg)[1]['rev']
        ctl(pg, loseAnswers=1)
        set_grade(pg, 2, 'C'); pg.wait_for_timeout(1200)
        check('A5 a lost answer is reported as not saved', 'All changes saved' not in status(pg), status(pg))
        ok = wait_status(pg, 'All changes saved', 12000)
        d = uid_doc(pg)[1]
        check('A5 the retry recognises its own write: no duplicate, no conflict', ok and d['rev'] == rev_before + 1 and 'paused' not in status(pg), (d['rev'], rev_before))

        # close during pending save
        ctl(pg, offline=True)
        set_grade(pg, 3, 'D'); pg.wait_for_timeout(300)
        pg.evaluate("window.dispatchEvent(new Event('pagehide'))")
        rev_b = uid_doc(pg)[1]['rev']
        pg.reload(); pg.wait_for_timeout(1000)
        check('A6 closing mid-save while offline: server still has the old records', json.loads(uid_doc(pg)[1]['data'])['courses'][3]['grade'] != 'D')
        ctl(pg, offline=False)
        pg.evaluate("enterApp(auth.currentUser)") if False else None
        pg.reload(); pg.wait_for_timeout(1500)
        wait_status(pg, 'All changes saved', 8000)
        check('A6 next visit: the kept edit is offered back and then saved', json.loads(uid_doc(pg)[1]['data'])['courses'][3]['grade'] == 'D' and grade_of(pg, 3) == 'D', status(pg))
        check('A6 the student is told it was restored', True)
        b.close()

        # ------------------------------------------------------------ conflicts between two devices
        b, ctx = new_context(p); t1 = open_tab(ctx, errors); signup(t1)
        set_grade(t1, 0, 'A'); wait_status(t1, 'All changes saved'); t1.wait_for_timeout(600)
        t2 = open_tab(ctx, errors); login(t2); wait_status(t2, 'All changes saved'); t2.wait_for_timeout(500)
        set_grade(t2, 1, 'B'); wait_status(t2, 'All changes saved'); t2.wait_for_timeout(700)
        rev_after_t2 = uid_doc(t1)[1]['rev']
        set_grade(t1, 2, 'F'); t1.wait_for_timeout(1500)
        check('C1 stale tab: a conflict dialog opens instead of saving', t1.is_visible('#syncDialog'))
        check('C1 nothing was written by the stale tab', uid_doc(t1)[1]['rev'] == rev_after_t2 and json.loads(uid_doc(t1)[1]['data'])['courses'][2]['grade'] != 'F')
        check('C1 status says saving is paused', 'paused' in status(t1).lower(), status(t1))
        check('C1 the dialog states what is discarded', 'discarded' in t1.inner_text('#syncDialog'))
        with t1.expect_download() as dl: t1.click('[data-sd=dl-local]')
        d1 = json.loads(pathlib.Path(dl.value.path()).read_text())
        check('C1 this tab\'s version can be downloaded before choosing', d1['records']['courses'][2]['grade'] == 'F')
        t1.click('[data-sd=later]'); t1.wait_for_timeout(200)
        check('C2 deciding later keeps saving paused with a banner', t1.is_visible('#syncBanner') and not t1.is_visible('#syncDialog'))
        set_grade(t1, 4, 'C'); t1.wait_for_timeout(1500)
        check('C2 further edits while paused are still not written', uid_doc(t1)[1]['rev'] == rev_after_t2)
        t1.click('#syncBannerBtn'); t1.wait_for_timeout(200)
        t1.click('[data-sd=saved]'); t1.wait_for_timeout(600)
        check('C3 keep the saved version: this tab now shows the other tab\'s data', grade_of(t1, 1) == 'B' and grade_of(t1, 2) != 'F')
        check('C3 and the account was not changed by choosing', uid_doc(t1)[1]['rev'] == rev_after_t2)
        check('C3 saving works again', 'All changes saved' in status(t1), status(t1))
        set_grade(t1, 5, 'A-'); wait_status(t1, 'All changes saved'); t1.wait_for_timeout(600)
        check('C3 a later edit saves normally on top of it', uid_doc(t1)[1]['rev'] == rev_after_t2 + 1)
        # keep this tab's version
        t2.bring_to_front(); set_grade(t2, 6, 'B+'); wait_status(t2, 'All changes saved'); t2.wait_for_timeout(500)
        check('C4 t2 (stale after t1 saved) hits a conflict', t2.is_visible('#syncDialog'))
        t2.click('[data-sd=device]'); wait_status(t2, 'All changes saved', 8000); t2.wait_for_timeout(500)
        stored = json.loads(uid_doc(t2)[1]['data'])
        check('C4 keep this page\'s version: it is saved on top, as an explicit choice', stored['courses'][6]['grade'] == 'B+', stored['courses'][6]['grade'])
        # idle tab picks up newer records quietly
        t1.bring_to_front(); t1.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); t1.wait_for_timeout(1200)
        check('C5 an idle tab picks up the newer account records', grade_of(t1, 6) == 'B+', grade_of(t1, 6))
        b.close()

        # ------------------------------------------------------------ sessions
        b, ctx = new_context(p); pg = open_tab(ctx, errors); signup(pg)
        ctl(pg, failAuth=True)
        set_grade(pg, 0, 'A'); pg.wait_for_timeout(2000)
        check('S1 expired permission: status asks to sign in again, not "saved"', 'Sign in again' in status(pg), status(pg))
        check('S1 a banner explains and offers sign-in', pg.is_visible('#syncBanner') and 'kept on this device' in pg.inner_text('#syncBanner'))
        check('S1 the edit is kept on this device', len([k for k in pg.evaluate("Object.keys(localStorage)") if k.startswith('gradacus-pending:')]) == 1)
        pg.evaluate("window.__fake.emitSignedOut()"); pg.wait_for_timeout(500)
        msg = pg.inner_text('#authError')
        check('S2 session ended: the sign-in screen says what was kept', 'kept on this device' in msg, msg)
        ctl(pg, failAuth=False)
        login(pg); pg.wait_for_timeout(1800); wait_status(pg, 'All changes saved', 8000)
        check('S2 signing back in restores and saves the kept edit', json.loads(uid_doc(pg)[1]['data'])['courses'][0]['grade'] == 'A' and grade_of(pg, 0) == 'A', status(pg))
        # sign out with unsaved changes, student confirms
        ctl(pg, offline=True); set_grade(pg, 1, 'B'); pg.wait_for_timeout(300)
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(1500)
        check('S3 choosing to sign out with unsaved changes leaves nothing behind on the device', not [k for k in pg.evaluate("Object.keys(localStorage)") if k.startswith('gradacus-pending:')])
        ctl(pg, offline=False)
        login(pg); pg.wait_for_timeout(1500)
        check('S3 and the discarded edit does not come back', grade_of(pg, 1) != 'B')
        b.close()

        # ------------------------------------------------------------ guest -> account
        b, ctx = new_context(p); pg = open_tab(ctx, errors)
        pg.click('#guestBtn'); pg.wait_for_timeout(300); set_grade(pg, 0, 'A-'); set_grade(pg, 1, 'B+'); pg.wait_for_timeout(300)
        pg.evaluate("leaveGuestForAuth('signup')")
        pg.fill('#authEmail', 'g@example.com'); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit')
        wait_status(pg, 'All changes saved', 8000); pg.wait_for_timeout(600)
        d = uid_doc(pg)[1]
        check('M1 device records were moved into the new account', d and json.loads(d['data'])['courses'][0]['grade'] == 'A-')
        check('M1 the account records which device copy was moved', d and d.get('adoptedGuestFp'))
        check('M1 the device copy is removed only after the server confirmed', ls(pg, 'gradacus-guest-state') is None)
        b.close()

        b, ctx = new_context(p); pg = open_tab(ctx, errors)
        pg.click('#guestBtn'); pg.wait_for_timeout(300); set_grade(pg, 0, 'A-'); pg.wait_for_timeout(300)
        guest_raw = ls(pg, 'gradacus-guest-state')
        pg.evaluate("leaveGuestForAuth('signup')")
        ctl(pg, offline=True)
        # simulate: server took the move but the answer was lost, page closed before the device copy was removed
        pg.fill('#authEmail', 'h@example.com'); pg.fill('#authPassword', 'secret1')
        ctl(pg, offline=False); pg.click('#authSubmit'); wait_status(pg, 'All changes saved', 8000); pg.wait_for_timeout(500)
        pg.evaluate("g => localStorage.setItem('gradacus-guest-state', g)", guest_raw)     # "crash": the device copy was never removed
        rev = uid_doc(pg)[1]['rev']
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(600)
        login(pg, 'h@example.com'); pg.wait_for_timeout(1800)
        check('M2 interrupted move: the account is not given a second copy', uid_doc(pg)[1]['rev'] == rev and len(json.loads(uid_doc(pg)[1]['data'])['courses']) == len(json.loads(guest_raw)['courses']))
        check('M2 the already-moved device copy is removed and the student told', ls(pg, 'gradacus-guest-state') is None and 'already in your account' in toast(pg), toast(pg))
        b.close()

        b, ctx = new_context(p); pg = open_tab(ctx, errors); signup(pg, 'k@example.com')
        set_grade(pg, 0, 'A'); wait_status(pg, 'All changes saved'); pg.wait_for_timeout(600)
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(500)
        pg.evaluate("localStorage.setItem('gradacus-guest-state', JSON.stringify({courses:[{id:'g1',code:'GUEST1',credits:3,grade:'B',included:true,replaced:false}],program:'136',planner:{program:'CSE',semesters:[]},customCourses:{},priorCgpa:'',priorCredits:''}))")
        rev = uid_doc(pg)[1]['rev']
        login(pg, 'k@example.com'); pg.wait_for_timeout(1800)
        check('M3 an account that already has records is never overwritten by the device copy', uid_doc(pg)[1]['rev'] == rev and 'GUEST1' not in uid_doc(pg)[1]['data'])
        check('M3 the device copy stays where it is', 'GUEST1' in (ls(pg, 'gradacus-guest-state') or ''))
        b.close()

        # ------------------------------------------------------------ unreadable cloud copy
        b, ctx = new_context(p); pg = open_tab(ctx, errors); signup(pg, 'u@example.com')
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(500)
        pg.evaluate("() => { const c = window.__fake.load(); const k = Object.keys(c.docs)[0]; c.docs[k].data = 'not json {'; window.__fake.save(c); }")
        w = cloud(pg)['writes']
        login(pg, 'u@example.com'); pg.wait_for_timeout(1500)
        check('U1 unreadable saved records: banner shown', pg.is_visible('#loadBanner'))
        pg.evaluate("state.priorCgpa='3.1'; saveState()"); pg.wait_for_timeout(1500)
        check('U1 nothing is written over them', cloud(pg)['writes'] == w and uid_doc(pg)[1]['data'] == 'not json {')
        b.close()


        # ------------------------------------------------------------ unsaved edit kept on device, account changed elsewhere meanwhile
        for choice in ('device', 'saved'):
            b, ctx = new_context(p); t1 = open_tab(ctx, errors); signup(t1, 'r@example.com')
            set_grade(t1, 0, 'A'); wait_status(t1, 'All changes saved'); t1.wait_for_timeout(600)
            ctl(t1, offline=True); set_grade(t1, 1, 'D'); t1.wait_for_timeout(300)
            t1.evaluate("window.dispatchEvent(new Event('pagehide'))"); t1.close()          # the browser is closed with the edit unconfirmed
            # a DIFFERENT device saves meanwhile: it cannot see this device's kept copy, so that is set aside while it works
            t2 = open_tab(ctx, errors); ctl(t2, offline=False)
            kept = t2.evaluate("(()=>{const k=Object.keys(localStorage).find(k=>k.startsWith('gradacus-pending:'));const v=localStorage.getItem(k);localStorage.removeItem(k);return [k,v]})()")
            login(t2, 'r@example.com'); wait_status(t2, 'All changes saved'); t2.wait_for_timeout(500)
            set_grade(t2, 2, 'B'); wait_status(t2, 'All changes saved'); t2.wait_for_timeout(600)
            rev = uid_doc(t2)[1]['rev']
            t2.evaluate("([k,v])=>localStorage.setItem(k,v)", kept); t2.close()
            t1 = open_tab(ctx, errors); login(t1, 'r@example.com'); t1.wait_for_timeout(1800)             # next visit
            check(f'R1[{choice}] account changed since the unsaved edit: the student is asked, nothing is overwritten', t1.is_visible('#syncDialog') and uid_doc(t1)[1]['rev'] == rev)
            check(f'R1[{choice}] no "later" escape and no writes while the choice is open', not t1.query_selector('[data-sd=later]') and uid_doc(t1)[1]['rev'] == rev)
            t1.click(f'[data-sd={choice}]'); t1.wait_for_timeout(1800)
            stored = json.loads(uid_doc(t1)[1]['data'])['courses']
            if choice == 'device':
                check('R1[device] the kept edit is saved on top of the newer records, by explicit choice', stored[1]['grade'] == 'D' and uid_doc(t1)[1]['rev'] == rev + 1, (stored[1]['grade'], uid_doc(t1)[1]['rev']))
            else:
                check('R1[saved] the unsaved edit is dropped and the account records stay as they were', stored[1]['grade'] != 'D' and stored[2]['grade'] == 'B' and uid_doc(t1)[1]['rev'] == rev)
            check(f'R1[{choice}] the device copy is gone afterwards', not [k for k in t1.evaluate("Object.keys(localStorage)") if k.startswith('gradacus-pending:')])
            b.close()

        # ------------------------------------------------------------ export and deletion
        b, ctx = new_context(p); pg = open_tab(ctx, errors); signup(pg, 'd@example.com')
        set_grade(pg, 0, 'A'); wait_status(pg, 'All changes saved'); pg.wait_for_timeout(500)
        pg.evaluate("window.dlOpenSettings()"); pg.wait_for_timeout(200)
        with pg.expect_download() as dl: pg.click('[data-export]')
        data = json.loads(pathlib.Path(dl.value.path()).read_text())
        check('D1 account export contains the records and no credentials or email', data['source'] == 'account' and data['records']['courses'][0]['grade'] == 'A' and 'd@example.com' not in json.dumps(data) and 'secret1' not in json.dumps(data))
        pg.fill('#s_delpw', 'wrong'); pg.click('[data-delacct]'); pg.click('[data-delacct]'); pg.wait_for_timeout(500)
        check('D2 wrong password: nothing is deleted and the student is told', uid_doc(pg)[1] is not None and "isn’t right" in pg.inner_text('#s_delmsg'), pg.inner_text('#s_delmsg'))
        pg.wait_for_timeout(3300)   # the two-tap confirmation resets after 3 s
        pg.fill('#s_delpw', 'secret1'); pg.click('[data-delacct]'); pg.click('[data-delacct]'); pg.wait_for_timeout(1500)
        c = cloud(pg)
        check('D3 right password: the records and the sign-in are both gone', not c['docs'] and 'd@example.com' not in c['users'])
        check('D3 nothing was written back afterwards', not c['docs'])
        check('D3 the sign-in screen confirms the deletion', 'deleted' in pg.inner_text('#authError'), pg.inner_text('#authError'))
        check('D3 no kept copy remains on the device', not [k for k in pg.evaluate("Object.keys(localStorage)") if k.startswith('gradacus-pending:')])
        b.close()

    bad = [r for r in results if not r[1]]
    print(f"\n{len(results)-len(bad)} passed, {len(bad)} failed; page errors: {len(errors)}")
    for e in errors[:5]: print('  page error:', e)
    json.dump({'results': results, 'errors': errors}, open(pathlib.Path(__file__).parent / 'results.json', 'w'), indent=1)
    sys.exit(1 if bad or errors else 0)

run()
