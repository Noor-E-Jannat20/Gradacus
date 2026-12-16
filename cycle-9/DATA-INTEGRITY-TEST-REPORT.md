# Data integrity test report (Cycle 9)

Run: `npm test` (Vitest, Node). **390 tests pass** (265 existing + 125 new). Source: `src/integrity-core.test.js` (68), `src/sync-reliability.test.js` (57, partly covered in the sync report). Browser checks: `cycle-9/browser-click-through.txt`.

## What is validated

| Data | Rule | Where enforced | Tested |
|---|---|---|---|
| Credits | number, above 0, at most 30; text such as `3abc`, `1e500`, `NaN`, empty, negative rejected | entry (never stored) and calculation | unit (14 cases), browser G2 |
| Grade | one of A+ to F or empty; unknown letters excluded and reported | calculation, inspection | unit, browser |
| Previous CGPA | empty or 0 to 4 | entry and calculation | unit, browser G3 (a value of 9 is not stored and does not change the CGPA) |
| Previous credits | empty or 0 to 400 | same | unit |
| Previous record incomplete | only one of the two filled: reported ("used together"), not silently ignored | calculation, notice | unit, browser G3 |
| Program | `136` or `124`; a missing one is restored from the roadmap, an unknown one is reported not guessed | load repair, inspection | unit |
| Courses | ids unique (exact duplicates dropped, different same-id records kept with a new id); non-records dropped | load repair | unit (6) |
| Semesters | ids unique, `codes` an array without duplicates, active semester exists | load repair | unit |
| Deadlines | ids unique; `reminders` positive numbers; `subtasks` array; progress 0 to 100; invalid or missing `due` reported | load repair, inspection | unit |
| Deadline preferences | urgent window 24/48/72, default reminders positive numbers, period above 0, view list/calendar | load repair | unit |
| Writable shape | `courses`, `planner.semesters`, `deadlines.items` arrays; serialisable; at most 900 KB | before every write; server rules | unit, rules test (not run, see below) |
| User preferences, profile | already sanitised by `preferences-core` and `profile-core` (Cycles 5 to 7, tests unchanged) | existing | existing 265 |

## Historical records
`repairShape` is tested to leave a replaced failed attempt, its retake, a withdrawn course and the previous record untouched (`preserves historical records`), and never to alter an invalid credit or grade value (`does NOT change invalid credits or grades`).

## Behaviour changes a reviewer should know about
- A previous CGPA outside 0 to 4, or credits outside 0 to 30, that were already saved are now **left out of the CGPA and shown as such**, where before they were counted. Realistic records are unaffected.
- A previous CGPA without previous credits (or the reverse) was always ignored; it is now said so.
- Deadlines with an unparseable date are reported by `inspectState` but **are not yet surfaced in the Deadlines screen** (see limitations).

## Mutation check (do the tests detect breakage?)
Four deliberate breakages of `persistence-core.js` were each caught: ignoring the revision check (9 failures), dropping recognition of an own earlier write (1), letting a conflict keep writing (7), removing the "identical data" skip (2). Restored afterwards; all pass.
