# Cycle 14 implementation notes
**Scope:** stabilisation and verification. No new academic feature, no redesign, no architecture change.

| Section | Delivered | Not delivered |
|---|---|---|
| §1 Firebase / Firestore | Audit; coverage map of the 19 emulator tests; staging runbook | **Execution** of the emulator tests and staging (blocked: network) |
| §2 Guest migration | `migration-core.js`, `migration.js`, Settings entry, tests, screenshots, documentation | Merge of planner/deadlines/priors (deliberately not attempted) |
| §3 CSS | Audit tooling; 330 provably dead declarations and 86 obsolete-component rules removed in verified batches; visual-regression instrument | Removal of the remaining `!important` layers |
| §4 JS audit | Evidence table; 8 files, one function, one element, 4 script tags removed; guard tests | Unifying the duplicate CGPA code |
| §5 Curriculum | Comparison with official sources; 8 prerequisite corrections; 2 electives added; verification record; confirmed-none display | Checking the other 35 courses; live-page re-check |
| §6 Devices | Test script and checklists; clear statement that none was run | Any actual device/Firefox/Safari/screen-reader test |
| §7 README | Rewritten | |

Changed existing code: `app.js` (import entry points, curriculum data note), `index.html` (scripts), `styles.css`, `plan-core.js` and `plan-view.js` (confirmed-no-prerequisite flag),
`brand-voice.js` (one message points to Settings), `src/data/curriculum.json` + generated `curriculum-data.js`. Authentication, Firebase integration, rules, calculations and records are untouched.
