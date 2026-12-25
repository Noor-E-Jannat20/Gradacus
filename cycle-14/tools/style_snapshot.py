"""Visual-regression instrument for CSS work (Cycle 14).
   snapshot:  python3 style_snapshot.py snap  <outdir>          dump every element's COMPUTED style (+ ::before/::after) and a full-page PNG for each state
   compare:   python3 style_snapshot.py cmp   <baseA> <after> [<baseB>]   exact comparison; <baseB> is a second baseline run used to ignore anything that differs between two identical runs (animation timing)
   Serve the project on 8767 first. This is browser emulation (headless Chromium), not a device."""
import sys, json, pathlib, hashlib
import harness
from harness import *
harness.FREEZE_TIME = '2026-12-23T11:00:00'

JS = r"""() => {
  const out = {els: [], styles: {}};
  const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16); };
  const dump = (cs) => { const a = []; for (let i = 0; i < cs.length; i++) a.push(cs[i] + ':' + cs.getPropertyValue(cs[i])); a.sort(); return a.join(';'); };
  const reg = s => { const h = fnv(s) + s.length; if (!out.styles[h]) out.styles[h] = s; return h; };
  [...document.querySelectorAll('body, body *')].forEach((el, i) => {
    const key = i + ':' + el.tagName.toLowerCase() + (el.id ? '#' + el.id : '');
    out.els.push([key, reg(dump(getComputedStyle(el)))]);
    ['::before', '::after'].forEach(p => { const c = getComputedStyle(el, p); if (c.content && c.content !== 'none' && c.content !== 'normal') out.els.push([key + p, reg(dump(c))]); });
  });
  return out;
}"""

def named_state():
    s = rich_state(); s['profile'] = {'preferredName': 'Ayesha', 'interests': '', 'gradYear': None, 'goals': '', 'onboarding': {'status': 'done', 'updatedAt': '2026-12-01T00:00:00.000Z'}}
    s['deadlines'] = {'items': [], 'courses': [], 'customTypes': [], 'prefs': {}}
    return s

def states():
    # (name, prefs or None, action) ; action(pg) prepares the state. Every state is captured at both viewports.
    def goto(page): return lambda pg: (pg.evaluate("p => gotoPage(p)", page), pg.wait_for_timeout(500))
    def settings(pg): pg.evaluate('window.dlOpenSettings()'); pg.wait_for_timeout(500)
    def profile(pg): pg.evaluate("window.gradacusProfile.openProfile()"); pg.wait_for_timeout(500)
    def newdl(pg): pg.evaluate("gotoPage('page-deadlines')"); pg.wait_for_timeout(300); pg.click('#dlAddBtn'); pg.wait_for_timeout(500)
    return [
      ('dashboard', {}, lambda pg: None),
      ('dashboard-compact-larger', {'density': 'compact', 'textSize': 'larger'}, lambda pg: None),
      ('dashboard-custom-layout', {'dashboard': {'order': ['deadlines', 'semester', 'standing', 'progress', 'metrics', 'grades', 'quick'], 'hidden': ['grades']}}, lambda pg: None),
      ('cgpa', {}, goto('page-cgpa')),
      ('planner', {}, goto('page-planner')),
      ('deadlines', {}, goto('page-deadlines')),
      ('links', {}, goto('page-links')),
      ('settings', {}, settings),
      ('profile-editor', {}, profile),
      ('new-deadline-dialog', {}, newdl),
    ]

def run_snap(outdir):
    out = pathlib.Path(outdir); out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        for w, h, vp in [(1366, 900, 'desk'), (390, 844, 'phone')]:
            for name, prefs, act in states():
                s = named_state()
                if prefs: s['prefs'] = prefs
                b, ctx, pg, errs = launch(p, w, h, seed=s)
                pg.wait_for_timeout(900)
                act(pg); pg.wait_for_timeout(700)
                data = pg.evaluate(JS)
                (out / f'{name}.{vp}.json').write_text(json.dumps(data))
                pg.screenshot(path=str(out / f'{name}.{vp}.png'), full_page=True)
                b.close()
        # signed-out screens
        for w, h, vp in [(1366, 900, 'desk'), (390, 844, 'phone')]:
            b = p.chromium.launch(); ctx = b.new_context(viewport={'width': w, 'height': h}); ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort())
            pg = ctx.new_page(); pg.clock.set_fixed_time(harness.FREEZE_TIME); pg.goto(BASE); pg.wait_for_timeout(1200)
            (out / f'welcome.{vp}.json').write_text(json.dumps(pg.evaluate(JS))); pg.screenshot(path=str(out / f'welcome.{vp}.png'), full_page=True)
            pg.click('#authSwitchBtn'); pg.wait_for_timeout(500)
            (out / f'signup.{vp}.json').write_text(json.dumps(pg.evaluate(JS))); pg.screenshot(path=str(out / f'signup.{vp}.png'), full_page=True)
            b.close()
    print('snapshot written:', len(list(out.glob('*.json'))), 'states')

def load(d): return {f.name[:-5]: json.loads(f.read_text()) for f in pathlib.Path(d).glob('*.json')}
def diff_state(a, b, noise=None):
    import re
    fix = lambda k: re.sub(r'#rmM\w+', '#modal', k)          # modal titles carry a random id
    A = {fix(k): v for k, v in a['els']}; B = {fix(k): v for k, v in b['els']}; bad = []
    for k in sorted(set(A) | set(B)):
        if noise and k in noise: continue
        if A.get(k) is None or B.get(k) is None: bad.append((k, 'element present in only one run', None)); continue
        if a['styles'][A[k]] != b['styles'][B[k]]:
            pa = dict(x.split(':', 1) for x in a['styles'][A[k]].split(';') if ':' in x); pb = dict(x.split(':', 1) for x in b['styles'][B[k]].split(';') if ':' in x)
            bad.append((k, 'style differs', {p: (pa.get(p), pb.get(p)) for p in set(pa) | set(pb) if pa.get(p) != pb.get(p)}))
    return bad
def diff_aligned(a, b):
    # Order-preserving comparison for when elements were deliberately removed: returns (deleted, added, changed).
    import re, difflib
    strip = lambda k: re.sub(r'^\d+:', '', re.sub(r'#rmM\w+', '#modal', k))
    ea = [(strip(k), a['styles'][h]) for k, h in a['els']]; eb = [(strip(k), b['styles'][h]) for k, h in b['els']]
    sm = difflib.SequenceMatcher(None, ea, eb, autojunk=False); deleted, added, changed = [], [], []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == 'delete': deleted += [x[0] for x in ea[i1:i2]]
        elif tag == 'insert': added += [x[0] for x in eb[j1:j2]]
        elif tag == 'replace': changed.append((ea[i1:i2][:3], eb[j1:j2][:3]))
    return deleted, added, changed

def run_cmp(da, db, dn=None):
    from PIL import Image, ImageChops
    A, B = load(da), load(db); N = load(dn) if dn else {}
    if '--align' in sys.argv:
        bad = 0; print(f"{'state':34}{'deleted':>9}{'added':>7}{'changed':>9}  pixel-diff  (deleted elements)")
        for name in sorted(A):
            d, ad, ch = diff_aligned(A[name], B[name])
            ia, ib = Image.open(pathlib.Path(da) / (name + '.png')).convert('RGB'), Image.open(pathlib.Path(db) / (name + '.png')).convert('RGB')
            px = 'size differs %s vs %s' % (ia.size, ib.size) if ia.size != ib.size else (lambda df: None if sum(1 for v in df.convert('L').getdata() if v > 8) <= 12 else df.getbbox())(ImageChops.difference(ia, ib))
            print(f'{name:34}{len(d):>9}{len(ad):>7}{len(ch):>9}  {"identical" if px is None else px}  {sorted(set(d))[:4]}')
            bad += len(ad) + len(ch) + (0 if px is None else 1)
        print('states with additions, style changes or pixel differences:', bad); sys.exit(0 if bad == 0 else 1)
    total = 0; report = []
    for name in sorted(A):
        noise = set(k for k, _ in diff_state(A[name], N[name])) if name in N else set()
        d = diff_state(A[name], B[name], noise); total += len(d)
        ia, ib = Image.open(pathlib.Path(da) / (name + '.png')).convert('RGB'), Image.open(pathlib.Path(db) / (name + '.png')).convert('RGB')
        if ia.size != ib.size: px = 'size differs %s vs %s' % (ia.size, ib.size)
        else:
            df = ImageChops.difference(ia, ib); n = sum(1 for v in df.convert('L').getdata() if v > 8)      # a few stray pixels = animation frame, not CSS
            px = None if n <= 12 else '%d pixels differ, bbox %s' % (n, df.getbbox())
        report.append((name, len(A[name]['els']), len(noise), len(d), px))
        for k, why, props in d[:6]: print('   DIFF', name, k, why, json.dumps(props)[:300])
    print(f"{'state':34}{'elements':>9}{'noise':>7}{'diffs':>7}  pixel-diff")
    for r in report: print(f'{r[0]:34}{r[1]:>9}{r[2]:>7}{r[3]:>7}  {"identical" if r[4] is None else r[4]}')
    print('TOTAL computed-style differences (excluding run-to-run noise):', total)
    sys.exit(0 if total == 0 and all(r[4] is None for r in report) else 1)

if __name__ == '__main__':
    if sys.argv[1] == 'snap': run_snap(sys.argv[2])
    else: run_cmp(*sys.argv[2:5])
