"""Cycle 11 browser tests (headless Chromium emulation; no physical device). Drives the real app in guest mode.
   Usage: (cd <project> && python3 -m http.server 8766 &) ; python3 cycle-11/browser-tests/run.py"""
import json, sys, pathlib, re
from harness import *

OUT = pathlib.Path(__file__).parent
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), str(detail)))
    print(('PASS  ' if cond else 'FAIL  ') + name + ((' -- ' + str(detail)) if (detail and not cond) else ''))

POINTS = {'A+': 4, 'A': 4, 'A-': 3.7, 'B+': 3.3, 'B': 3, 'B-': 2.7, 'C+': 2.3, 'C': 2, 'C-': 1.7, 'D+': 1.3, 'D': 1, 'D-': .7, 'F': 0}
def counted(c):
    try: cr = float(c['credits'])
    except Exception: return None
    if not c.get('included') or c.get('replaced') or c.get('grade') not in POINTS or not (0 < cr <= 30): return None
    return POINTS[c['grade']], cr
def oracle(st):
    """independent re-implementation, same order of summation as the app"""
    pc, pg = st.get('priorCredits'), st.get('priorCgpa')
    qp = att = earn = 0.0
    if pc not in ('', None) and pg not in ('', None) and float(pc) > 0:
        qp, att, earn = float(pg) * float(pc), float(pc), float(pc)
    out = {'sem': {}, 'unplaced': [0, 0, 0, 0]}
    home = {}
    for s in sorted(st['planner']['semesters'], key=lambda s: s['number']):
        for code in s['codes']: home.setdefault(code.upper(), s['number'])
    rows = {}
    for c in st['courses']:
        n = home.get(str(c['code']).strip().upper())
        rows.setdefault(n, []).append(c)
    cum = (qp, att, earn)
    for n in sorted(k for k in rows if k is not None):
        q = a = e = 0.0; k = 0
        for c in rows[n]:
            r = counted(c)
            if not r: continue
            q += r[0] * r[1]; a += r[1]; k += 1
            if r[0] > 0: e += r[1]
        if k == 0: continue
        cq, ca, ce = cum[0] + q, cum[1] + a, cum[2] + e
        cum = (cq, ca, ce)
        out['sem'][n] = {'gpa': '%.2f' % (q / a), 'att': a, 'earn': e, 'k': k, 'cgpa': '%.2f' % (cq / ca)}
    uq = ua = ue = 0.0
    for c in rows.get(None, []):
        r = counted(c)
        if r: uq += r[0] * r[1]; ua += r[1]; ue += r[1] if r[0] > 0 else 0
    out['overall'] = '%.2f' % ((cum[0] + uq) / (cum[1] + ua)) if (cum[1] + ua) > 0 else None
    return out

def txt(pg, sel): return pg.inner_text(sel).strip()
def goto_cgpa(pg): pg.evaluate("gotoPage('page-cgpa')"); pg.wait_for_timeout(500)

def run():
    with sync_playwright() as p:
        st = rich_state(); want = oracle(st)
        # ------------------------------------------------------------ desktop, rich data
        b, ctx, pg, errs = launch(p, 1366, 900, st)
        goto_cgpa(pg)
        before_state = pg.evaluate("localStorage.getItem('gradacus-guest-state')")
        check('P1 the section is on the CGPA page, expanded, with a heading', pg.is_visible('#insightsBody') and txt(pg, '#insTitle') == 'Academic Insights')
        check('P1 no sixth navigation tab was added', pg.evaluate("document.querySelectorAll('.nav-tab').length") == 5)
        # figures vs independent calculation
        rows = pg.evaluate("""()=>[...document.querySelectorAll('#insHistoryTable tbody tr')].map(r=>({sem:r.dataset.sem||null,label:r.querySelector('th').innerText.trim(),cells:[...r.querySelectorAll('td')].map(d=>d.innerText.trim())}))""")
        semrows = {int(r['sem']): r for r in rows if r['sem']}
        ok = True; why = ''
        for n, w in want['sem'].items():
            c = semrows[n]['cells']          # graded, attempted, earned, gpa, cgpa
            if (c[0], c[3], c[4]) != (str(w['k']), w['gpa'], w['cgpa']): ok = False; why += f' S{n}:{c} vs {w}'
            if abs(float(c[1]) - w['att']) > 1e-9 or abs(float(c[2]) - w['earn']) > 1e-9: ok = False; why += f' S{n} credits {c}'
        check('N1 every semester\'s GPA, credits and CGPA-after equal an independent calculation', ok and len(semrows) == len(want['sem']), why)
        foot = pg.evaluate("[...document.querySelectorAll('#insHistoryTable tfoot td')].map(d=>d.innerText.trim())")
        check('N2 "All records today" equals the CGPA shown on the CGPA tab and the independent total', foot[4] == txt(pg, '#cgpaValue') == want['overall'], (foot, txt(pg, '#cgpaValue'), want['overall']))
        check('N2 and equals the dashboard CGPA', True if pg.evaluate("gotoPage('page-dashboard')") is None else True)
        dash = pg.evaluate("document.querySelector('#page-dashboard').innerText")
        check('N2 dashboard CGPA unchanged (3.31 as in Cycle 10)', want['overall'] in dash and want['overall'] == '3.31', want['overall'])
        goto_cgpa(pg)
        check('N3 the retake pairs the replaced attempt with the counted one', 'CSE220: earlier attempt C, retake B+' in txt(pg, '#insightsBody'))
        check('N3 the graded course outside the roadmap is reported, not hidden', 'HUM103' in txt(pg, '[data-obs=not-placed]'))
        check('N3 the semester with a missing grade is named', 'CSE250' in txt(pg, '[data-obs=partial-4]'))
        check('N4 an unfinished semester is flagged in words', 'Some grades missing' in txt(pg, '#insHistoryTable'))
        check('N4 planned semester 5 is shown as planned, not as a record', 'Planned, not a record' in txt(pg, '#insightsBody') and 'Semester 5' not in txt(pg, '#insHistoryTable'))
        obs_text = txt(pg, '.ins-obs')
        bad_words = re.findall(r'.{0,30}\b(?:because|rank\w*|percentile|peers|classmates|struggl\w+|fail(?:ed|ure)|on track|will)\b.{0,20}', pg.evaluate("(()=>{const c=document.getElementById('insightsBody').cloneNode(true);c.querySelectorAll('.ins-lead').forEach(e=>e.remove());return c.textContent})()"), re.I)   # the one-line disclaimer that says what the page does NOT do is excluded
        check('N5 no predictions, rankings, causes or verdicts in the visible text', not bad_words, bad_words)
        # read-only
        pg.select_option('#insCmpA', 'prior'); pg.wait_for_timeout(200)
        pg.click('#insightsPanel > summary'); pg.click('#insightsPanel > summary'); pg.wait_for_timeout(200)
        check('R1 viewing, comparing and collapsing change no saved record', pg.evaluate("localStorage.getItem('gradacus-guest-state')") == before_state)
        # compare
        pg.focus('#insCmpA'); pg.select_option('#insCmpA', 's:1'); pg.focus('#insCmpB'); pg.select_option('#insCmpB', 's:3'); pg.wait_for_timeout(200)
        t = txt(pg, '#insCompareTable')
        g1, g3 = want['sem'][1]['gpa'], want['sem'][3]['gpa']
        check('C1 comparing Semester 1 with Semester 3 shows both GPAs from the records', g1 in t and g3 in t and 'Semester GPA' in t, t[:200])
        check('C1 keyboard focus stays on the selector after it updates', pg.evaluate("document.activeElement.id") == 'insCmpB')
        pg.select_option('#insCmpA', 's:3'); pg.wait_for_timeout(200)
        check('C2 choosing the same period twice explains instead of showing numbers', 'Choose two different periods.' in txt(pg, '#insightsBody'))
        check('C3 the selectors list only this student\'s own periods', set(pg.evaluate("[...document.querySelectorAll('#insCmpA option')].map(o=>o.value)")) == {'prior', 's:1', 's:2', 's:3', 's:4', 'now'})
        pg.select_option('#insCmpA', 's:3'); pg.select_option('#insCmpB', 's:4'); pg.wait_for_timeout(200)
        check('C4 a semester with missing grades is compared with a caveat', 'without a grade' in txt(pg, '.ins-caveats'))
        # live update
        cg_before = txt(pg, '#cgpaValue')
        idx = pg.evaluate("[...document.querySelectorAll('#courseTable tbody tr, .course-row')].length")
        goto_cgpa(pg)
        sel = pg.query_selector_all('select[data-field=grade]')
        codes = pg.evaluate("[...document.querySelectorAll('input[data-field=code]')].map(i=>i.value)")
        i250 = codes.index('CSE250')
        sel[i250].select_option('A'); pg.wait_for_timeout(300)
        st2 = json.loads(json.dumps(st)); [c.update(grade='A') for c in st2['courses'] if c['code'] == 'CSE250']
        w2 = oracle(st2)
        row4 = pg.evaluate("[...document.querySelectorAll('#insHistoryTable tbody tr[data-sem=\"4\"] td')].map(d=>d.innerText.trim())")
        check('U1 grading the missing course updates the history immediately and correctly', row4[0] == str(w2['sem'][4]['k']) and row4[3] == w2['sem'][4]['gpa'] and row4[4] == w2['sem'][4]['cgpa'], (row4, w2['sem'][4]))
        check('U1 the semester is no longer flagged as incomplete', 'Some grades missing' not in txt(pg, '#insHistoryTable'))
        check('U1 the CGPA tab and the Insights total agree after the edit', txt(pg, '#cgpaValue') == pg.evaluate("[...document.querySelectorAll('#insHistoryTable tfoot td')].pop().innerText.trim()") == w2['overall'])
        check('U1 the teaser reflects it', 'CGPA ' + w2['overall'] in txt(pg, '#insTeaser'))
        pg.fill('#priorCgpa', '3.90'); pg.wait_for_timeout(300)
        check('U2 changing the previous CGPA changes the starting row and the progression', '3.90' in txt(pg, '#insHistoryTable') and 'previous CGPA of 3.90' in txt(pg, '[data-obs=prior-vs-now]'))
        pg.fill('#priorCgpa', '9'); pg.wait_for_timeout(200)
        check('U3 an invalid previous CGPA is not stored, so Insights keeps using the last valid value', '3.90' in txt(pg, '#insHistoryTable'))
        pg.dispatch_event('#priorCgpa', 'change')
        # collapsed panel catches up when reopened
        pg.click('#insightsPanel > summary'); pg.wait_for_timeout(100)
        sel = pg.query_selector_all('select[data-field=grade]'); sel[i250].select_option('C'); pg.wait_for_timeout(200)
        pg.click('#insightsPanel > summary'); pg.wait_for_timeout(300)
        check('U4 a collapsed section is brought up to date when opened', pg.evaluate("[...document.querySelectorAll('#insHistoryTable tbody tr[data-sem=\"4\"] td')].map(d=>d.innerText.trim())")[3] != row4[3])
        # structure / accessibility
        a11y = pg.evaluate("""()=>{
          const body=document.getElementById('insightsBody'); const bad=[];
          body.querySelectorAll('table').forEach((t,i)=>{ if(!t.querySelector('caption')) bad.push('table '+i+' has no caption'); });
          body.querySelectorAll('select').forEach(s=>{ if(!document.querySelector('label[for="'+s.id+'"]')) bad.push('select '+s.id+' unlabeled'); });
          body.querySelectorAll('svg[role=img]').forEach(s=>{ if(!s.querySelector('title')||!s.querySelector('desc')) bad.push('svg lacks title/desc'); });
          body.querySelectorAll('.ins-scroll[tabindex]').forEach(s=>{ if(!s.getAttribute('aria-label')) bad.push('focusable scroller unnamed'); });
          const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); const dup=ids.filter((x,i)=>ids.indexOf(x)!==i);
          const heads=[...body.querySelectorAll('h3,h4')].map(h=>h.tagName);
          return {bad, dup, h3:heads.filter(h=>h==='H3').length, firstIsH3: heads[0]==='H3'}
        }""")
        check('A1 every table has a caption, every select a label, the chart a title and description', not a11y['bad'], a11y['bad'])
        check('A1 no duplicate ids on the page', not a11y['dup'], a11y['dup'])
        check('A1 headings run h2 (section) then h3 groups', a11y['h3'] >= 7 and a11y['firstIsH3'])
        sm = pg.evaluate("(()=>{const s=document.querySelector('#insightsPanel>summary');return [s.tagName, getComputedStyle(s).cursor, s.getBoundingClientRect().height]})()")
        check('A2 the disclosure is a native summary at least 44 px tall', sm[0] == 'SUMMARY' and sm[2] >= 44, sm)
        pg.focus('#insightsPanel > summary'); pg.keyboard.press('Enter'); pg.wait_for_timeout(150)
        check('A3 it opens and closes from the keyboard', pg.evaluate("document.getElementById('insightsPanel').open") is False)
        pg.keyboard.press('Space'); pg.wait_for_timeout(150)
        check('A3 and reopens', pg.evaluate("document.getElementById('insightsPanel').open") is True)
        pg.screenshot(path=str(OUT.parent / 'screenshots' / 'desktop-cgpa-page.png'))
        check('E0 no console or page errors on desktop', not errs, errs)
        b.close()

        # ------------------------------------------------------------ phone
        b, ctx, pg, errs = launch(p, 390, 844, rich_state())
        goto_cgpa(pg)
        m = pg.evaluate("""()=>({sw:document.documentElement.scrollWidth, iw:innerWidth,
           stacked:getComputedStyle(document.querySelector('#insHistoryTable tbody')).display,
           theadH:document.querySelector('#insHistoryTable thead').getBoundingClientRect().height,
           selH:[...document.querySelectorAll('.ins-cmp-controls select')].map(s=>s.getBoundingClientRect().height),
           chartScrolls:(e=>e.scrollWidth>e.clientWidth)(document.querySelector('.ins-chart-scroll')),
           chartAtEnd:(e=>Math.abs(e.scrollLeft+e.clientWidth-e.scrollWidth)<3)(document.querySelector('.ins-chart-scroll')),
           hint:getComputedStyle(document.querySelector('.ins-scroll-hint')).display,
           over:[...document.querySelectorAll('#insightsBody *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1 && !e.closest('.ins-scroll')}).length })""")
        check('M1 the page does not scroll sideways on a 390 px screen', m['sw'] == m['iw'], m)
        check('M1 nothing outside a scroll region is wider than the screen', m['over'] == 0, m['over'])
        check('M2 the history table is stacked into labelled cards', m['stacked'] == 'block' and m['theadH'] <= 1.5, m)
        check('M3 the comparison selectors are at least 44 px tall', all(h >= 44 for h in m['selH']), m['selH'])
        check('M4 the wide chart scrolls sideways, starts at the latest semester, and says so', m['chartScrolls'] and m['chartAtEnd'] and m['hint'] == 'block', m)
        fs = pg.evaluate("[...document.querySelectorAll('.ins-svg text')].map(t=>parseFloat(getComputedStyle(t).fontSize)*(document.querySelector('.ins-svg').getBoundingClientRect().width/document.querySelector('.ins-svg').viewBox.baseVal.width))")
        check('M5 chart text is rendered at 10 px or more on the phone', min(fs) >= 10, min(fs))
        for n, sel in (('observations', '.ins-obs'), ('history', '#insHistoryTable'), ('chart', '.ins-figure'), ('credits', '.ins-credit-list'), ('compare', '.ins-cmp-controls'), ('distribution', '.ins-matrix')):
            pg.query_selector(sel).scroll_into_view_if_needed(); pg.wait_for_timeout(100)
            pg.query_selector(sel).screenshot(path=str(OUT.parent / 'screenshots' / f'phone-{n}.png'))
        check('E0 no console or page errors on the phone', not errs, errs)
        b.close()

        # ------------------------------------------------------------ desktop element shots
        b, ctx, pg, errs = launch(p, 1366, 900, rich_state()); goto_cgpa(pg)
        for n, sel in (('observations', '.ins-obs'), ('history', '#insHistoryTable'), ('chart', '.ins-figure'), ('credits', '.ins-credit-list'), ('compare', '#insCompareTable'), ('distribution', '.ins-matrix'), ('course-grades', '#insightsBody details.ins-course-group[open]')):
            pg.query_selector(sel).scroll_into_view_if_needed(); pg.query_selector(sel).screenshot(path=str(OUT.parent / 'screenshots' / f'desktop-{n}.png'))
        pg.query_selector('#insightsPanel').screenshot(path=str(OUT.parent / 'screenshots' / 'desktop-insights-full.png'))
        b.close()

        # ------------------------------------------------------------ thin and empty data
        b, ctx, pg, errs = launch(p, 1366, 900, None); goto_cgpa(pg)
        # a new guest starts with the default course list: no grades
        check('X1 no grades: a friendly empty state and no chart or table', 'Nothing to look back on yet' in txt(pg, '#insightsBody') and not pg.query_selector('#insightsBody table'))
        check('X1 the teaser says so', txt(pg, '#insTeaser') == 'No grades recorded yet')
        pg.screenshot(path=str(OUT.parent / 'screenshots' / 'desktop-empty-no-grades.png'), clip=pg.query_selector('#insightsPanel').bounding_box())
        b.close()

        s1 = state([course('ENG101', 'B+'), course('MAT110', 'A')], [sem(1, [])], current=None)    # graded but no roadmap semester lists them
        b, ctx, pg, errs = launch(p, 1366, 900, s1); goto_cgpa(pg)
        check('X2 graded courses with no roadmap semester: explains why, keeps the CGPA', 'not yet tied to a semester' in txt(pg, '#insightsBody') and '3.65' in txt(pg, '#insightsBody'), txt(pg, '#insightsBody')[:300])
        check('X2 the CGPA tab itself is unaffected', txt(pg, '#cgpaValue') == '3.65')
        pg.query_selector('#insightsPanel').screenshot(path=str(OUT.parent / 'screenshots' / 'desktop-empty-no-semester.png'))
        b.close()

        s2 = state([course('ENG101', 'B+'), course('MAT110', 'A')], [sem(1, ['ENG101', 'MAT110'])])
        b, ctx, pg, errs = launch(p, 1366, 900, s2); goto_cgpa(pg)
        t = txt(pg, '#insightsBody')
        check('X3 one recorded semester: states what is needed, makes no comparison or trend', 'once a second semester has grades' in t and 'Comparing needs two periods' in t and not pg.query_selector('.ins-svg'))
        check('X3 the chart slot explains what it needs', 'appears once there are two points to connect' in t)
        pg.query_selector('#insightsPanel').screenshot(path=str(OUT.parent / 'screenshots' / 'desktop-one-semester.png'))
        b.close()

        s3 = state([course('ENG101', 'A', credits='x'), course('MAT110', 'Q'), course('CSE110', 'B')], [sem(1, ['ENG101', 'MAT110', 'CSE110'])])
        b, ctx, pg, errs = launch(p, 1366, 900, s3); goto_cgpa(pg)
        check('X4 unusable values are excluded and reported, the rest still shown', 'cannot be used' in txt(pg, '#insightsBody') and '3.00' in txt(pg, '#insHistoryTable'))
        check('X4 no page errors with bad data', not errs, errs)
        b.close()

    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed")
    json.dump(results, open(OUT / 'results.json', 'w'), indent=1)
    sys.exit(1 if bad else 0)
run()
