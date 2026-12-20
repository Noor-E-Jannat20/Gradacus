# Cycle 12: modified and new files

| File | Change |
|---|---|
| `scenario-core.js` (new) | Pure logic: grade scenarios, plan scenarios, prerequisite chains, guidance. Takes the app's rules by injection |
| `scenario-view.js` (new) | HTML builders for the forms, results, explanations, steps, prerequisite chain and guidance |
| `app.js` | **Removed** the earlier Grade Scenario code (`fillWhatIf`, `runWhatIf`). **Added** the scenario glue (between the markers "Scenario tools (Cycle 12)" and "end of scenario tools"): in-memory scenario state, form handling, rendering, guidance inputs. Two calls to `scRenderAll()` (CGPA recalculation, roadmap render). `computeStats`, `tallyCourses` and `priorInit` are unchanged from Cycle 11 |
| `index.html` | Removed the old Grade Scenario panel; added the Scenario Explorer panel (CGPA page, above Insights) and the Plan Scenarios panel (Degree Roadmap page); two script tags. Navigation unchanged (five tabs) |
| `styles.css` | A "Cycle 12" block (parchment tokens only; reuses the Insights table classes) |
| `src/scenario-core.test.js`, `src/scenario-view.test.js`, `src/scenario-wiring.test.js` (new); `src/insights-wiring.test.js` | 132 new unit tests; the Insights wiring test's end marker moved because the block it ended at was removed |
| `cycle-12/` (new) | This report set, `browser-tests/` (suite plus `plan_state` fixture), `screenshots/`, `test-results.txt`, `build-results.txt`, `regression-*.txt` |
| `plan-core.js`, `plan-view.js`, `insights-*.js`, `integrity-core.js`, `persistence-core.js`, authentication, Firebase code, `firestore.rules`, `package.json` | **Not changed** |

No academic record, saved field, calculation rule or preference was added or changed. Cycle 9, 10 and 11 folders are untouched.
