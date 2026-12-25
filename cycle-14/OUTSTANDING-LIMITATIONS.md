# Outstanding limitations (end of Cycle 14)

## Blocks release (not done in this environment; must be done by the release owner)
1. **Firestore emulator tests never executed** (19 written). Run `npm run test:rules` with internet access. See SECURITY-VERIFICATION.md.
2. **Real-Firebase staging run not performed.** See STAGING-RUNBOOK.md.
3. **No real-device, Firefox, Safari or screen-reader testing.** See DEVICE-AND-BROWSER-TESTING.md.
4. **Curriculum data is partly verified.** 26 of 61 courses' prerequisites were checked, 20 confirmed. Re-check the live department catalogue before release; stored copies were used.

## Product limitations
5. Guest import covers course history only, by exact course code. Planner, deadlines, previous CGPA, profile and preferences stay on the device and can be downloaded. A reliable merge would need a course-equivalence source from the university, which does not exist in this project.
6. The import was not tested against a server-side refusal (size or revision) or on real Firebase.
7. Soft prerequisites (SP) in the department catalogue are not modelled; four courses carry an earlier, unverified value (CSE250, CSE341, CSE421, CSE423 disagrees between sources).
8. CS programme: the dataset treats PHY112, MAT120, MAT215, MAT216, STA201 as compulsory where the official page lists them as recommended. Elective-selection rules are undocumented. Only CSE and CS exist.
9. The curriculum dataset has no offering schedule (which semester a course is offered).

## Technical debt
10. 718 `!important` and 240 multiply-declared selectors remain in `styles.css`; the visual comparison covers 24 states in Chromium only (no hover/focus/print/dark).
11. `src/compute.js` is a second CGPA implementation tested in place of the production one in `app.js`; unify in a future cycle.
12. `app.js` is a large multi-purpose file sharing globals with other classic scripts.
13. Hosting headers (CSP, frame, referrer policy) are not defined (Cloudflare Pages).
14. The Cycle 11 browser script crashes on one clipped-screenshot call in this environment (also on the Cycle 12 archive); its logic was run as a patched copy (47/47).
15. The Cycle 12 browser script contains one expectation (P4) tied to a corrected dataset error; the updated copy is `browser-tests/regression-cycle12/run.py` (56/56). The original in `cycle-12/` is left as delivered and now fails that one check.
16. Cycle 10's browser scripts are not in the archive and were not re-run.
