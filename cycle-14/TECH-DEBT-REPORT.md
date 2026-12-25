# CSS and JavaScript technical debt report (Cycle 14, §3 and §4)

## CSS: what was measured (`scripts/css-audit.mjs`, postcss AST)
| | Cycle 13 | After Cycle 14 | Change |
|---|---|---|---|
| File size | 159,802 B | 147,460 B | −7.7% (includes the new import dialog's styles) |
| Rules | 1,560 | 1,482 | −78 |
| Declarations | 5,087 | 4,579 | −508 |
| `!important` | 810 (15.9%) | 718 (15.7%) | −92 |
| Selectors declared in more than one rule | 259 | 240 | −19 |
| Conflicting declarations (same selector, same property, different value) | 493 | 272 | −221 (−45%) |
| Production CSS (gzip) | 26.9 kB | 25.0 kB (build output) | |

## CSS: what was changed, and the proof
1. **Provably dead declarations removed (330).** Rule: an earlier declaration is removed only if, for *every* selector it serves, a later rule in the *same at-rule context* with the *same selector text* (hence same specificity) sets the same property with equal or higher importance. Excluded on purpose: custom properties, shorthand/longhand pairs, and later values using `var()`, `clamp()`, `min()`, `max()`, `env()`, `dvh/svh/lvh`, `color-mix`, `oklch`/`lab` (a browser that does not understand them would fall back to the earlier value). Script: `scripts/css-dead-decls.mjs`.
2. **Rules of removed components deleted (83 + 3 declarations)**: `.comet-dial*`, `.db-dial*`, `.stroke-text*`, `.dl-viz*`, `.vz-*` (their only producers were deleted; see below). Script: `scripts/css-remove-selectors.mjs`.
3. Applied in **batches**, verified after each with `tools/style_snapshot.py`: the computed style of **every element and `::before`/`::after`** in **24 states** (10 app states × 2 viewport widths 1366/390, plus welcome and sign-up screens), and a full-page pixel diff.
   Result: **0 computed-style differences and pixel-identical in all 24 states after batch 1, after batch 2, and after the dead-code removal** (where the only differences are the 6 deleted elements). Logs: `css-regression-log.txt`.
   The instrument was itself corrected twice before it was trusted: Chromium lists custom properties in random order (now sorted), and greetings depend on the clock (now frozen). A–B baseline runs show 0 differences.

## CSS: what was NOT changed, and why
- **718 `!important` remain.** Most are override layers from earlier cycles (the 7 "Cycle N" blocks). Removing one changes which rule wins and needs selector-by-selector proof (specificity, order and context). The same instrument can verify each batch; do it in a future cycle by block, not globally.
- 240 selectors are still declared in several rules; 3 newly dead declarations appeared after the last pass (`css-dead-decls.mjs` reports them).
- Coverage limit of the proof: states not in the 24 (hover, focus, active, `:disabled`, print, dark mode, scenario/insights sub-views, deadline calendar views) were not compared. Removed declarations were same-selector overrides, so those states are expected to be unaffected, but that is reasoning, not measurement.
- Two engines (Firefox, WebKit) were not available; comparisons are Chromium only.

## JavaScript and assets: what was investigated
| Candidate | Verdict | Evidence |
|---|---|---|
| `rubber-segment.js` | **Live. Kept.** | Builds the main navigation (`app.js` calls `window.RubberSegment(host, …)`, with a plain-button fallback). Guard test added. |
| `renderViz()` + `#dlViz` + its click handler | **Removed** | One occurrence (its definition), no caller, no string-built call, element always empty and `hidden`. `.vz-*`/`.dl-viz` CSS removed with it. |
| `comet-dial.js`, `#dbDial` | **Removed** | `CometDial` has no call site; the element was never populated and was always `hidden`. |
| `stroke-text.js` and the GSAP + ScrollTrigger CDN scripts | **Removed** | `StrokeText` has no call site (a comment in `app.js` says the wordmark animation was retired); nothing else mentions gsap. Page no longer makes two third-party requests. |
| `src/cgpa.js`, `firebase.js`, `refresh.js`, `state.js`, `ui.js`, `src/util/escape.js` | **Removed** | No importer anywhere (app, tests, vite, HTML); `cgpa.js` imported `./planner.js` and `./deadlines.js`, which do not exist; no dynamic `import()`/`eval`; not referenced by any non-cycle document. The Cycle 9 note that called them unsafe legacy save paths is now moot. |
| `firebase` npm dependency | **Kept** | Peer dependency of `@firebase/rules-unit-testing` (needed by `npm run test:rules`). Guard test added. |
| `src/compute.js` (a second CGPA implementation) | **Kept, reported** | Used only by its own test file; production CGPA is in `app.js`. These tests therefore do **not** protect the production calculation. Unifying them is a future cycle (it must not create a third implementation). |

Verification of the removals: unit suite, the aligned style comparison (only the 6 deleted elements differ), all browser suites, production build (precache 715.8 → 707.5 KiB after the curriculum data grew).
Guard tests (`src/cycle14-wiring.test.js`) stop removed files returning and stop the kept ones being deleted.

## Known remaining debt
`app.js` is ~3,400 lines mixing shell, CGPA calculator and the deadline tracker; shared globals between classic scripts; duplicate CGPA code in `src/compute.js`; unused CSS classes were not audited beyond the removed components.
