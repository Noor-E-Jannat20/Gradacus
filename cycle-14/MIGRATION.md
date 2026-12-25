# Guest-to-account migration (Cycle 14, §2)

## The problem
Signing in to an account that already had records left the records made as a guest on the device, unreachable except in a guest session (Cycle 9 limitation 4).
Automatically merging was rejected: courses cannot be assumed equivalent, and an automatic merge can silently overwrite academic records.

## What now happens
When a student signs in, the account already has records, and a copy made as a guest exists on this device, a dialog **"Records saved on this device"** opens once for that device copy.
It can also be opened any time from **Settings → Your data → "Review records from this device"**. Closing it never changes anything.

1. **Review.** A table compares the account and the device (course records, course codes, semesters with planned courses, deadlines, previous CGPA/credits). Counts and entered values only; no CGPA is calculated.
   Device courses are sorted by **identical course code** (case and spaces ignored: `cse 110` = `CSE110`; nothing else is treated as the same course):
   - *Not in your account*: listed with checkboxes, pre-selected.
   - *In both, but not the same* (different grade, credits or number of attempts): the account's record is kept by default; the student can choose "Use this device's record" per course.
     Not offered if another account course is a retake of one of the account rows that would be removed.
   - *Already in your account*: listed, nothing to do.
   - *Not part of this import*: planner, deadlines, previous CGPA/credits, profile and preferences are named and explained. They are interlinked and are not merged.
2. **Confirm.** The exact changes are listed (added courses; replaced courses as "account's X becomes Y"). Back keeps the choices.
3. **Saving → Saved.** The change is written through the normal save queue. The dialog says "Saving…" until the server confirms, then "Saved to your account."
4. **Afterwards.** A download of the account's records from before the import. Removing the device copy is a separate, explicit step that warns what exists only in the device copy and offers a download first.

## Safety properties (and how each is checked)
| Property | Mechanism | Test |
|---|---|---|
| Never silently overwrites | Nothing is selected for replacement by default; `replace` is honoured only for a code that differs and is not blocked; confirm step lists replacements | unit: `migration-core.test.js` (refusal cases); browser C1–C4 |
| Preserves history | Rows keep their flags (`included`, `replaced`, `repeatOf`); incoming retake links are remapped, never dropped silently; colliding ids get new ids | unit: ids and retakes |
| Original guest copy preserved until confirmed | The dialog only reads the device copy; the only code path that removes it is the confirmed "remove" action, reachable only after "remove-ask" | unit guard (wiring); browser A6, R3, X2 |
| Recovery copy | The account state before the import is stored (`gradacus-premigration:<uid>`) before any change, and is downloadable | browser A7, A10 |
| Interrupted migration | Written through the existing save queue (unconfirmed copy kept on the device until the server confirms) | browser X1–X5 (offline), Y1–Y3 (closed mid-import, signed in again) |
| Idempotent | After an import every imported course reads "same"; re-running changes nothing; a half-finished import can be completed later | unit: idempotence; browser I1–I3, R0 |
| No invalid result | The result is refused if it has more integrity problems than the account had (existing `inspectState`) | wiring test; not triggered in browser tests |
| No new server surface | Uses the existing `data` field only | rules unchanged |

## Not covered (by design)
Deadlines, planner, previous CGPA/credits, profile, preferences. A student who needs those can download the device copy from the dialog. A reliable merge would need a
course-equivalence source from the university, which this project does not have.

## Tested with
Unit: 24 tests in `src/migration-core.test.js`, 19 wiring and removal guards in `src/cycle14-wiring.test.js`. Browser (headless Chromium, **fake** Firebase from Cycle 9): 47 checks, `browser-tests/run_migration.py`.
Not tested: real Firebase, a server refusal during import, a physical device, a screen reader. Screenshots: `screenshots/migration-*.png`.
