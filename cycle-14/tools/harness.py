"""Shared helpers for Cycle 11 browser tests. Guest mode with a seeded device record; network (fonts, CDNs, Firebase) blocked."""
import json, pathlib, uuid
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:8767/index.html'
GUEST_KEY = 'gradacus-guest-state'

def course(code, grade, credits=3, **kw):
    d = {'id': str(uuid.uuid5(uuid.NAMESPACE_DNS, code + str(grade) + str(kw))), 'code': code, 'credits': credits, 'grade': grade,
         'included': True, 'replaced': False, 'repeatOf': None}
    d.update(kw); return d

def sem(n, codes):
    return {'id': 'sem-%d' % n, 'number': n, 'label': 'Semester %d' % n, 'codes': codes}

def state(courses, sems, prior=('', ''), program='136', current=None):
    return {'schemaVersion': 3, 'program': program, 'priorCgpa': prior[0], 'priorCredits': prior[1], 'courses': courses,
            'planner': {'program': 'CSE' if program == '136' else 'CS', 'activeSemesterId': None, 'roadmapSeeded': True,
                        'currentSemester': current, 'semesters': sems}, 'customCourses': {}}

def rich_state():
    """Four recorded semesters (one incomplete), a retake, a graded course outside the roadmap, one planned semester."""
    first = course('CSE220', 'C', replaced=True, included=False)
    cs = [course('ENG101', 'B+'), course('MAT110', 'B'), course('CSE110', 'A-'), course('PHY111', 'C+'),
          course('ENG102', 'A'), course('MAT120', 'B-'), course('CSE111', 'A'), course('PHY112', 'B'),
          first, course('CSE220', 'B+', repeatOf=first['id']),
          course('MAT215', 'A-'), course('STA201', 'B+'), course('CSE230', 'A'),
          course('CSE250', ''), course('CSE260', 'B'),
          course('HUM103', 'A-')]                                   # graded, not placed in any semester
    sems = [sem(1, ['ENG101', 'MAT110', 'CSE110', 'PHY111']), sem(2, ['ENG102', 'MAT120', 'CSE111', 'PHY112']),
            sem(3, ['CSE220', 'MAT215', 'STA201', 'CSE230']), sem(4, ['CSE250', 'CSE260']),
            sem(5, ['CSE221', 'CSE251'])]
    return state(cs, sems, prior=('3.20', '18'), current=4)

FREEZE_TIME = None
def launch(p, width=1366, height=900, seed=None):
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1, accept_downloads=True)
    def route(r):
        u = r.request.url
        if u.startswith('http://127.0.0.1'): return r.continue_()
        return r.abort()
    ctx.route('**/*', route)
    errs = []
    pg = ctx.new_page()
    if FREEZE_TIME: pg.clock.set_fixed_time(FREEZE_TIME)       # Cycle 14: greetings and dates depend on the clock; style comparisons must not
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append('console.error: ' + m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text and 'Failed to load resource' not in m.text and 'Firebase failed to initialise' not in m.text else None)
    if seed is not None:
        # Cycle 13: seed only when nothing is stored yet, so a reload in a test shows what the app itself saved.
        pg.add_init_script("if (!localStorage.getItem(%s)) { localStorage.setItem(%s, %s); } localStorage.setItem('gradacus-onboarded','1')" % (json.dumps(GUEST_KEY), json.dumps(GUEST_KEY), json.dumps(json.dumps(seed))))
    pg.goto(BASE); pg.wait_for_timeout(500)
    pg.click('#guestBtn'); pg.wait_for_timeout(500)
    if pg.evaluate("(()=>{const o=document.getElementById('onboardOverlay');return !!o && !o.hidden && getComputedStyle(o).display!=='none'})()"):
        pg.click('text=Explore Without Setting Up'); pg.wait_for_timeout(300)
    return b, ctx, pg, errs


def plan_state():
    """History in semesters 1-3, current semester 4; plan: 5 = CSE221, CSE250, CSE331 ; 6 = CSE320 ; 7 empty."""
    cs = [course('ENG101', 'B+'), course('MAT110', 'B'), course('CSE110', 'A-'), course('PHY111', 'C+'),
          course('CSE111', 'A'), course('MAT120', 'B-'), course('ENG102', 'A'), course('PHY112', 'B'),
          course('CSE220', 'B+'), course('CSE230', ''), course('CSE260', '')]
    sems = [sem(1, ['ENG101', 'MAT110', 'CSE110', 'PHY111']), sem(2, ['CSE111', 'MAT120', 'ENG102', 'PHY112']), sem(3, ['CSE220']),
            sem(4, ['CSE230', 'CSE260']), sem(5, ['CSE221', 'CSE250', 'CSE331']), sem(6, ['CSE320']), sem(7, [])]
    return state(cs, sems, prior=('3.10', '24'), current=4)
