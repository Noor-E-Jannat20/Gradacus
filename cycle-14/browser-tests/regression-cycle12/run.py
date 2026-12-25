# Copy of cycle-12/browser-tests/run.py for Cycle 14. One expectation changed (P4): it used CSE320->CSE221, a dataset error corrected in Cycle 14. Everything else is identical.
"""Cycle 12 browser tests (headless Chromium emulation; no physical device). Real app, guest mode.
   Usage: (cd <project> && python3 -m http.server 8767 &) ; python3 cycle-12/browser-tests/run.py"""
import json, sys, pathlib, re, copy
from harness import *

OUT = pathlib.Path(__file__).parent
SHOTS = OUT.parent / 'screenshots'
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), str(detail)))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' -- ' + str(detail)) if (detail and not cond) else ''))

POINTS = {'A+': 4, 'A': 4, 'A-': 3.7, 'B+': 3.3, 'B': 3, 'B-': 2.7, 'C+': 2.3, 'C': 2, 'C-': 1.7, 'D+': 1.3, 'D': 1, 'D-': .7, 'F': 0}
def cgpa(rows, prior=('', '')):
    qp = cr = 0.0
    if prior[0] not in ('', None) and prior[1] not in ('', None) and float(prior[1]) > 0:
        qp, cr = float(prior[0]) * float(prior[1]), float(prior[1])
    for c in rows:
        try: x = float(c['credits'])
        except Exception: continue
        if not c.get('included') or c.get('replaced') or c.get('grade') not in POINTS or not (0 < x <= 30): continue
        qp += POINTS[c['grade']] * x; cr += x
    return '%.2f' % (qp / cr) if cr > 0 else None

def txt(pg, sel): return pg.inner_text(sel).strip()
def goto(pg, page): pg.evaluate("gotoPage('%s')" % page); pg.wait_for_timeout(450)
def saved_state(pg): return pg.evaluate("localStorage.getItem('gradacus-guest-state')")
def live_state(pg): return pg.evaluate("JSON.stringify(state)")
def pick(pg, sel, value): pg.focus(sel); pg.select_option(sel, value); pg.wait_for_timeout(120)
def add_grade_step(pg, kind, course=None, grade=None, credits=None, code=None):
    pick(pg, '#scKind', kind)
    if course: pick(pg, '#scCourse', label_value(pg, course))
    if grade: pick(pg, '#scGrade', grade)
    if credits is not None: pg.fill('#scCredits', str(credits))
    if code is not None: pg.fill('#scCode', code)
    pg.click('#scAddBtn'); pg.wait_for_timeout(200)
def label_value(pg, code):
    return pg.evaluate("c=>{const o=[...document.querySelectorAll('#scCourse option')].find(o=>o.textContent.trim().startsWith(c+' ('));return o?o.value:null}", code)

def run():
    with sync_playwright() as p:
        st = rich_state()
        rows = st['courses']
        b, ctx, pg, errs = launch(p, 1366, 900, st)
        goto(pg, 'page-cgpa')
        s0, l0 = saved_state(pg), live_state(pg)
        rec = txt(pg, '#cgpaValue')
        check('S0 the old single-grade panel is gone and the new one is labelled hypothetical', not pg.query_selector('#wiBtn') and 'Hypothetical' in txt(pg, '#scGradePanel .sc-head'))
        check('S0 no sixth navigation tab', pg.evaluate("document.querySelectorAll('.nav-tab').length") == 5)
        check('G1 guidance names a specific record fact (CSE250 has no grade in the current semester)', 'CSE250 is in your current semester with no grade recorded yet' in txt(pg, '#scGuide'), txt(pg, '#scGuide'))
        pg.click('#scGuide [data-sc-act]'); pg.wait_for_timeout(300)
        check('G1 its button opens the tool already pointed at CSE250', 'CSE250' in pg.evaluate("document.getElementById('scCourse').selectedOptions[0].textContent") and pg.evaluate("document.activeElement.id") == 'scCourse')
        # a grade for the ungraded course
        pick(pg, '#scGrade', 'A'); pg.click('#scAddBtn'); pg.wait_for_timeout(250)
        r2 = [dict(c) for c in rows]; [c.update(grade='A') for c in r2 if c['code'] == 'CSE250']
        want = cgpa(r2, ('3.20', '18'))
        res = txt(pg, '#scGResult')
        check('G2 the scenario CGPA equals an independent calculation', f'CGPA in this scenario:\n{want}' in res or f'CGPA in this scenario: {want}' in res.replace('\n', ' '), (want, res[:160]))
        check('G2 it is labelled Hypothetical and "not your record"', 'Hypothetical' in res and 'Not your record' in res)
        check('G2 the recorded CGPA is shown beside it and is unchanged', rec in res and txt(pg, '#cgpaValue') == rec)
        check('G2 the saved record and the live records are untouched', saved_state(pg) == s0 and live_state(pg) == l0)
        check('G2 the result carries a "does not say they will be" caution', 'does not say they will be' in res)
        ex = txt(pg, '#scGResult .sc-explain')
        check('G3 explanation: records used, assumptions, rule, what is missing', all(k in ex for k in ('Records used', 'Assumptions', 'Rule applied', 'What is missing or left out')), ex[:80])
        check('G3 names the previous record and the changed course', 'CGPA 3.20 over 18 credits' in ex and 'Changed only in this scenario, not in your records: CSE250' in ex)
        check('G3 shows the assumption and the arithmetic', 'Assumed CSE250 earns A' in ex and 'quality points ÷' in ex)
        # repeat + proposed + credits, all together
        add_grade_step(pg, 'repeat', 'CSE110', 'B')
        add_grade_step(pg, 'proposed', None, 'B+', 4, 'CSE422')
        add_grade_step(pg, 'credits', 'PHY111', None, 4)
        r3 = [dict(c) for c in r2]
        for c in r3:
            if c['code'] == 'CSE110': c['replaced'] = True; c['included'] = False
            if c['code'] == 'PHY111': c['credits'] = 4
        r3 += [{'code': 'CSE110', 'credits': 3, 'grade': 'B', 'included': True, 'replaced': False}, {'code': 'CSE422', 'credits': 4, 'grade': 'B+', 'included': True, 'replaced': False}]
        want3 = cgpa(r3, ('3.20', '18'))
        res = txt(pg, '#scGResult').replace('\n', ' ')
        check('G4 repeat + proposed course + different credits together equal the independent calculation', f'CGPA in this scenario: {want3}' in res, (want3, res[:200]))
        check('G4 the proposed semester is reported on its own', 'Proposed semester (1 course, 4 credits): GPA 3.30' in res, res[:300])
        steps = txt(pg, '#scGSteps')
        check('G4 every step is listed with a Remove button', steps.count('Remove') == 4 and 'Repeat CSE110: A- → B' in steps, steps)
        check('G4 the repeat is explained as replacing the earlier grade, even if lower', 'replaces your earlier A-, even if the new grade is lower' in txt(pg, '#scGResult .sc-explain'))
        check('G4 still nothing saved', saved_state(pg) == s0 and live_state(pg) == l0)
        # invalid inputs
        pick(pg, '#scKind', 'proposed'); pg.fill('#scCredits', '0'); pick(pg, '#scGrade', 'A'); pg.click('#scAddBtn'); pg.wait_for_timeout(150)
        check('G5 invalid credits are refused inline with the reason, and no step is added', 'Credits must be above 0.' in txt(pg, '#scGForm') and txt(pg, '#scGSteps').count('Remove') == 4)
        pg.fill('#scCredits', '3'); pg.evaluate("document.getElementById('scGrade').value=''"); 
        pg.evaluate("scG.form.grade=''"); pg.click('#scAddBtn'); pg.wait_for_timeout(150)
        check('G5 a missing grade is refused with a reason', 'Choose a grade.' in txt(pg, '#scGForm'))
        pick(pg, '#scGrade', 'B')
        check('G5 the message goes away as soon as the field is corrected', 'Choose a grade.' not in txt(pg, '#scGForm'))
        pg.evaluate("scG.form.grade=''"); pg.evaluate("document.getElementById('scGrade').value=''")
        # remove a step
        pg.click('#scGSteps li:nth-child(4) [data-sc-remove]'); pg.wait_for_timeout(200)
        check('G6 removing a step updates the result immediately', 'PHY111' not in txt(pg, '#scGSteps') and txt(pg, '#scGSteps').count('Remove') == 3)
        pg.screenshot(path=str(SHOTS / 'desktop-grade-scenario-full-page.png'))
        pg.query_selector('#scGradePanel').screenshot(path=str(SHOTS / 'desktop-grade-scenario.png'))
        # survives navigation, not reload
        goto(pg, 'page-dashboard'); goto(pg, 'page-cgpa')
        check('G7 a scenario survives moving between tabs', txt(pg, '#scGSteps').count('Remove') == 3)
        # records change underneath
        cs = pg.query_selector_all('select[data-field=grade]'); codes = pg.evaluate("[...document.querySelectorAll('input[data-field=code]')].map(i=>i.value)")
        cs[codes.index('CSE260')].select_option('F'); pg.wait_for_timeout(300)
        res = txt(pg, '#scGResult').replace('\n', ' ')
        r4 = [dict(c) for c in r3]; [c.update(grade='F') for c in r4 if c['code'] == 'CSE260']
        r4 = [c for c in r4 if not (c['code'] == 'PHY111' and c['credits'] == 4)] + [c for c in r3 if c['code'] == 'PHY111' and False]
        check('G8 the scenario follows a change to the real records (recorded figure and scenario both update)', txt(pg, '#cgpaValue') in res and f'CGPA in this scenario: ' in res)
        # discard
        pg.click('#scGDiscard'); pg.wait_for_timeout(250)
        check('G9 discarding clears every step and says the records were never changed', txt(pg, '#scGSteps') == '' and 'Add something above' in txt(pg, '#scGResult') and 'never changed' in txt(pg, '#toast'))
        # reload discards
        pick(pg, '#scGrade', 'A'); pg.click('#scAddBtn'); pg.wait_for_timeout(150)
        pg.reload(); pg.wait_for_timeout(700); pg.click('#guestBtn') if pg.query_selector('#guestBtn') and pg.is_visible('#guestBtn') else None; pg.wait_for_timeout(500); goto(pg, 'page-cgpa')
        check('G10 a reload discards scenarios', txt(pg, '#scGSteps') == '')
        check('E1 no console or page errors on the CGPA page (desktop)', not errs, errs)
        b.close()

        # ------------------------------------------------------------ a deleted course under a scenario
        b, ctx, pg, errs = launch(p, 1366, 900, rich_state()); goto(pg, 'page-cgpa')
        add_grade_step(pg, 'grade', 'ENG101', 'A')
        pg.evaluate("state.courses = state.courses.filter(c => c.code !== 'ENG101'); render()"); pg.wait_for_timeout(300)
        check('X1 a step whose course was deleted is flagged "Not applied", with the reason', 'Not applied' in txt(pg, '#scGSteps') and 'no longer in your Course History' in txt(pg, '#scGSteps'), txt(pg, '#scGSteps'))
        b.close()

        # ------------------------------------------------------------ empty and thin data
        b, ctx, pg, errs = launch(p, 1366, 900, None); goto(pg, 'page-cgpa')
        check('X2 no grades at all: says there is no recorded CGPA and still allows a proposed course', 'no recorded CGPA' in txt(pg, '#scGResult') and pg.is_enabled('#scKind'))
        add_grade_step(pg, 'proposed', None, 'B', 3, 'NEW1')
        check('X2 a proposed course alone gives a scenario CGPA and says nothing is recorded to compare with', 'CGPA in this scenario: 3.00' in txt(pg, '#scGResult').replace('\n', ' ') and 'no recorded CGPA to compare with' in txt(pg, '#scGResult'))
        pg.screenshot(path=str(SHOTS / 'desktop-grade-scenario-no-records.png'), clip=pg.query_selector('#scGradePanel').bounding_box())
        b.close()

        # ------------------------------------------------------------ plan scenarios
        pst = plan_state()
        b, ctx, pg, errs = launch(p, 1366, 900, pst); goto(pg, 'page-planner')
        l0 = live_state(pg); s0 = saved_state(pg)
        overview0 = txt(pg, '#plOverview')
        check('P0 the panel is labelled hypothetical and says it changes nothing', 'Hypothetical' in txt(pg, '#scPlanPanel .sc-head') and 'Nothing here changes your roadmap' in txt(pg, '#scPlanPanel .sc-lead'))
        g = txt(pg, '#spGuide')
        check('P1 guidance is specific to the roadmap (names real courses and semesters)', 'CSE230' in g or 'CSE260' in g or 'compulsory' in g, g[:300])
        # leave out
        pick(pg, '#spType', 'leave-out'); pick(pg, '#spCourse', 'CSE250'); pg.click('#spAddBtn'); pg.wait_for_timeout(250)
        res = txt(pg, '#spResult').replace('\n', ' ')
        check('P2 leaving CSE250 out: the change is described and credits planned drop by 3', 'Leave CSE250 out of Semester 5 (3 credits).' in res and re.search(r'Credits in progress or planned.*?lower by 3', res) is not None, res[:400])
        check('P2 credits still not planned rise by 3', re.search(r'Credits still not planned.*?higher by 3', res) is not None)
        check('P2 semester 5 shows 9 credits become 6', 'Semester 5' in res and '9 credits, 3 courses' in res and '6 credits, 2 courses' in res)
        check('P2 labelled hypothetical, saved roadmap named as unchanged', 'Hypothetical' in res and 'Your roadmap is unchanged' in res)
        check('P2 the saved roadmap and the overview are untouched', live_state(pg) == l0 and saved_state(pg) == s0 and txt(pg, '#plOverview') == overview0)
        ex = txt(pg, '#spResult .sc-explain')
        check('P3 explanation lists records, assumptions (strictly earlier semester; no offering schedule), rule and what is missing', all(k in ex for k in ('Records used', 'strictly earlier semester', 'no offering schedule', 'Credits not planned', 'What is missing or left out')), ex[:200])
        # a blocked postponement
        pick(pg, '#spType', 'move'); pick(pg, '#spCourse', 'CSE221'); pick(pg, '#spSem', 'sem-6'); pg.click('#spAddBtn'); pg.wait_for_timeout(250)
        steps = txt(pg, '#spSteps')
        # Cycle 14: CSE320 has no prerequisite in the department catalogue; CSE331 (planned in Semester 5) does need CSE221.
        check('P4 postponing a course that something later needs is refused with the roadmap\'s reason', 'Not applied' in steps and 'CSE331 needs CSE221 first' in steps.replace('\n', ' '), steps)
        pg.click('#spSteps li:nth-child(2) [data-sc-remove]'); pg.wait_for_timeout(200)
        # a valid postponement
        pick(pg, '#spType', 'move'); pick(pg, '#spCourse', 'CSE331'); pick(pg, '#spSem', 'sem-7'); pg.click('#spAddBtn'); pg.wait_for_timeout(250)
        res = txt(pg, '#spResult').replace('\n', ' ')
        check('P5 postponing CSE331 to Semester 7 is described and applied', 'Move CSE331 from Semester 5 to Semester 7.' in res)
        # add a course that is missing its prerequisite
        pick(pg, '#spType', 'add'); pick(pg, '#spCourse', 'CSE427'); pick(pg, '#spSem', 'sem-7'); pg.click('#spAddBtn'); pg.wait_for_timeout(250)
        res = txt(pg, '#spResult').replace('\n', ' ')
        check('P6 a course is added (CSE427 needs STA201, which is neither completed nor planned), and the gap appears under "Newly flagged"', 'Add CSE427 to Semester 7' in res and 'Newly flagged in this scenario' in res and 'CSE427' in res.split('Newly flagged in this scenario')[1] and 'STA201' in res.split('Newly flagged in this scenario')[1], res[-400:])
        check('P7 where the plan ends is compared in words', 'Saved roadmap:' in res and 'This scenario:' in res)
        check('P8 the saved roadmap is still untouched after four steps', live_state(pg) == l0 and saved_state(pg) == s0)
        pg.screenshot(path=str(SHOTS / 'desktop-plan-scenario-full-page.png'))
        pg.query_selector('#scPlanPanel').screenshot(path=str(SHOTS / 'desktop-plan-scenario.png'))
        pg.click('#spDiscard'); pg.wait_for_timeout(250)
        check('P9 discarding clears the plan scenario', txt(pg, '#spSteps') == '' and 'Add a change above' in txt(pg, '#spResult') and live_state(pg) == l0)
        # prerequisites
        pg.focus('#scPre'); pg.select_option('#scPre', 'CSE422'); pg.wait_for_timeout(250)
        pre = txt(pg, '#spPreResult').replace('\n', ' ')
        check('Q1 prerequisite chain: CSE422 needs CSE221, which needs CSE220 (completed)', 'CSE221' in pre and 'CSE220' in pre and 'Completed' in pre, pre[:400])
        check('Q2 it lists what is still to do in order and the earliest semester as a lower bound', 'Still to do, in this order' in pre and 'Earliest semester: Semester' in pre and 'not a promise' in pre, pre)
        check('Q3 it says where each prerequisite stands (planned in a semester)', 'Planned' in pre and 'Semester 5' in pre, pre[:400])
        pg.query_selector('#spPreResult').scroll_into_view_if_needed(); pg.query_selector('#spPreResult').screenshot(path=str(SHOTS / 'desktop-prerequisite-chain.png'))
        pg.focus('#scPre'); pg.select_option('#scPre', 'CSE110'); pg.wait_for_timeout(200)
        check('Q4 a course with no listed prerequisites says the data cannot tell "none" from "not recorded"', 'cannot tell "none" from "not recorded"' in txt(pg, '#spPreResult'))
        pg.focus('#scPre'); pg.select_option('#scPre', 'CSE220'); pg.wait_for_timeout(200)
        check('Q5 a completed course says it needs nothing', 'already have a passing grade' in txt(pg, '#spPreResult'))
        # guidance actions open tools
        acts = pg.evaluate("[...document.querySelectorAll('#spGuide [data-sc-act]')].map(b=>b.dataset.scAct)")
        if acts:
            pg.click('#spGuide [data-sc-act]'); pg.wait_for_timeout(350)
            check('Q6 a guidance button opens the matching tool (no change is made)', live_state(pg) == l0 and (pg.evaluate("document.activeElement.id") in ('spCourse', 'scPre')), pg.evaluate("document.activeElement.id"))
        check('E2 no console or page errors on the roadmap page (desktop)', not errs, errs)
        b.close()

        # ------------------------------------------------------------ phone
        b, ctx, pg, errs = launch(p, 390, 844, rich_state()); goto(pg, 'page-cgpa')
        add_grade_step(pg, 'grade', 'CSE110', 'C'); add_grade_step(pg, 'proposed', None, 'A', 3, 'CSE422')
        m = pg.evaluate("""()=>({sw:document.documentElement.scrollWidth, iw:innerWidth,
          controls:[...document.querySelectorAll('#scGradePanel select,#scGradePanel input,#scGradePanel button')].filter(e=>e.offsetParent).map(e=>[e.id||e.textContent.trim().slice(0,12), Math.round(e.getBoundingClientRect().height)]),
          over:[...document.querySelectorAll('#scGradePanel *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1 && !e.closest('.ins-scroll')}).length,
          stacked:getComputedStyle(document.querySelector('#scGResult tbody')).display})""")
        small = [c for c in m['controls'] if c[1] < 44]
        check('M1 the page does not scroll sideways at 390 px, and nothing overflows', m['sw'] == m['iw'] and m['over'] == 0, m)
        check('M2 every control in the scenario panel is at least 44 px tall', not small, small)
        check('M3 the result table turns into labelled cards', m['stacked'] == 'block')
        for name, sel in (('grade-scenario', '#scGradePanel'), ):
            pg.query_selector(sel).scroll_into_view_if_needed(); pg.query_selector(sel).screenshot(path=str(SHOTS / f'phone-{name}.png'))
        check('E3 no console or page errors on the phone (CGPA page)', not errs, errs)
        b.close()
        b, ctx, pg, errs = launch(p, 390, 844, plan_state()); goto(pg, 'page-planner')
        pick(pg, '#spType', 'leave-out'); pick(pg, '#spCourse', 'CSE250'); pg.click('#spAddBtn'); pg.wait_for_timeout(250)
        pg.focus('#scPre'); pg.select_option('#scPre', 'CSE422'); pg.wait_for_timeout(250)
        m = pg.evaluate("""()=>({sw:document.documentElement.scrollWidth, iw:innerWidth,
          controls:[...document.querySelectorAll('#scPlanPanel select,#scPlanPanel input,#scPlanPanel button')].filter(e=>e.offsetParent).map(e=>[e.id||e.textContent.trim().slice(0,12), Math.round(e.getBoundingClientRect().height)]),
          over:[...document.querySelectorAll('#scPlanPanel *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1 && !e.closest('.ins-scroll')}).length})""")
        small = [c for c in m['controls'] if c[1] < 44]
        check('M4 roadmap page: no sideways scroll, nothing overflowing, controls at least 44 px', m['sw'] == m['iw'] and m['over'] == 0 and not small, (m['sw'], m['iw'], m['over'], small))
        pg.query_selector('#scPlanPanel').screenshot(path=str(SHOTS / 'phone-plan-scenario.png'))
        check('E4 no console or page errors on the phone (roadmap page)', not errs, errs)
        b.close()

    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed")
    json.dump(results, open(OUT / 'results.json', 'w'), indent=1)
    sys.exit(1 if bad else 0)
run()
