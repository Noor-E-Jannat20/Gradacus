# Cycle 11: modified and new files

| File | Change |
|---|---|
| `insights-core.js` (new, 447 lines) | Pure model: history, progression, comparison, observations. Takes the app's rules by injection |
| `insights-view.js` (new, 243 lines) | HTML/SVG builders: tables, CGPA chart, credit bars, distribution, comparison, empty states |
| `app.js` (about 112 changed lines) | `tallyCourses()` and `priorInit()` extracted from `computeStats()` (same arithmetic, same order); Insights glue (`insContext`, `insModel`, `insRender`, chart scroll); two calls to `insRender()` |
| `index.html` | One `<details id="insightsPanel">` in the CGPA page before Course History; two script tags. Navigation unchanged |
| `styles.css` | A "Cycle 11" block (parchment tokens only) |
| `src/insights-core.test.js`, `src/insights-view.test.js`, `src/insights-wiring.test.js`, `src/computestats-regression.test.js` (new) | 86 new unit tests |
| `src/fixtures/computeStats.cycle10.js` (new) | The Cycle 10 text of `computeStats`, as the reference for the regression test. Not loaded by the app |
| `cycle-11/` (new) | This report set, `browser-tests/`, `screenshots/`, `test-results.txt`, `build-results.txt`, `contrast-check.txt`, `regression-cycle9-browser.txt` |
| `package.json`, `firebase.json`, `firestore.rules`, `persistence-core.js`, `integrity-core.js`, authentication, Firebase code | **Not changed** |

Cycle 10 folders and notes are untouched. No academic record, calculation rule, preference or saved field was added or changed.
