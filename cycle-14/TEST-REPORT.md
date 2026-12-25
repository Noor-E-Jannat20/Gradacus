# Final regression and test results (Cycle 14). All executed unless marked.
| Suite | Result | Log |
|---|---|---|
| Unit (Vitest), whole project | **784 / 784** (25 files: 733 inherited from Cycle 13, plus 24 migration, 19 wiring/removal and 8 curriculum guard tests) | `regression/unit-tests.txt` |
| Cycle 14 migration, headless Chromium + fake Firebase | **47 / 47** | `regression/cycle14-migration-browser.txt` |
| Cycle 13 customisation browser suite | **98 / 98** | `regression/cycle13-browser.txt` |
| Cycle 12 browser suite | 55 / 56 with the original script (P4 data-dependent, see OUTSTANDING 15); **56 / 56** with the updated copy | `regression/cycle12-browser-original-suite-1-data-dependent-failure.txt`, `regression/cycle12-browser-updated-copy.txt` |
| Cycle 11 browser suite | **47 / 47** via a patched copy outside the project (original script crashes on one screenshot, pre-existing) | `regression/cycle11-browser-patched-copy.txt` |
| Cycle 9 account/sync browser suite (fake Firebase) | **77 / 77** | `regression/cycle9-browser.txt` |
| Visual regression (computed style + pixels, 24 states, Chromium) | 0 differences after each CSS batch and after dead-code removal | `css-regression-log.txt` |
| Production build | succeeded | `regression/build.txt` |
| **Firestore emulator tests** | **NOT RUN** (network) | SECURITY-VERIFICATION.md |
| **Real Firebase staging** | **NOT RUN** | STAGING-RUNBOOK.md |
| **Real devices / Firefox / Safari / screen readers** | **NOT RUN** | DEVICE-AND-BROWSER-TESTING.md |

## Tests changed in Cycle 14, and why
- `scenario-core.test.js`: 17 uses of `CSE320` replaced by `CSE370` as "a course that needs CSE221" (the catalogue lists no prerequisite for CSE320, so the old example was the dataset error). 3 chain tests updated to CSE220 needing CSE111 and CSE230; new values (earliest semesters 5/6/7/8) were derived by hand from the data first.
- `plan-core.test.js`: 4 tests given CSE230 as completed/planned where CSE220 is involved, and one mixed-state example moved from CSE330 to CSE220.
- No assertion was loosened; each still checks the same behaviour.
## Bugs found by these tests and fixed during the cycle
Close handler of the dialog's ✕ button bypassed cleanup (found by reading `rmOpenModal`, before the first test run); the sign-in toast covered the dialog buttons; time-of-day greeting and unordered custom properties produced false CSS diffs in the first instrument (instrument fixed, not the CSS).
