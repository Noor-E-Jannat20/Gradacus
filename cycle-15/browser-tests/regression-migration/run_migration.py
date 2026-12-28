# Cycle 15 copy of cycle-14/browser-tests/run_migration.py. Only change: the sign-in panel is now a dialog opened by the landing page's "Log in" / "Sign up" buttons, so those are pressed first. Everything else is identical.
"""Cycle 14: guest-to-account review and import, in a real browser (headless Chromium emulation, fake Firebase from Cycle 9).
   Run with the project served on port 8767:  python3 cycle-14/browser-tests/run_migration.py [--shots]"""
import json, sys, pathlib
from harness import *
OUT = pathlib.Path(__file__).parent; SHOTS = OUT.parent / 'screenshots'
TAKE = '--shots' in sys.argv
results = []
def check(n, c, d=''):
    results.append((n, bool(c), str(d))); print(('PASS  ' if c else 'FAIL  ') + n + ((' -- ' + str(d)) if (d and not c) else ''))

FAKE = (OUT / 'fake-firebase.js').read_text()
def row(i, code, grade, credits=3, **kw):
    r = {'id': i, 'code': code, 'credits': credits, 'grade': grade, 'included': True, 'replaced': False, 'repeatOf': None}; r.update(kw); return r
ACCOUNT_COURSES = [row('a1', 'CSE110', 'A'), row('a2', 'MAT110', 'B'), row('a3', 'ENG101', 'B+')]
DEVICE_COURSES = [row('d1', 'cse 110', 'A'), row('d2', 'MAT110', 'A-'), row('d3', 'PHY111', 'B'), row('d4', 'CSE220', 'C+')]
def device_state():
    s = rich_state(); s['courses'] = DEVICE_COURSES
    s['priorCgpa'] = '2.9'; s['priorCredits'] = '12'; return s

def ctx_for(b):
    c = b.new_context(viewport={'width': 1280, 'height': 900})
    def route(r):
        u = r.request.url
        if 'gstatic.com/firebasejs' in u:
            n = u.rsplit('/', 1)[-1]; return r.fulfill(body=FAKE if 'app-compat' in n else '', content_type='application/javascript')
        return r.continue_() if u.startswith('http://127.0.0.1') else r.abort()
    c.route('**/*', route); return c

def skip_onboarding(pg):
    pg.wait_for_timeout(300)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(250)

def signup(pg, email='ann@example.com'):
    pg.click('#openSignup'); pg.fill('#authEmail', email); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit'); pg.wait_for_timeout(1500); skip_onboarding(pg)
def login(pg, email='ann@example.com'):
    pg.click('#openLogin'); pg.fill('#authEmail', email); pg.fill('#authPassword', 'secret1'); pg.click('#authSubmit'); pg.wait_for_timeout(1800)
def cloud_state(pg):
    c = pg.evaluate("window.__fake.load()"); k = [x for x in c['docs']][0]; return json.loads(c['docs'][k]['data']), c['docs'][k]
def dialog_open(pg): return pg.evaluate("!!document.querySelector('.rm-modal .mig-sum')")
def txt(pg): return pg.inner_text('.rm-modal') if pg.evaluate("!!document.querySelector('.rm-modal')") else ''
def prepare_account_with_records(pg, errs):
    """Sign up, give the account its own records, save, sign out, then leave a guest copy on the device."""
    pg.goto(BASE); pg.wait_for_timeout(500); signup(pg)
    pg.evaluate("(c) => { state.courses = c; saveState(); }", ACCOUNT_COURSES); pg.wait_for_timeout(1800)
    pg.evaluate("signOutUser()"); pg.wait_for_timeout(900)
    pg.evaluate("(s) => localStorage.setItem('gradacus-guest-state', JSON.stringify(s))", device_state())

def main():
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = ctx_for(b); errs = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        prepare_account_with_records(pg, errs)
        guest_raw = pg.evaluate("localStorage.getItem('gradacus-guest-state')")
        cloud0, doc0 = cloud_state(pg)
        check('B0 setup: the account holds its own 3 courses and a different guest copy exists on the device', len(cloud0['courses']) == 3 and guest_raw)

        # ---- sign in: the review opens by itself, once
        pg.reload(); pg.wait_for_timeout(600); login(pg); pg.wait_for_timeout(1200)
        check('M1 signing in to an account that has records opens the review dialog', dialog_open(pg))
        t = txt(pg)
        check('M2 the dialog says nothing has been changed', 'Nothing has been changed' in t)
        check('M3 it shows a summary of both sides (3 vs 4 course records, previous CGPA)', pg.evaluate("[...document.querySelectorAll('.mig-sum tbody tr')].map(r=>[...r.children].map(c=>c.textContent.trim()))")[0] == ['Course records', '3', '4'] and '2.9 / 12 cr' in t)
        check('M4 new courses are listed and pre-selected, the differing one is not replaced by default',
              pg.evaluate("[...document.querySelectorAll('input[name=mig-new]')].map(i=>[i.value,i.checked])") == [['PHY111', True], ['CSE220', True]]
              and pg.is_checked('input[name="mig-d-MAT110"][value="keep"]'))
        check('M5 an identical course is recognised across spacing/case and listed as already in the account', 'Already in your account (1)' in t and 'CSE110' in pg.inner_text('.mig-same') + pg.evaluate("document.querySelector('.mig-same').textContent"))
        check('M6 what cannot be imported is named, not silently dropped', 'Not part of this import' in t and 'Your roadmap plan' in t and 'Your previous CGPA and credits' in t)
        check('M7 the dialog is a labelled modal and focus is inside it', pg.evaluate("document.querySelector('.rm-mbox').getAttribute('role')=='dialog' && document.querySelector('.rm-mbox').contains(document.activeElement)"))
        if TAKE: pg.screenshot(path=str(SHOTS / 'migration-1-review.png'))
        check('M8 nothing changed yet: cloud account and guest copy are exactly as before', cloud_state(pg)[0]['courses'] == cloud0['courses'] and pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw)

        # ---- Escape = "not now": remembered, not repeated
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        check('M9 Escape closes it without changing anything', not dialog_open(pg) and cloud_state(pg)[0]['courses'] == cloud0['courses'])
        pg.evaluate("signOutUser()"); pg.wait_for_timeout(800); pg.reload(); pg.wait_for_timeout(500); login(pg); pg.wait_for_timeout(1400)
        check('M10 it does not open again by itself for the same device copy', not dialog_open(pg))
        check('M11 the device copy was left alone', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw)

        # ---- via Settings: review, choose, confirm
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300)
        check('S1 Settings → Your data offers the review', 'Records saved on this device' in pg.inner_text('.px-data') and pg.is_visible('[data-mig-open]'))
        pg.click('[data-mig-open]'); pg.wait_for_timeout(500)
        check('S2 the Settings dialog closes and the review opens', dialog_open(pg) and not pg.evaluate("document.getElementById('dlModal').classList.contains('open')"))
        pg.uncheck('input[name="mig-new"][value="CSE220"]')                      # take only PHY111
        pg.check('input[name="mig-d-MAT110"][value="replace"]')                  # and explicitly use the device's MAT110
        pg.click('[data-mig="review"]'); pg.wait_for_timeout(300)
        t = txt(pg)
        check('C1 confirm step lists the exact changes', 'PHY111' in t and 'CSE220' not in t and "account's 3 cr · B becomes 3 cr · A-" in t, t[:400])
        check('C2 it says a recovery copy is kept and the device copy is not changed', 'recovery copy' in t and 'not changed' in t)
        check('C3 still nothing written to the account', cloud_state(pg)[0]['courses'] == cloud0['courses'])
        if TAKE: pg.screenshot(path=str(SHOTS / 'migration-2-confirm.png'))
        pg.click('[data-mig="back"]'); pg.wait_for_timeout(250)
        check('C4 Back keeps the choices', not pg.is_checked('input[name="mig-new"][value="CSE220"]') and pg.is_checked('input[name="mig-d-MAT110"][value="replace"]'))
        pg.click('[data-mig="review"]'); pg.wait_for_timeout(250)

        # ---- apply while the server is refusing writes (interrupted), then recover
        pg.click('[data-mig="apply"]'); pg.wait_for_timeout(2500)
        cs, doc = cloud_state(pg)
        codes = sorted(c['code'] for c in cs['courses'])
        check('A1 after confirming, the account holds the imported course and the replaced one', 'PHY111' in codes and codes.count('MAT110') == 1 and [c['grade'] for c in cs['courses'] if c['code'] == 'MAT110'] == ['A-'], codes)
        check('A2 the account\'s other records are untouched', [c for c in cs['courses'] if c['code'] in ('CSE110', 'ENG101')] == [c for c in cloud0['courses'] if c['code'] in ('CSE110', 'ENG101')])
        check('A3 the course that was not selected was not imported', 'CSE220' not in codes)
        check('A4 the saved document still has only the known fields and a bumped revision', set(doc.keys()) <= {'data', 'rev', 'updatedAt', 'writerId', 'schemaVersion', 'nextReminderAt', 'adoptedGuestFp'} and doc['rev'] > doc0['rev'], list(doc.keys()))
        check('A5 the result says it was saved', 'Saved to your account' in txt(pg), txt(pg)[:200])
        check('A6 the device copy is byte-for-byte unchanged', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw)
        uid = pg.evaluate("currentUser.uid")
        rec = pg.evaluate("(u)=>JSON.parse(localStorage.getItem('gradacus-premigration:'+u)||'null')", uid)
        check('A7 a recovery copy of the account records from before the import is kept', rec and json.loads(rec['json'])['courses'] == cloud0['courses'])
        check('A8 the import is recorded for this device copy', pg.evaluate("(u)=>!!JSON.parse(localStorage.getItem('gradacus-migration:'+u)||'{}').importedFp", uid))
        check('A9 the dashboard/records on screen already show the change', pg.evaluate("state.courses.some(c=>c.code==='PHY111')"))
        if TAKE: pg.screenshot(path=str(SHOTS / 'migration-3-result.png'))

        # download before-import copy
        with pg.expect_download() as dl: pg.click('[data-mig="dl-before"]')
        payload = json.loads(pathlib.Path(dl.value.path()).read_text())
        check('A10 the downloadable recovery copy is the pre-import account state', payload['source'] == 'account-before-import' and payload['records']['courses'] == cloud0['courses'])
        pg.click('[data-mig="close"]'); pg.wait_for_timeout(300)

        # ---- idempotence: reopening shows nothing left to import; running again changes nothing
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300); pg.click('[data-mig-open]'); pg.wait_for_timeout(500)
        t = txt(pg)
        check('I1 reopening: PHY111 and MAT110 are now "same"; only the course left out is offered', pg.evaluate("[...document.querySelectorAll('input[name=mig-new]')].map(i=>i.value)") == ['CSE220'] and 'Already in your account (3)' in t, t[:300])
        pg.uncheck('input[name="mig-new"][value="CSE220"]'); pg.click('[data-mig="review"]'); pg.wait_for_timeout(250)
        check('I2 with nothing selected, the dialog refuses to continue (nothing would change)', 'Review changes' in txt(pg) or 'Confirm what will change' not in txt(pg))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        check('I3 closing did not alter the account', cloud_state(pg)[0] == cs)

        # ---- removing the device copy is a separate, explicit, informed step
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300); pg.click('[data-mig-open]'); pg.wait_for_timeout(400)
        pg.check('input[name="mig-new"][value="CSE220"]'); pg.click('[data-mig="review"]'); pg.wait_for_timeout(250); pg.click('[data-mig="apply"]'); pg.wait_for_timeout(2200)
        check('R0 the remaining course can be imported in a second run without duplicating anything', sorted(c['code'] for c in cloud_state(pg)[0]['courses']).count('PHY111') == 1 and 'CSE220' in [c['code'] for c in cloud_state(pg)[0]['courses']])
        pg.click('[data-mig="remove-ask"]'); pg.wait_for_timeout(250)
        t = txt(pg)
        check('R1 removal warns that the roadmap plan and previous CGPA exist only in the device copy', 'exist only in the device copy' in t and 'Your previous CGPA and credits' in t, t[:300])
        if TAKE: pg.screenshot(path=str(SHOTS / 'migration-4-remove-ask.png'))
        check('R2 a download of the device copy is offered first', pg.is_visible('[data-mig="dl-device"]'))
        pg.click('[data-mig="close"]'); pg.wait_for_timeout(250)
        check('R3 "Keep it" leaves the device copy in place', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw)
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300); pg.click('[data-mig-open]'); pg.wait_for_timeout(400)
        pg.click('[data-mig="remove-ask"]'); pg.wait_for_timeout(250); pg.click('[data-mig="remove"]'); pg.wait_for_timeout(400)
        check('R4 confirming removal deletes the device copy', pg.evaluate("localStorage.getItem('gradacus-guest-state')") is None)
        final = sorted((c['code'], c['grade']) for c in cloud_state(pg)[0]['courses'])
        check('R4b ...and the account keeps exactly: 3 original (MAT110 replaced) + 2 imported', final == [('CSE110', 'A'), ('CSE220', 'C+'), ('ENG101', 'B+'), ('MAT110', 'A-'), ('PHY111', 'B')], final)
        pg.click('#sideSettingsBtn'); pg.wait_for_timeout(300)
        check('R5 Settings no longer offers a review once there is no device copy', not pg.is_visible('[data-mig-open]'))
        pg.keyboard.press('Escape')
        check('E1 no console errors in the whole flow', not errs, errs)
        b.close()

        # ---- interruption: the server never confirms; the import survives as the existing unconfirmed copy
        b = p.chromium.launch(); ctx = ctx_for(b); errs = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        prepare_account_with_records(pg, errs)
        guest_raw = pg.evaluate("localStorage.getItem('gradacus-guest-state')"); cloud0, _ = cloud_state(pg)
        pg.reload(); pg.wait_for_timeout(600); login(pg); pg.wait_for_timeout(1200)
        pg.evaluate("window.__fake.setCtl({offline:true})")
        pg.click('[data-mig="review"]'); pg.wait_for_timeout(250); pg.click('[data-mig="apply"]'); pg.wait_for_timeout(1800)
        t = txt(pg)
        check('X1 while the server does not confirm, the dialog says "Saving" and not "Saved"', 'Saving to your account' in t and 'Saved to your account' not in t, t[:200])
        check('X2 the device copy is untouched while unconfirmed, and no removal is offered yet', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw and not pg.is_visible('[data-mig="remove-ask"]'))
        check('X3 the import is kept on this device as an unconfirmed copy', pg.evaluate("Object.keys(localStorage).some(k=>k.indexOf('gradacus-pending:')===0)"))
        check('X4 the account in the cloud is still exactly the old one', cloud_state(pg)[0]['courses'] == cloud0['courses'])
        pg.evaluate("window.__fake.setCtl({offline:false})"); pg.wait_for_timeout(9000)
        check('X5 when the connection returns, the save completes and the dialog updates', 'Saved to your account' in txt(pg) and 'PHY111' in [c['code'] for c in cloud_state(pg)[0]['courses']], txt(pg)[:160])
        b.close()

        # ---- page closed mid-import: the existing recovery restores it, and re-importing is harmless
        b = p.chromium.launch(); ctx = ctx_for(b); errs = []
        pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        prepare_account_with_records(pg, errs)
        guest_raw = pg.evaluate("localStorage.getItem('gradacus-guest-state')")
        pg.reload(); pg.wait_for_timeout(600); login(pg); pg.wait_for_timeout(1200)
        pg.evaluate("window.__fake.setCtl({offline:true})")
        pg.click('[data-mig="review"]'); pg.wait_for_timeout(250); pg.click('[data-mig="apply"]'); pg.wait_for_timeout(1200)
        pg.evaluate("window.__fake.setCtl({offline:false})")
        pg.evaluate("window.dispatchEvent(new Event('pagehide'))"); pg.evaluate("signOutUser()"); pg.wait_for_timeout(900)
        pg.reload(); pg.wait_for_timeout(600); login(pg); pg.wait_for_timeout(2500)
        check('Y1 after closing mid-import and signing in again, the guest copy is still there', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == guest_raw)
        check('Y2 the records on screen are consistent (no duplicated course codes created by recovery)', pg.evaluate("(()=>{const c=state.courses.map(x=>x.code);return new Set(c).size===c.length})()"))
        check('Y3 no console errors after interruption and recovery', not errs, errs)
        b.close()

    n = len(results); ok = sum(1 for r in results if r[1])
    print(f'\n{ok}/{n} migration browser checks passed')
    (OUT / 'output-migration.txt').write_text('\n'.join(('PASS  ' if c else 'FAIL  ') + a + ((' -- ' + d) if (d and not c) else '') for a, c, d in results) + f'\n\n{ok}/{n} migration browser checks passed\n')
    sys.exit(0 if ok == n else 1)
main()
