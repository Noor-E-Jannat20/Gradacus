# Cycle 12 test report

Everything below was executed in this build environment. **Nothing was run on a physical device.** Browser results are headless-Chromium emulation (desktop 1366 x 900 and phone 390 x 844).

## Unit tests: `npx vitest run`
**682 passed, 0 failed** (22 files). Cycle 11 had 550; 132 are new. Full list: `test-results.txt`.

| New file | Tests | What it proves |
|---|---|---|
| `scenario-core.test.js` | 82 | Worked examples by hand; **500 random grade scenarios** matched to an independent CGPA written in the test; every kind of step (different grade, different credits, repeat, proposed course); the repeat policy (the repeat replaces the earlier attempt, a lower repeat still replaces it, no repeat of an ungraded or already replaced course, no double repeat); invalid grades and credits (every refusal reason and message); a deleted course; **deeply frozen records and plans** (any write would throw) plus byte-identical records afterwards; plan scenarios: leave out, postpone, add, blocked moves with the roadmap's own reason, full and past semesters, newly flagged and resolved problems, credit figures that add up, steps in order; prerequisite chains over **every course in the curriculum** (all prerequisites listed, order respects prerequisites, earliest semester strictly after prerequisites), looping data, unknown and custom courses, "none listed"; guidance (every kind, its evidence, order, cap, no duplicates, no motivational or pressuring wording); every explanation names records, assumptions, rule, what is missing, and never claims certainty |
| `scenario-view.test.js` | 31 | Forms show exactly the fields for each kind, each labelled; error as an alert; Add disabled when nothing can be chosen; results labelled Hypothetical with Recorded and scenario columns, direction in words as well as arrows, same two-decimal figures as the model; tables captioned with data labels; HTML escaping of typed course codes; steps with named Remove buttons and "Not applied" reasons; prerequisite display |
| `scenario-wiring.test.js` | 19 | The glue never saves, never touches storage or the network, never assigns to `state` or to a record field (only to the scenario's own form objects); the earlier live-mutating panel is gone; one CGPA arithmetic in the app and none in the new modules; the modules touch no storage, network or DOM and use no AI or external service; plan scenarios use the roadmap's own placement check; panels sit in the right pages with five nav tabs; error lines are never removed from under a button being pressed |

**Mutation check.** Five deliberate breakages were each caught: working on the real records instead of copies (6 failures), a repeat that does not retire the earlier attempt (5), a plan scenario that edits the saved semesters (2), a prerequisite order that ignores the chain (3), a past semester that can be edited (1). Restored afterwards.

## Browser tests: `cycle-12/browser-tests/run.py`
**56 passed, 0 failed** on the source and on the **production build (`dist`)** (`output.txt`, `output-dist.txt`). They drive the real app in guest mode:
- Results: the hypothetical CGPA after a grade for an ungraded course, and after a repeat + a proposed course + different credits **together**, equal an independent Python calculation; the proposed semester's own GPA; the recorded CGPA beside it and unchanged.
- **Records untouched:** the saved record in browser storage and the live records are byte-identical before and after every grade and plan step, after discarding, and after guidance buttons are used; the Degree Roadmap overview text is unchanged while scenarios run.
- Explanations: all four sections present; previous record, changed course, assumptions and arithmetic named; repeat policy stated.
- Refusals: invalid credits and a missing grade are refused inline with a reason, and the message disappears when corrected; a step whose course was deleted is flagged "Not applied"; a postponement that something later needs is refused with the roadmap's reason; a course with a missing prerequisite can be added and appears under "Newly flagged".
- Plan: credits planned drop by 3 and credits not planned rise by 3 when a course is left out; semester loads; where the plan ends in words; discard restores the idle state.
- Prerequisites: a chain with completed and planned parts, the order, the earliest semester as a lower bound; "none listed"; completed course.
- Guidance: names a specific record fact; its button opens the right tool pointed at that course, changing nothing.
- Lifecycle: scenario survives moving between tabs, vanishes on reload, follows later changes to the real records.
- Phone (390 px): no sideways scrolling, nothing overflowing, **every control at least 44 px tall**, result tables turn into labelled cards, on both pages.
- No console or page errors on either page, desktop or phone, or with no records.

## Regression
- Cycle 11 browser suite (Academic Insights), run from a patched copy because one screenshot clip fell outside the viewport once the new panel sat above Insights: **47 passed, 0 failed** (`regression-cycle11-browser.txt`). The patch touched only that screenshot call.
- Cycle 9 browser suite (accounts, saving, sync, conflicts, migration, export, deletion): **77 passed, 0 failed, 0 page errors** (`regression-cycle9-browser.txt`).
- Cycle 10's browser scripts are not in the archive and were **not** re-run; its unit tests are part of the 682.
- `computeStats` is unchanged since Cycle 11; its before/after regression test (5,000 random record sets) still passes.

## Build
`npm run build` succeeded; both new files are in `dist` with cache-busting hashes; service worker precache 29 entries (`build-results.txt`).

## Bugs found by this testing (and fixed)
1. The scenario scripts were first not loaded at all because a string replacement matched nothing (the existing tag has a cache-busting query). Found by the first render check.
2. A hint to clear a stale error message on blur shifted the Add button from under the pointer during a click, so the click could be lost. Found by the G5 browser check; errors now clear only on a select change or typing.
3. A sample prerequisite scenario assumed a gap that was not there (CSE422's prerequisite is planned); the test now uses CSE427, whose second prerequisite really is missing.

## Not done
Physical phone or tablet; other browsers; screen readers; print; account-mode checks specific to scenarios; the Cycle 10 browser scripts. No automated accessibility engine was available offline.
