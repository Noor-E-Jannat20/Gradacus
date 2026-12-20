"""Clean dashboard captures of extra configurations (no dialog open). Usage: python3 cycle-13/browser-tests/shots_extra.py"""
import sys, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).parent))
from harness import *
from run_helpers import named_state, IDS
OUT = pathlib.Path(__file__).parent.parent / 'screenshots'
cfg = {
 'desktop-planning-first-grades-hidden.png': (1366, 900, {'dashboard': {'order': ['deadlines','semester','standing','progress','metrics','grades','quick'], 'hidden': ['grades']}}),
 'desktop-only-one-section.png': (1366, 900, {'dashboard': {'hidden': IDS[:6]}}),
 'desktop-results-first.png': (1366, 900, {'dashboard': {'order': ['standing','progress','metrics','grades','semester','deadlines','quick']}}),
 'phone-sparse.png': (390, 844, {'dashboard': {'hidden': ['progress','metrics','deadlines']}}),
}
with sync_playwright() as p:
    for name, (w, h, prefs) in cfg.items():
        s = named_state(); s['prefs'] = prefs
        b, ctx, pg, errs = launch(p, w, h, seed=s); pg.wait_for_timeout(500)
        pg.screenshot(path=str(OUT / name), full_page=True); print(name, errs); b.close()
