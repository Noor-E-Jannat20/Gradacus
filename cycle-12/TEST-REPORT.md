# Cycle 12 test report

## Executed successfully

- `node --check app.js` — passed.
- `node --check scenario-core.js` — passed.
- `node --check plan-core.js` — passed.
- Four direct Node smoke cases for the new pure scenario core — passed (weighted multi-course calculation, invalid credits, duplicate course rows, empty baseline).
- One direct Node smoke case for a temporary `PlanCore.placeCourse()` move and rebuilt roadmap model — passed.

## Not executed / blocked

- Full Vitest suite: not run. `npm test` reported `vitest: not found`.
- Dependency installation: `npm ci --ignore-scripts --no-audit --no-fund` timed out; the install did not provide the required test/build executables.
- Vite production build: not run because `vite` was unavailable.
- Browser regression and screenshots: not completed. A Playwright navigation attempt to the local development server was blocked with `ERR_BLOCKED_BY_ADMINISTRATOR`.
- Physical-device usability: not performed.

Cycle 11's baseline was 550 unit tests, 47 Cycle 11 browser checks and 77 Cycle 9 browser checks, as documented in the supplied Cycle 11 notes. Those are historical baseline results, not Cycle 12 test results.
