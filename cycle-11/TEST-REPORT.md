# Cycle 11 test report

Every line below was executed in this build environment. Nothing was run on a physical device.

## Automated unit tests: `npx vitest run`
**550 passed, 0 failed** (19 files). Cycle 10 had 464; 86 are new. Full list: `test-results.txt`.

| New file | Tests | What it proves |
|---|---|---|
| `insights-core.test.js` | 47 | Worked example by hand; **400 random record sets** each checked against an independent CGPA written in the test (reconciliation, every row accounted for once, credits add up); missing grades, planned semesters, retakes, duplicates, unusable values; comparisons stay within the student's own periods; sufficiency thresholds; every observation has a period, a basis and real semesters; **wording ban** across partial, retake, unplaced and invalid scenarios; observations change when records change; the input is never modified |
| `insights-view.test.js` | 26 | Empty and thin states; table figures equal the model; chart has title, description, labelled axes, shape and line-style distinctions, open marker for unfinished semesters, a scale note when the axis does not start at zero, values plotted in the right direction; **HTML escaping** of course codes; same digits as the CGPA tab |
| `insights-wiring.test.js` | 10 | One CGPA arithmetic in `app.js` and none in the new modules; the Insights glue never assigns to `state` and never saves; the modules touch no storage, network or DOM; placed in the CGPA page before Course History with five nav tabs still; scripts load before `app.js` |
| `computestats-regression.test.js` | 3 | The Cycle 10 `computeStats` and the new one return **exactly equal** results on **5,000** random record sets (previous record valid and invalid, bad credits, unknown grades, replaced and switched-off courses) |

**Mutation check.** Four deliberate breakages were each caught: counting an F as earned, removing the "first listing wins" placement rule, dropping unplaced rows from the reconciliation, and removing HTML escaping. Restored afterwards.

## Browser tests (headless Chromium emulation): `cycle-11/browser-tests/run.py`
**47 passed, 0 failed**, on the source and again on the **production build (`dist`)**. Output: `browser-tests/output.txt`, `output-dist.txt`. They cover:
- Figures: every semester's GPA, credits and CGPA-after compared with an independent Python calculation; "All records today" equals the CGPA tab, the dashboard (3.31, unchanged from Cycle 10) and the independent total.
- Live updates: grading a missing course, changing the previous CGPA, an invalid previous CGPA, and editing while the section is collapsed all update the history correctly.
- Read-only: viewing, comparing and collapsing leave the saved record byte-identical.
- Comparison: correct figures, focus kept on the selector, same period twice explained, only the student's own periods offered, caveat for an unfinished semester.
- Empty and thin states: no grades; grades with no roadmap semester; one semester; unusable values.
- Structure: a caption on every table, a label on every selector, title and description on the chart, named scroll regions, no duplicate ids, heading order, keyboard open and close of the section.
- Phone (390 px): no sideways page scroll, nothing wider than the screen outside a scroll region, tables turn into labelled cards, selectors at least 44 px tall, chart text at least 10 px on screen, chart starts at the latest semester with a hint.
- No console or page errors on desktop, phone, or with bad data.

## Regression
- `cycle-9/browser-tests/run.py` (account sign-up and sign-in, saving, offline, conflicts, migration, export, deletion, against a stand-in for Firebase): **77 passed, 0 failed, 0 page errors** with the Cycle 11 code. Output: `regression-cycle9-browser.txt`.
- Cycle 10's planner unit tests are part of the 550. Its browser scenario scripts are not in the archive and were **not** re-run.

## Build
`npm run build`: succeeded; both new files are in `dist` with cache-busting hashes; service worker precache 27 entries. Output: `build-results.txt`.

## Contrast
Computed from the style tokens (`contrast-check.txt`): text pairs 5.45 to 12.38 (need 4.5); chart lines and bars 4.01 to 7.19 (need 3).

## Not done
Physical phone or tablet, other browsers, screen readers, print, long (many-semester) real data in the browser. No automated accessibility engine was available offline, so accessibility results are structural checks plus the contrast calculation, not a full audit.
